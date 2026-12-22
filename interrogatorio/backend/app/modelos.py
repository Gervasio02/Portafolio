"""Tablas y migración aditiva: nunca borra ni reescribe datos existentes."""

from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Integer,
    String,
    create_engine,
    delete,
    inspect,
    select,
    text,
)
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from .engine import BASE_THEMES, Theme



def url_de_base(url: str) -> str:
    """Acepta `postgres://` y `postgresql://`: SQLAlchemy pide nombrar psycopg 3."""
    for prefijo in ("postgres://", "postgresql://"):
        if url.startswith(prefijo):
            return "postgresql+psycopg://" + url.removeprefix(prefijo)
    return url


DATABASE_URL = url_de_base(os.getenv("DATABASE_URL", "sqlite:///./interrogatorio.db"))
engine = (
    create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
    if DATABASE_URL.startswith("sqlite")
    # Pocas conexiones: el servidor se comparte con las otras apps.
    else create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=3,
        max_overflow=2,
        connect_args={"connect_timeout": 10},
    )
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


# Lo que dura el pase de invitado: después nadie puede volver a abrir sus casos.
DIAS_INVITADO = 30


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))


class Game(Base):
    __tablename__ = "games"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[str] = mapped_column(String(80), index=True)
    seed: Mapped[int] = mapped_column(Integer)
    difficulty: Mapped[str] = mapped_column(String(10))
    questions: Mapped[int] = mapped_column(default=0)
    finished: Mapped[bool] = mapped_column(Boolean, default=False)
    score: Mapped[int | None] = mapped_column(nullable=True)
    notes: Mapped[str] = mapped_column(String(4000), default="")
    history: Mapped[list] = mapped_column(JSON, default=list)
    presented: Mapped[list] = mapped_column(JSON, default=list)
    # Columnas agregadas en la versión 2; vacías en las partidas anteriores.
    # `case_data` guarda el expediente completo: así un cambio en las reglas o
    # en los textos nunca altera una partida ya abierta.
    case_data: Mapped[dict | None] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    found: Mapped[list | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    discarded: Mapped[list | None] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    accused: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ranked: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    created_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Expediente(Base):
    """Textos de cada caso. Los cambios solo afectan a partidas nuevas."""

    __tablename__ = "expedientes"
    slug: Mapped[str] = mapped_column(String(40), primary_key=True)
    title: Mapped[str] = mapped_column(String(80))
    victim: Mapped[str] = mapped_column(String(60))
    scene: Mapped[str] = mapped_column(String(80))
    summary: Mapped[str] = mapped_column(String(400))
    motive: Mapped[str] = mapped_column(String(200))
    object: Mapped[str] = mapped_column(String(80))
    active: Mapped[bool] = mapped_column(Boolean, default=True)

    def theme(self) -> Theme:
        return Theme(**{f: getattr(self, f) for f in Theme.model_fields})


def migrar(target: Engine) -> None:
    """Crea lo que falta y agrega las columnas nuevas a una base antigua."""
    Base.metadata.create_all(target)
    existing = {c["name"] for c in inspect(target).get_columns("games")}
    with target.begin() as connection:
        for column in Game.__table__.columns:
            if column.name not in existing:
                kind = column.type.compile(target.dialect)
                connection.execute(
                    text(f"ALTER TABLE games ADD COLUMN {column.name} {kind}")
                )
    with sessionmaker(target)() as session:
        known = set(session.scalars(select(Expediente.slug)))
        for theme in BASE_THEMES:
            if theme.slug not in known:
                session.add(Expediente(**theme.model_dump(), active=True))
        session.commit()


def borrar_invitados_vencidos(target: Engine) -> int:
    """Al iniciar, borra los casos de invitados que ya nadie puede abrir."""
    with target.begin() as connection:
        return connection.execute(
            delete(Game).where(
                Game.owner.like("guest:%"),
                Game.created_at < now() - timedelta(days=DIAS_INVITADO),
            )
        ).rowcount
