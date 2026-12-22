import os
from datetime import datetime, timedelta
from urllib.parse import urlsplit

import pytest
from alembic.config import Config
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from alembic import command
from app import auth
from app.main import create_app
from app.models import Base
from app.seed import seed
from app.settings import Settings, normalise_database_url
from app.time_slots import CHILE

PASSWORD = "Demo-reserva-2026"
ADMIN_EMAIL = "admin@reservaya.test"
SECRET = "local-tests-only-do-not-use-in-production"
DAY = (datetime.now(CHILE).date() + timedelta(days=2)).isoformat()

# Argon2 con costo mínimo: aquí se prueba el flujo, no la resistencia del hash.
auth.passwords.hashers = (Argon2Hasher(time_cost=1, memory_cost=1024, parallelism=1),)
auth.passwords.current_hasher = auth.passwords.hashers[0]
assert isinstance(auth.passwords, PasswordHash)


@pytest.fixture(scope="session")
def settings():
    url = os.getenv("RESERVAYA_TEST_DATABASE_URL")
    if not url:
        pytest.fail("Configura RESERVAYA_TEST_DATABASE_URL con una base PostgreSQL de pruebas.")
    assert urlsplit(url).path.endswith("_test"), "Usa una base aislada cuyo nombre termine en _test."
    return Settings(normalise_database_url(url), SECRET, False)


@pytest.fixture(scope="session")
def alembic_config(settings):
    os.environ["DATABASE_URL"] = settings.database_url
    return Config("alembic.ini")


@pytest.fixture(scope="session")
def engine(settings, alembic_config):
    """Aplica las migraciones una vez; cada prueba parte con las tablas vacías y el seed."""
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    engine = create_engine(settings.database_url)
    yield engine
    engine.dispose()


@pytest.fixture()
def app(settings, engine):
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with Session(engine) as session:
        session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
        seed(session, PASSWORD, ADMIN_EMAIL, PASSWORD)
    app = create_app(settings)
    yield app
    app.state.sessions.kw["bind"].dispose()
