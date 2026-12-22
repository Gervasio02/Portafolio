"""Contraseñas, tokens y permisos. Los permisos se comprueban siempre aquí."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import warnings
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import BoundedSemaphore

import jwt
from fastapi import Depends, Header, HTTPException
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from .modelos import SessionLocal, User

GUEST_HOURS = 24 * 30
USER_HOURS = 12
ADMIN_HOURS = 2


def signing_secret() -> str:
    secret = os.getenv("JWT_SECRET", "").strip()
    if (
        secret
        and secret != "solo-desarrollo-cambiar-antes-de-desplegar"
        and secret != "cambia-esta-clave-por-una-larga-y-aleatoria"
        and len(secret) >= 32
    ):
        return secret
    if os.getenv("APP_ENV", "development").lower() == "production":
        raise RuntimeError(
            "JWT_SECRET debe tener al menos 32 caracteres y no ser la clave de ejemplo"
        )
    warnings.warn(
        "JWT_SECRET no configurado de forma segura: las sesiones se perderán al reiniciar",
        RuntimeWarning,
    )
    return secrets.token_urlsafe(32)


SECRET = signing_secret()
hasher = PasswordHash.recommended()
# Se verifica contra este hash cuando la cuenta no existe, para que ambos
# rechazos tarden lo mismo.
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(16))


# Cada hash de Argon2 ocupa 64 MB y el contenedor tiene 512: de a uno. Sin esto,
# varios ingresos simultáneos podrían dejar el servidor sin memoria.
_turno = BoundedSemaphore(1)
TURN_SECONDS = 5


def _in_turn(work, *args):
    if not _turno.acquire(timeout=TURN_SECONDS):
        raise HTTPException(
            503, "Hay mucha gente entrando a la vez. Prueba de nuevo en unos segundos"
        )
    try:
        return work(*args)
    finally:
        _turno.release()


def hash_password(password: str) -> str:
    return _in_turn(hasher.hash, password)


def verify_password(password: str, stored: str | None) -> bool:
    return _in_turn(hasher.verify, password, stored or DUMMY_HASH)


def fingerprint(value: str) -> str:
    """Ata un token a un secreto que puede cambiar, sin revelarlo."""
    return hmac.new(SECRET.encode(), value.encode(), hashlib.sha256).hexdigest()[:32]


def db():
    with SessionLocal() as s:
        yield s


def token(subject: str, hours: int, **extra) -> str:
    expires = datetime.now(timezone.utc) + timedelta(hours=hours)
    return jwt.encode(
        {"sub": subject, "exp": expires, **extra}, SECRET, algorithm="HS256"
    )


def guest_token() -> str:
    return token("guest:" + secrets.token_hex(16), GUEST_HOURS)


def user_token(user: User) -> str:
    return token(
        "user:" + user.username,
        USER_HOURS,
        uid=user.id,
        fp=fingerprint(user.password_hash),
    )


def decode(authorization: str | None) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Entra como invitado o inicia sesión para seguir")
    try:
        return jwt.decode(
            authorization[7:],
            SECRET,
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Tu sesión venció. Vuelve a entrar para continuar")


def player(claims: dict, session: Session) -> str:
    who = str(claims["sub"])
    if who.startswith("guest:"):
        return who
    if who.startswith("user:"):
        # La huella impide usar el token de una cuenta borrada si alguien vuelve
        # a registrar el mismo nombre (SQLite puede reutilizar hasta el id).
        user = session.get(User, claims.get("uid") or 0)
        if (
            user
            and "user:" + user.username == who
            and claims.get("fp") == fingerprint(user.password_hash)
        ):
            return who
    raise HTTPException(401, "Tu sesión venció. Vuelve a entrar para continuar")


def identity(
    authorization: str | None = Header(default=None), session: Session = Depends(db)
) -> str:
    return player(decode(authorization), session)


def guest_owner(authorization: str | None = Header(default=None)) -> str | None:
    """Invitado que está creando una cuenta o entrando a una, si lo hay."""
    try:
        who = str(decode(authorization)["sub"])
    except HTTPException:
        return None
    return who if who.startswith("guest:") else None


@dataclass
class Staff:
    role: str  # "admin" u "observador"

    @property
    def writes(self) -> bool:
        return self.role == "admin"


def admin_key() -> str:
    key = os.getenv("ADMIN_CLAVE", "").strip()
    return key if len(key) >= 16 else ""


def check_admin_key(candidate: str) -> None:
    expected = admin_key()
    if not expected:
        raise HTTPException(
            503,
            "Este servidor no tiene clave de administración. Usa la vista de observador",
        )
    if not hmac.compare_digest(candidate.encode(), expected.encode()):
        raise HTTPException(401, "Esa clave de administración no es correcta")


def admin_token() -> str:
    return token("staff:admin", ADMIN_HOURS, fp=fingerprint(admin_key()))


def staff(authorization: str | None = Header(default=None)) -> Staff:
    claims = decode(authorization)
    who = str(claims["sub"])
    if who == "staff:observador":
        return Staff("observador")
    # Si la clave se cambia o se retira, los permisos se pierden al instante.
    key = admin_key()
    if who == "staff:admin" and key and claims.get("fp") == fingerprint(key):
        return Staff("admin")
    raise HTTPException(403, "Esta sección es solo para administración")


def admin(who: Staff = Depends(staff)) -> Staff:
    if not who.writes:
        raise HTTPException(
            403, "Estás como observador: puedes mirar el panel, pero no cambiar nada"
        )
    return who
