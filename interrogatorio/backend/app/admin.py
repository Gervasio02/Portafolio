"""Panel de administración.

Dos roles, comprobados en el servidor en cada petición:
- «admin» entra con la clave `ADMIN_CLAVE` y puede modificar.
- «observador» es público: mira estadísticas y expedientes sin poder cambiar
  nada, sin ver nombres de cuentas, notas ni la solución de casos abiertos.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import case as sql_case
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .engine import Difficulty, Theme, generate_case
from .main import Id, case_of, summary, title_of
from .modelos import Expediente, Game, User, now
from .seguridad import (
    ADMIN_HOURS,
    Staff,
    admin,
    admin_key,
    admin_token,
    check_admin_key,
    db,
    staff,
    token,
)

router = APIRouter(prefix="/admin", tags=["administración"])
PAGE = 20


class Key(BaseModel):
    key: str = Field(min_length=1, max_length=200)


class Active(BaseModel):
    active: bool


class Purge(BaseModel):
    days: int = Field(ge=7, le=365)


@router.post("/session")
def open_session(data: Key):
    check_admin_key(data.key)
    return {"token": admin_token(), "role": "admin"}


@router.post("/demo")
def open_demo():
    return {"token": token("staff:observador", ADMIN_HOURS), "role": "observador"}


@router.get("/summary")
def panel(who: Staff = Depends(staff), session: Session = Depends(db)):
    solved = func.sum(sql_case((Game.score > 0, 1), else_=0))
    closed = func.sum(sql_case((Game.finished.is_(True), 1), else_=0))
    levels = {
        level: {"games": total, "closed": done or 0, "solved": ok or 0, "avg": avg}
        for level, total, done, ok, avg in session.execute(
            select(
                Game.difficulty,
                func.count(),
                closed,
                solved,
                func.avg(sql_case((Game.finished.is_(True), Game.questions))),
            ).group_by(Game.difficulty)
        )
    }
    empty = {"games": 0, "closed": 0, "solved": 0, "avg": None}
    by_level = [
        {"difficulty": d, **levels.get(d, empty)} for d in ("facil", "medio", "dificil")
    ]
    for row in by_level:
        row["avg"] = round(float(row["avg"]), 1) if row["avg"] is not None else None
    return {
        "role": who.role,
        "admin_enabled": bool(admin_key()),
        "games": sum(r["games"] for r in by_level),
        "closed": sum(r["closed"] for r in by_level),
        "solved": sum(r["solved"] for r in by_level),
        "users": session.scalar(select(func.count(User.id))),
        "by_difficulty": by_level,
    }


def owner_label(owner: str, who: Staff) -> str:
    if owner.startswith("guest:"):
        return "Invitado"
    return owner.removeprefix("user:") if who.writes else "Cuenta registrada"


@router.get("/games")
def list_games(
    status: Annotated[Literal["abiertos", "cerrados"] | None, Query()] = None,
    difficulty: Annotated[Difficulty | None, Query()] = None,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    who: Staff = Depends(staff),
    session: Session = Depends(db),
):
    filters = []
    if status:
        filters.append(Game.finished.is_(status == "cerrados"))
    if difficulty:
        filters.append(Game.difficulty == difficulty)
    rows = session.scalars(
        select(Game)
        .where(*filters)
        .order_by(Game.id.desc())
        .limit(PAGE)
        .offset((page - 1) * PAGE)
    )
    return {
        "total": session.scalar(select(func.count(Game.id)).where(*filters)),
        "page": page,
        "page_size": PAGE,
        "items": [
            {
                **summary(g, title_of(g)),
                "owner": owner_label(g.owner, who),
                "created_at": g.created_at.isoformat() + "Z" if g.created_at else None,
            }
            for g in rows
        ],
    }


@router.get("/games/{game_id}")
def game_detail(
    game_id: Id, who: Staff = Depends(staff), session: Session = Depends(db)
):
    g = session.get(Game, game_id)
    if not g:
        raise HTTPException(404, "Esa partida ya no existe")
    case = case_of(g)
    # Un visitante no puede usar el panel para resolver su propio caso.
    reveal = case is not None and (who.writes or g.finished)
    names = {s.id: s.name for s in case.suspects} if case else {}
    return {
        **summary(g, title_of(g)),
        "owner": owner_label(g.owner, who),
        "created_at": g.created_at.isoformat() + "Z" if g.created_at else None,
        "culprit": names[case.culprit_id] if reveal else None,
        "accused": names.get(g.accused) if g.finished else None,
        "asked": [
            {
                "suspect": names.get(h["suspect_id"], "Sospechoso"),
                "topic": h.get("topic"),
                "clue": h.get("clue_id") is not None,
            }
            for h in g.history
        ],
    }


@router.delete("/games/{game_id}", status_code=204)
def delete_game(game_id: Id, _: Staff = Depends(admin), session: Session = Depends(db)):
    if not session.execute(delete(Game).where(Game.id == game_id)).rowcount:
        raise HTTPException(404, "Esa partida ya no existe")
    session.commit()


@router.post("/purge")
def purge(data: Purge, _: Staff = Depends(admin), session: Session = Depends(db)):
    """Borra partidas de invitados antiguas. Las cuentas no se tocan."""
    gone = session.execute(
        delete(Game).where(
            Game.owner.like("guest:%"),
            Game.created_at < now() - timedelta(days=data.days),
        )
    ).rowcount
    session.commit()
    return {"deleted": gone}


@router.get("/users")
def list_users(_: Staff = Depends(admin), session: Session = Depends(db)):
    counts = dict(
        session.execute(
            select(Game.owner, func.count())
            .where(Game.owner.like("user:%"))
            .group_by(Game.owner)
        ).all()
    )
    return [
        {
            "id": u.id,
            "username": u.username,
            "games": counts.get("user:" + u.username, 0),
        }
        for u in session.scalars(select(User).order_by(User.id.desc()).limit(200))
    ]


@router.delete("/users/{game_id}", status_code=204)
def delete_user(game_id: Id, _: Staff = Depends(admin), session: Session = Depends(db)):
    user = session.get(User, game_id)
    if not user:
        raise HTTPException(404, "Esa cuenta ya no existe")
    session.execute(delete(Game).where(Game.owner == "user:" + user.username))
    session.delete(user)
    session.commit()


def as_dict(e: Expediente) -> dict:
    return {**e.theme().model_dump(), "active": e.active}


@router.get("/cases")
def list_cases(_: Staff = Depends(staff), session: Session = Depends(db)):
    return [
        as_dict(e)
        for e in session.scalars(select(Expediente).order_by(Expediente.title))
    ]


def save(e: Expediente, data: Theme, session: Session) -> dict:
    # Antes de guardar: el generador valida que el caso tenga una única solución.
    for difficulty in ("facil", "medio", "dificil"):
        generate_case(1, difficulty, data)
    for field, value in data.model_dump().items():
        setattr(e, field, value)
    session.commit()
    return as_dict(e)


@router.post("/cases", status_code=201)
def create_case(data: Theme, _: Staff = Depends(admin), session: Session = Depends(db)):
    e = Expediente(active=True)
    if session.get(Expediente, data.slug):
        raise HTTPException(409, "Ya hay un expediente con ese identificador")
    try:
        session.add(e)
        return save(e, data, session)
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Ya hay un expediente con ese identificador")


def expediente(slug: str, session: Session) -> Expediente:
    e = session.get(Expediente, slug[:40])
    if not e:
        raise HTTPException(404, "Ese expediente no existe")
    return e


@router.put("/cases/{slug}")
def edit_case(
    slug: str, data: Theme, _: Staff = Depends(admin), session: Session = Depends(db)
):
    if data.slug != slug:
        raise HTTPException(
            400, "El identificador de un expediente no se puede cambiar"
        )
    return save(expediente(slug, session), data, session)


@router.put("/cases/{slug}/active")
def toggle_case(
    slug: str, data: Active, _: Staff = Depends(admin), session: Session = Depends(db)
):
    e = expediente(slug, session)
    others = session.scalar(
        select(func.count()).where(Expediente.active, Expediente.slug != slug)
    )
    if not data.active and not others:
        raise HTTPException(409, "Debe quedar al menos un expediente disponible")
    e.active = data.active
    session.commit()
    return as_dict(e)
