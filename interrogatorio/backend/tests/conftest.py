import os
import tempfile
from pathlib import Path

import pytest

# Las pruebas generales no deben chocar con el límite de peticiones;
# test_limites.py lo activa de forma explícita.
os.environ.setdefault("RATE_LIMIT", "off")
os.environ.setdefault("JWT_SECRET", "clave-solo-para-pruebas-0123456789")
# Nunca contra la base local de quien ejecuta las pruebas.
_carpeta = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = os.getenv(
    "INTERROGATORIO_PRUEBAS_DB",
    f"sqlite:///{(Path(_carpeta.name) / 'pruebas.db').as_posix()}",
)

from fastapi.testclient import TestClient  # noqa: E402

from app import seguridad  # noqa: E402
from app.main import app  # noqa: E402

# Argon2 es lento a propósito; aquí interesa la lógica, no el costo del hash.
from pwdlib import PasswordHash  # noqa: E402
from pwdlib.hashers.argon2 import Argon2Hasher  # noqa: E402

vars(seguridad.hasher).update(
    vars(PasswordHash((Argon2Hasher(time_cost=1, memory_cost=8, parallelism=1),)))
)


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def invitado(client):
    def nuevo() -> dict:
        t = client.post("/auth/guest").json()["token"]
        return {"Authorization": "Bearer " + t}

    return nuevo
