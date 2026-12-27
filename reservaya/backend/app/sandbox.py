"""Recintos de demostración: cada visitante recibe una copia privada que caduca.

Así cualquiera puede probar la administración completa (bloquear, cancelar,
cambiar precios) sin tocar el recinto real ni la copia de otra persona.
"""

from datetime import timedelta
from random import Random
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from .auth import SESSION_SECONDS
from .models import Block, Booking, Court, DemoSpace, Schedule, Service, User
from .seed import add_courts
from .time_slots import local, now_utc, slot_price, slot_time

MAX_SPACES = 60
DEMO_DOMAIN = "@demo.reservaya.test"
# Los usuarios públicos de la pantalla de ingreso (frontend/src/perfiles.tsx).
DEMO_ALIASES = {"dueno@reservaya.test", "jugador@reservaya.test"}
NO_LOGIN = "!"  # No es un hash válido: estas cuentas solo entran por /api/demo.
PLAYERS = [
    "Matías Soto",
    "Fernanda Lagos",
    "Ignacio Vera",
    "Antonia Reyes",
    "Diego Fuentes",
    "Valentina Mora",
]
CALLERS = [("Club Los Cóndores", "+56 9 5555 0101"), ("Rodrigo Pinto", "+56 9 5555 0102")]


def reserved_email(email: str) -> bool:
    """Correos de la demostración: nadie puede registrarlos como cuenta real."""
    email = email.strip().lower()
    return email in DEMO_ALIASES or email.endswith(DEMO_DOMAIN)


def purge_expired(session: Session) -> None:
    now = now_utc()  # La misma hora para todo: un recinto podría vencer entre medio.
    expired = select(DemoSpace.id).where(DemoSpace.expires_at <= now).scalar_subquery()
    courts = select(Court.id).where(Court.demo_id.in_(expired)).scalar_subquery()
    for model in [Booking, Block, Schedule, Service]:
        session.execute(delete(model).where(model.court_id.in_(courts)))
    session.execute(delete(Court).where(Court.demo_id.in_(expired)))
    session.execute(delete(User).where(User.demo_id.in_(expired)))
    session.execute(delete(DemoSpace).where(DemoSpace.expires_at <= now))


def enter_demo(session: Session, role: str, demo_id: int | None) -> User:
    if demo_id is not None:
        # La cuenta más antigua de cada rol es la del visitante.
        user = session.scalar(
            select(User).where(User.demo_id == demo_id, User.role == role).order_by(User.id).limit(1)
        )
        if user is None or not user.active:
            raise HTTPException(409, "Esa cuenta de tu demostración está desactivada. Reactívala primero.")
        return user
    # Un solo creador a la vez: ordena la limpieza y hace exacto el tope.
    session.execute(text("SELECT pg_advisory_xact_lock(724001)"))
    is_expired = DemoSpace.expires_at <= now_utc()
    total, expired = session.execute(
        select(func.count(DemoSpace.id), func.count(DemoSpace.id).filter(is_expired))
    ).one()
    if expired:
        purge_expired(session)
    if total - expired >= MAX_SPACES:
        raise HTTPException(
            503, "Hay muchas demostraciones abiertas en este momento. Prueba de nuevo en unos minutos."
        )
    users = create_space(session)
    session.commit()
    return users[role]


def create_space(session: Session) -> dict[str, User]:
    now = now_utc()
    space = DemoSpace(created_at=now, expires_at=now + timedelta(seconds=SESSION_SECONDS))
    session.add(space)
    session.flush()
    tag = uuid4().hex[:12]

    def person(name: str, role: str, mailbox: str) -> User:
        return User(
            email=f"{mailbox}.{tag}{DEMO_DOMAIN}",
            name=name,
            role=role,
            password_hash=NO_LOGIN,
            created_at=now,
            demo_id=space.id,
        )

    owner = person("Administración de prueba", "admin", "administracion")
    client = person("Jugador de prueba", "client", "jugador")
    players = [person(name, "client", f"cliente{i}") for i, name in enumerate(PLAYERS, 1)]
    # En este orden: la cuenta del visitante tiene que quedar con el número más bajo de su rol.
    session.add_all([owner, client, *players])
    services = add_courts(session, space.id)
    session.flush()
    add_activity(session, services, players, owner)
    return {"admin": owner, "client": client}


def add_activity(session: Session, services: list[Service], players: list[User], owner: User) -> None:
    """Dos semanas pasadas y una por venir, para que la agenda y el resumen no partan vacíos."""
    dice = Random(2026)
    today = local(now_utc()).date()
    for offset in range(-14, 8):
        day = today + timedelta(days=offset)
        for service in services:
            for hour in range(9, 22 if day.weekday() < 5 else 19):
                odds = 0.6 if hour >= 18 or day.weekday() >= 5 else 0.18
                if dice.random() > odds * (1 if offset <= 1 else 0.6):
                    continue
                starts_at = slot_time(day, hour)
                walk_in = dice.random() < 0.15
                name, phone = dice.choice(CALLERS) if walk_in else (None, None)
                cancelled = dice.random() < 0.08
                created = min(starts_at - timedelta(days=2), now_utc())
                session.add(
                    Booking(
                        user_id=(owner if walk_in else dice.choice(players)).id,
                        service_id=service.id,
                        court_id=service.court_id,
                        starts_at=starts_at,
                        created_at=created,
                        price=slot_price(service.price, hour, service.peak_percent),
                        customer_name=name,
                        customer_phone=phone,
                        status="cancelled" if cancelled else "confirmed",
                        cancelled_at=created if cancelled else None,
                        cancelled_by="client" if cancelled else None,
                    )
                )
    session.flush()
    tomorrow = today + timedelta(days=1)
    busy = {
        row
        for row in session.scalars(
            select(Booking.starts_at).where(
                Booking.court_id == services[1].court_id, Booking.status == "confirmed"
            )
        )
    }
    for hour in [8, 14, 15]:
        if slot_time(tomorrow, hour) not in busy:
            session.add(
                Block(
                    court_id=services[1].court_id,
                    starts_at=slot_time(tomorrow, hour),
                    reason="Limpieza de vidrios",
                )
            )
