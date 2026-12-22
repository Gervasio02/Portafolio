import logging
import os

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from .auth import passwords
from .models import Court, Schedule, Service, User
from .settings import normalise_database_url
from .time_slots import now_utc

log = logging.getLogger("reservaya.seed")

COURTS = [
    (
        "Fútbol 5 | Cancha Norte",
        "Pastito Norte",
        "futbol",
        24000,
        "Pasto sintético, iluminación y camarines. Ideal para partidos entre amigos.",
    ),
    (
        "Pádel | Cancha Central",
        "Cristal Central",
        "padel",
        20000,
        "Cancha panorámica con muro de vidrio, césped rápido y arriendo de palas.",
    ),
    (
        "Tenis | Cancha Parque",
        "Club Parque",
        "tenis",
        16000,
        "Superficie dura, buena iluminación y acceso junto al parque.",
    ),
]


def add_courts(session: Session, demo_id: int | None = None) -> list[Service]:
    # Todas las canchas de una vez: cada viaje a la base cuenta cuando está lejos.
    courts = [Court(name=court_name, demo_id=demo_id) for court_name, *_ in COURTS]
    session.add_all(courts)
    session.flush()
    services = []
    for court, (_, name, sport, price, description) in zip(courts, COURTS, strict=True):
        service = Service(court_id=court.id, name=name, description=description, sport=sport, price=price)
        services.append(service)
        session.add(service)
        session.add_all(
            [
                Schedule(court_id=court.id, weekday=day, hour=hour)
                for day in range(7)
                for hour in range(8, 22 if day < 5 else 19)
            ]
        )
    return services


def seed(
    session: Session,
    demo_password: str | None,
    admin_email: str | None = None,
    admin_password: str | None = None,
) -> None:
    if not session.scalar(select(func.count(Court.id)).where(Court.demo_id.is_(None))):
        add_courts(session)
    accounts = []
    if demo_password:
        accounts.append(("cliente@reservaya.test", "Camila Rojas", "client", demo_password))
    if admin_email and admin_password:
        accounts.append((admin_email.lower(), "Administración", "admin", admin_password))
    for email, name, role, password in accounts:
        if len(password) < 10:
            raise ValueError("Las claves de seed requieren al menos 10 caracteres.")
        existing = session.scalar(select(User).where(User.email == email))
        if existing and existing.role != role:
            # Pasa si administración cambió el rol desde el panel. No se corrige solo ni
            # impide el arranque; tampoco se entrega el rol a quien registró ese correo.
            log.warning("La cuenta de arranque «%s» existe con otro rol y queda como está.", name)
        if not existing:
            session.add(
                User(
                    email=email,
                    name=name,
                    role=role,
                    password_hash=passwords.hash(password),
                    created_at=now_utc(),
                )
            )
    session.commit()


# Están en el README para la demo local: en producción no pueden abrir nada.
PUBLISHED = {"cliente@reservaya.test": "CanchaDemo2026", "admin@reservaya.test": "AdminDemo2026"}


def close_published_accounts(session: Session) -> int:
    """Desactiva las cuentas de muestra que sigan con la clave publicada en el repositorio."""
    closed = 0
    for user in session.scalars(select(User).where(User.email.in_(PUBLISHED), User.active)):
        if passwords.verify(PUBLISHED[user.email], user.password_hash):
            user.active = False
            closed += 1
    session.commit()
    if closed:
        log.warning("Se desactivaron %s cuentas de muestra con la clave publicada.", closed)
    return closed


if __name__ == "__main__":
    engine = create_engine(normalise_database_url(os.environ["DATABASE_URL"]))
    with Session(engine) as session:
        seed(session, os.getenv("DEMO_PASSWORD"), os.getenv("ADMIN_EMAIL"), os.getenv("ADMIN_PASSWORD"))
        if os.getenv("COOKIE_SECURE", "true").lower() == "true":
            close_published_accounts(session)
