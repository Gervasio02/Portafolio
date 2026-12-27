from __future__ import annotations

import json
import os
import secrets
from threading import Lock
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException, Path, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from . import engine_v1, limites
from .engine import (
    MAX_QUESTIONS,
    MIN_QUESTIONS,
    Case,
    Difficulty,
    Topic,
    answer,
    generate_case,
    initial_clues,
    public_case,
    public_clue,
    score,
)
from .limites import middleware_limites
from .modelos import (
    Expediente,
    Game,
    SessionLocal,
    User,
    borrar_invitados_vencidos,
    engine,
    migrar,
    now,
)
from .seguridad import (
    db,
    guest_owner,
    guest_token,
    hash_password,
    identity,
    signing_secret,
    user_token,
    verify_password,
)

__all__ = ["SessionLocal", "app", "engine", "signing_secret"]

MAX_OPEN_GAMES = 30
MAX_BODY = 32 * 1024
MAX_SEED = 2**62
registering = Lock()
# Su clave es pública: con una cuenta real, cualquiera vería los casos de quien entre.
RESERVADO = "observador"

migrar(engine)
borrar_invitados_vencidos(engine)
app = FastAPI(title="Interrogatorio API", version="2.0.0")


CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; "
    "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
)
# Swagger UI carga su interfaz desde jsDelivr.
CSP_DOCS = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com; frame-ancestors 'none'"
)


async def cabeceras(request: Request, call_next):
    largo = request.headers.get("content-length", "")
    if "chunked" in request.headers.get("transfer-encoding", "").lower():
        respuesta = JSONResponse({"detail": "Falta el tamaño del envío"}, 411)
    elif largo.isdigit() and int(largo) > MAX_BODY:
        respuesta = JSONResponse({"detail": "El envío es demasiado grande"}, 413)
    else:
        respuesta = await call_next(request)
    ruta = request.url.path
    h = respuesta.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    h.setdefault("Content-Security-Policy", CSP_DOCS if ruta == "/docs" else CSP)
    if ruta == "/health":
        # El portal lee el código de estado desde otro dominio. Es la única ruta
        # abierta a cualquier origen: no usa sesión ni entrega datos.
        h["Access-Control-Allow-Origin"] = "*"
    if ruta.startswith("/assets/") and respuesta.status_code == 200:
        # Vite pone un hash en el nombre: si el archivo cambia, cambia la URL.
        h["Cache-Control"] = "public, max-age=31536000, immutable"
    elif ruta.startswith(("/games", "/auth", "/admin")):
        h["Cache-Control"] = "no-store"
    elif ruta == "/":
        h["Cache-Control"] = "no-cache"
    return respuesta


# El último en agregarse es el más externo: así un 429 también lleva CORS y
# cabeceras de seguridad.
app.middleware("http")(middleware_limites)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        o.strip()
        for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
        if o.strip()
    ],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Retry-After"],
)
app.middleware("http")(cabeceras)


FIELD_ERRORS = {
    "username": "El usuario debe tener entre 3 y 40 letras sin tilde, números o guion bajo",
    "password": "La contraseña debe tener entre 8 y 128 caracteres",
    "message": "Escribe una pregunta de hasta 500 caracteres",
    "notes": "Las notas no pueden pasar de 4000 caracteres",
    "seed": "El número del caso debe ser entero, entre 0 y 2147483647",
    "difficulty": "La dificultad debe ser fácil, medio o difícil",
    "code": "Ese código no tiene el formato esperado",
    "slug": "El identificador admite de 3 a 40 letras minúsculas sin tilde, números o guion bajo",
    "title": "El título debe tener entre 3 y 80 caracteres",
    "victim": "El nombre de la víctima debe tener entre 3 y 60 caracteres",
    "scene": "El lugar debe tener entre 3 y 80 caracteres",
    "summary": "El resumen debe tener entre 20 y 400 caracteres",
    "motive": "El motivo debe tener entre 10 y 200 caracteres",
    "object": "El objeto que falta debe tener entre 3 y 80 caracteres",
    "game_id": "Ese número de caso no es válido",
}


@app.exception_handler(RequestValidationError)
async def datos_invalidos(_: Request, error: RequestValidationError):
    fields = []
    for e in error.errors():
        name = next((x for x in reversed(e["loc"]) if x in FIELD_ERRORS), None)
        if name and name not in fields:
            fields.append(name)
    detail = (
        ". ".join(FIELD_ERRORS[f] for f in fields)
        or "Los datos enviados no son válidos"
    )
    return JSONResponse({"detail": detail + ".", "fields": fields}, status_code=422)


Id = Annotated[int, Path(ge=1, le=2147483647)]


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=8, max_length=128)


class NewGame(BaseModel):
    difficulty: Difficulty = "facil"
    seed: int | None = Field(default=None, ge=0, le=2147483647)
    expediente: str | None = Field(default=None, max_length=40)
    # Código para repetir un caso ya cerrado: «silencio-dificil-4821».
    code: str | None = Field(
        default=None, pattern=r"^[a-z0-9_]{3,40}-(facil|medio|dificil)-\d{1,19}$"
    )


class Question(BaseModel):
    suspect_id: int = Field(ge=0, le=100)
    message: str = Field(min_length=1, max_length=500)
    clue_id: int | None = Field(default=None, ge=0, le=100)
    topic: Topic | None = None

    @field_validator("message")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("vacía")
        return value.strip()


class Accusation(BaseModel):
    suspect_id: int = Field(ge=0, le=100)


class Notes(BaseModel):
    notes: str = Field(max_length=4000)
    discarded: list[Annotated[int, Field(ge=0, le=100)]] | None = Field(
        default=None, max_length=10
    )


def owned(game_id: int, who: str, session: Session) -> Game:
    g = session.get(Game, game_id)
    if not g or g.owner != who:
        raise HTTPException(404, "No encontramos ese caso entre los tuyos")
    return g


def case_of(g: Game) -> Case | None:
    """Expediente guardado, o None si la partida es de la primera versión."""
    return Case.model_validate(g.case_data) if g.case_data else None


def code_of(case: Case) -> str:
    return f"{case.slug}-{case.difficulty}-{case.seed}"


def resolution(g: Game, case: Case) -> dict[str, Any]:
    accused = case.suspects[g.accused] if g.accused is not None else None
    correct = g.accused == case.culprit_id
    return {
        "correct": correct,
        "score": g.score,
        "breakdown": score(case, g.questions, g.history) if correct else None,
        "culprit": case.suspects[case.culprit_id].name,
        "accused": accused.name if accused else None,
        "motive": case.motive,
        "timeline": case.truth,
        "missed_clues": [
            public_clue(c) for c in case.clues if c.id not in (g.found or [])
        ],
        "secrets": [
            {"name": s.name, "secret": s.secret, "lied": not s.honest_alibi}
            for s in case.suspects
        ],
        "code": code_of(case),
    }


def state_v1(g: Game) -> dict[str, Any]:
    case = engine_v1.generate_case(g.seed, g.difficulty)
    result = None
    if g.finished:
        result = {
            "correct": bool(g.score),
            "score": g.score,
            "breakdown": None,
            "culprit": case.suspects[case.culprit_id].name,
            "accused": case.suspects[g.accused].name if g.accused is not None else None,
            "motive": "Quería " + case.motive[0].lower() + case.motive[1:],
            "timeline": case.timeline,
            "missed_clues": [],
            "secrets": [
                {"name": s.name, "secret": s.secret, "lied": s.id == case.culprit_id}
                for s in case.suspects
            ],
            "code": None,
        }
    return {
        "case": {
            "version": 1,
            "difficulty": g.difficulty,
            "title": case.title,
            "victim": case.victim,
            "scene": case.scene,
            "summary": case.summary,
            "timeline": case.timeline,
            "suspects": [
                {
                    "id": s.id,
                    "name": s.name,
                    "role": s.role,
                    "personality": s.personality,
                    "room": str(101 + s.id),
                }
                for s in case.suspects
            ],
            "clues": [
                {
                    "id": c.id,
                    "title": c.title,
                    "detail": c.detail,
                    "kind": "testimonio",
                    "trait": None,
                    "value": None,
                }
                for c in case.clues
            ],
            "physical_total": 0,
        },
        "result": result,
    }


def state(g: Game) -> dict[str, Any]:
    case = case_of(g)
    if case is None:
        specific = state_v1(g)
    else:
        specific = {
            "case": public_case(case, g.found or []),
            "result": resolution(g, case) if g.finished else None,
        }
    return {
        "id": g.id,
        **specific,
        "questions": g.questions,
        "remaining": MAX_QUESTIONS - g.questions,
        "min_questions": MIN_QUESTIONS if case else 0,
        "finished": g.finished,
        "score": g.score,
        "notes": g.notes,
        "discarded": g.discarded or [],
        "history": g.history,
        "presented": g.presented,
        "ranked": bool(g.ranked),
    }


def title_v1(seed: int) -> str:
    return engine_v1.CASES[seed % len(engine_v1.CASES)]["title"]


def title_of(g: Game) -> str:
    return g.case_data["title"] if g.case_data else title_v1(g.seed)


def summary(g: Any, title: str) -> dict[str, Any]:
    return {
        "id": g.id,
        "title": title,
        "difficulty": g.difficulty,
        "questions": g.questions,
        "remaining": MAX_QUESTIONS - g.questions,
        "finished": g.finished,
        "score": g.score,
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def readiness():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Base de datos no disponible")
    return {"status": "ok"}


def adopt(guest: str | None, user: User, session: Session) -> int:
    """Pasa a la cuenta los casos que la persona abrió como invitada."""
    if not guest:
        return 0
    moved = session.execute(
        update(Game).where(Game.owner == guest).values(owner="user:" + user.username)
    )
    session.commit()
    return moved.rowcount


@app.post("/auth/register")
def register(
    data: Credentials,
    guest: str | None = Depends(guest_owner),
    session: Session = Depends(db),
):
    taken = HTTPException(409, "Ese nombre ya está en uso. Elige otro o inicia sesión")
    same = select(User.id).where(func.lower(User.username) == data.username.lower())
    if data.username.lower() == RESERVADO or session.scalar(same):
        raise taken
    user = User(username=data.username, password_hash=hash_password(data.password))
    # Sin distinguir mayúsculas, y de a uno para que «Ana» y «ana» no entren a la
    # vez: nadie puede hacerse pasar por otro en el ranking.
    with registering:
        if session.scalar(same):
            raise taken
        session.add(user)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            raise taken
    return {
        "token": user_token(user),
        "username": user.username,
        "adopted": adopt(guest, user, session),
    }


@app.post("/auth/login")
def login(
    request: Request,
    data: Credentials,
    guest: str | None = Depends(guest_owner),
    session: Session = Depends(db),
):
    # Solo cuentan los fallos. El cupo estrecho es por cuenta e IP, para que nadie
    # pueda dejar afuera a otra persona; el amplio frena a quien rota direcciones.
    account = "cuenta:" + data.username.lower()
    quotas = [
        ((account, limites.ip_cliente(request)), 10),
        ((account, "*"), 300),
    ]
    limiter = limites.limitador if limites.activo() else None
    if limiter and any(limiter.lleno(key, n, 600) for key, n in quotas):
        raise HTTPException(
            429, "Demasiados intentos con esta cuenta. Espera diez minutos"
        )
    same = session.scalars(
        select(User).where(func.lower(User.username) == data.username.lower())
    ).all()
    # En bases antiguas pueden existir «Ana» y «ana»: manda la coincidencia exacta.
    user = next((u for u in same if u.username == data.username), None)
    if user is None and len(same) == 1:
        user = same[0]
    valid = verify_password(data.password, user.password_hash if user else None)
    if not user or not valid:
        if limiter:
            for key, n in quotas:
                limiter.permitir(key, n, 600)
        raise HTTPException(401, "El usuario o la contraseña no coinciden")
    return {
        "token": user_token(user),
        "username": user.username,
        "adopted": adopt(guest, user, session),
    }


@app.post("/auth/guest")
def guest():
    return {"token": guest_token()}


@app.get("/cases")
def cases(session: Session = Depends(db)):
    """Expedientes disponibles, sin motivo ni nada que oriente la solución."""
    return [
        {"slug": e.slug, "title": e.title, "summary": e.summary}
        for e in session.scalars(
            select(Expediente).where(Expediente.active).order_by(Expediente.title)
        )
    ]


@app.post("/games")
def create_game(
    data: NewGame, who: str = Depends(identity), session: Session = Depends(db)
):
    open_games = session.scalar(
        select(func.count()).where(Game.owner == who, Game.finished.is_(False))
    )
    if open_games >= MAX_OPEN_GAMES:
        raise HTTPException(
            409,
            f"Tienes {open_games} casos abiertos. Cierra alguno antes de abrir otro",
        )
    slug, difficulty, seed = data.expediente, data.difficulty, data.seed
    if data.code:
        slug, difficulty, number = data.code.rsplit("-", 2)
        seed = int(number)
        if seed >= MAX_SEED:
            raise HTTPException(404, "No existe ningún caso con ese código")
    # Un caso elegido por número o código ya se puede conocer: no va al ranking.
    ranked = seed is None
    if seed is None:
        # Amplia a propósito: probar todas para dar con un caso abierto no es viable.
        seed = secrets.randbelow(MAX_SEED)
    active = session.scalars(
        select(Expediente).where(Expediente.active).order_by(Expediente.slug)
    ).all()
    if slug:
        chosen = next((e for e in active if e.slug == slug), None)
        if chosen is None:
            raise HTTPException(404, "Ese expediente ya no está disponible")
    else:
        chosen = active[seed % len(active)]
    case = generate_case(seed, difficulty, chosen.theme())
    g = Game(
        owner=who,
        seed=seed % 2147483647,  # la completa queda en `case_data`
        difficulty=difficulty,
        questions=0,
        finished=False,
        history=[],
        presented=[],
        notes="",
        case_data=case.model_dump(),
        found=initial_clues(case),
        discarded=[],
        ranked=ranked,
        created_at=now(),
    )
    session.add(g)
    session.commit()
    return state(g)


@app.get("/games")
def games(who: str = Depends(identity), session: Session = Depends(db)):
    # Solo lo que muestra la lista: el expediente y el historial pesan mucho más.
    rows = session.execute(
        select(
            Game.id,
            Game.seed,
            Game.difficulty,
            Game.questions,
            Game.finished,
            Game.score,
            Game.case_data["title"].as_string().label("title"),
        )
        .where(Game.owner == who)
        .order_by(Game.id.desc())
        .limit(100)
    )
    return [summary(g, g.title or title_v1(g.seed)) for g in rows]


@app.get("/games/{game_id}")
def get_game(game_id: Id, who: str = Depends(identity), session: Session = Depends(db)):
    return state(owned(game_id, who, session))


@app.put("/games/{game_id}/notes")
def save_notes(
    game_id: Id,
    data: Notes,
    who: str = Depends(identity),
    session: Session = Depends(db),
):
    g = owned(game_id, who, session)
    # PostgreSQL no guarda el carácter nulo en un texto.
    g.notes = data.notes.replace("\x00", "")
    if data.discarded is not None:
        g.discarded = sorted(set(data.discarded))
    session.commit()
    return state(g)


def ask(g: Game, data: Question) -> dict[str, Any]:
    """Resuelve la pregunta y devuelve qué hay que guardar y qué mostrar."""
    case = case_of(g)
    if case is None:
        old = engine_v1.generate_case(g.seed, g.difficulty)
        if data.suspect_id not in [s.id for s in old.suspects]:
            raise HTTPException(404, "Esa persona no es parte de este caso")
        if data.clue_id is not None and data.clue_id not in [c.id for c in old.clues]:
            raise HTTPException(400, "Todavía no tienes esa prueba")
        presented = sorted(
            {*g.presented, *([] if data.clue_id is None else [data.clue_id])}
        )
        said = engine_v1.answer(old, data.suspect_id, data.message, presented)
        return {"text": said, "charged": True, "topic": None, "facts": [], "new": []}
    if data.suspect_id not in [s.id for s in case.suspects]:
        raise HTTPException(404, "Esa persona no es parte de este caso")
    found = g.found or []
    if data.clue_id is not None and data.clue_id not in found:
        raise HTTPException(400, "Todavía no tienes esa prueba")
    r = answer(case, data.suspect_id, data.message, data.clue_id, g.history, data.topic)
    return {
        "text": r.text,
        "charged": r.charged,
        "topic": r.topic,
        "facts": [f.model_dump() for f in r.facts],
        "new": [c for c in r.unlocks if c not in found],
    }


@app.post("/games/{game_id}/question")
def question(
    game_id: Id,
    data: Question,
    who: str = Depends(identity),
    session: Session = Depends(db),
):
    g = owned(game_id, who, session)
    if g.finished:
        raise HTTPException(400, "Este caso ya está cerrado")
    if g.questions >= MAX_QUESTIONS:
        raise HTTPException(400, "No te quedan preguntas. Es momento de acusar")
    r = ask(g, data)
    used = g.questions
    if r["charged"]:
        entry = {
            "suspect_id": data.suspect_id,
            "question": data.message,
            "answer": r["text"],
            "clue_id": data.clue_id,
            "topic": r["topic"],
            "facts": r["facts"],
            "new_clues": r["new"],
        }
        presented = list(g.presented)
        if data.clue_id is not None and data.clue_id not in presented:
            presented.append(data.clue_id)
        values: dict[str, Any] = {
            "questions": used + 1,
            "history": [*g.history, entry],
            "presented": presented,
        }
        if g.case_data:
            values["found"] = [*(g.found or []), *r["new"]]
        # Dos envíos simultáneos no pueden pisarse: solo gana el que vio el
        # mismo número de preguntas que hay en la base.
        saved = session.execute(
            update(Game)
            .where(Game.id == g.id, Game.questions == used, Game.finished.is_(False))
            .values(**values)
        )
        session.commit()
        if saved.rowcount == 0:
            raise HTTPException(409, "Tu pregunta anterior todavía se estaba anotando")
        used += 1

    def events():
        first = {"text": r["text"], "charged": r["charged"], "topic": r["topic"]}
        last = {"done": True, "remaining": MAX_QUESTIONS - used, "new_clues": r["new"]}
        for event in (first, last):
            yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"

    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
    )


@app.post("/games/{game_id}/accuse")
def accuse(
    game_id: Id,
    data: Accusation,
    who: str = Depends(identity),
    session: Session = Depends(db),
):
    g = owned(game_id, who, session)
    if g.finished:
        raise HTTPException(400, "Este caso ya está cerrado")
    case = case_of(g)
    if case:
        people, culprit = len(case.suspects), case.culprit_id
        missing = MIN_QUESTIONS - g.questions
        if missing > 0:
            raise HTTPException(
                400,
                f"Haz al menos {MIN_QUESTIONS} preguntas antes de acusar. "
                f"Te {'falta' if missing == 1 else 'faltan'} {missing}",
            )
        points = score(case, g.questions, g.history)["total"]
    else:
        old = engine_v1.generate_case(g.seed, g.difficulty)
        people, culprit = len(old.suspects), old.culprit_id
        points = max(0, 100 - g.questions * 2)
    if data.suspect_id >= people:
        raise HTTPException(400, "Esa persona no es parte de este caso")
    closed = session.execute(
        update(Game)
        .where(Game.id == g.id, Game.finished.is_(False), Game.questions == g.questions)
        .values(
            finished=True,
            accused=data.suspect_id,
            score=points if data.suspect_id == culprit else 0,
            finished_at=now(),
        )
    )
    session.commit()
    if closed.rowcount == 0:
        raise HTTPException(409, "El caso cambió mientras acusabas. Vuelve a abrirlo")
    session.refresh(g)
    return state(g)["result"]


@app.get("/ranking")
def ranking(
    difficulty: Annotated[Difficulty | None, Query()] = None,
    session: Session = Depends(db),
):
    """Mejor resultado de cada cuenta en casos al azar resueltos."""
    # El mejor de cada cuenta se elige en la base: así nadie desplaza a los demás
    # acumulando partidas.
    place = func.row_number().over(
        partition_by=Game.owner, order_by=(Game.score.desc(), Game.id)
    )
    query = select(
        Game.id, Game.owner, Game.score, Game.difficulty, place.label("place")
    ).where(
        Game.finished.is_(True),
        Game.ranked.is_(True),
        Game.score > 0,
        Game.owner.like("user:%"),
    )
    if difficulty:
        query = query.where(Game.difficulty == difficulty)
    best = query.subquery()
    return [
        {"player": r.owner[5:], "score": r.score, "difficulty": r.difficulty}
        for r in session.execute(
            select(best)
            .where(best.c.place == 1)
            .order_by(best.c.score.desc(), best.c.id)
            .limit(20)
        )
    ]


from .admin import router as admin_router  # noqa: E402  (usa `summary` y `case_of`)

app.include_router(admin_router)

# En producción el mismo contenedor sirve la interfaz compilada (ver Dockerfile).
# Se monta al final para que las rutas de la API tengan prioridad.
STATIC_DIR = os.getenv("STATIC_DIR", "")
if STATIC_DIR and os.path.isdir(STATIC_DIR):
    from fastapi.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="interfaz")
