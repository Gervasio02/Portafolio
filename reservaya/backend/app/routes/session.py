from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import select

from ..auth import COOKIE, DUMMY_HASH, passwords, set_session
from ..deps import DB, AccountDep, OptionalAccount, SettingsDep
from ..limits import client_ip
from ..models import DemoSpace, User
from ..queries import commit
from ..sandbox import enter_demo, reserved_email
from ..schemas import Account, DemoRequest, Login, SessionOut, SignUp
from ..time_slots import db_utc, now_utc

router = APIRouter(tags=["Sesión"])


@router.post("/api/auth/register", response_model=Account, status_code=201)
def register(data: SignUp, request: Request, response: Response, session: DB, settings: SettingsDep) -> User:
    request.app.state.limits.check("registro", client_ip(request), limit=20, seconds=3600)
    if reserved_email(data.email):
        raise HTTPException(422, "Ese correo está reservado para la demostración. Usa otro.")
    user = User(
        email=data.email.lower(),
        name=data.name,
        password_hash=passwords.hash(data.password),
        created_at=now_utc(),
    )
    session.add(user)
    commit(session, "Ya existe una cuenta con ese correo. Inicia sesión.")
    set_session(response, settings.jwt_secret, user.id, settings.secure_cookies)
    return user


@router.post("/api/auth/login", response_model=Account)
def login(data: Login, request: Request, response: Response, session: DB, settings: SettingsDep) -> User:
    limits, ip, email = request.app.state.limits, client_ip(request), data.email.lower()
    pair = f"{ip}|{email}"
    limits.check("ingreso-ip", ip, limit=40, seconds=600, record=False)
    limits.check("ingreso-cuenta", pair, limit=8, seconds=600, record=False)
    user = session.scalar(select(User).where(User.email == email, User.demo_id.is_(None)))
    valid = passwords.verify(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid:
        limits.record("ingreso-ip", ip)
        limits.record("ingreso-cuenta", pair)
        raise HTTPException(401, "Correo o contraseña incorrectos.")
    if not user.active:
        raise HTTPException(403, "Esta cuenta está desactivada. Contacta al recinto.")
    limits.clear("ingreso-cuenta", pair)
    set_session(response, settings.jwt_secret, user.id, settings.secure_cookies)
    return user


@router.post("/api/auth/logout", status_code=204)
def logout(response: Response, settings: SettingsDep) -> None:
    response.delete_cookie(
        COOKIE, path="/api", httponly=True, secure=settings.secure_cookies, samesite="strict"
    )


@router.get("/api/auth/me", response_model=Account)
def me(user: AccountDep) -> User:
    return user


@router.get("/api/auth/session")
def current_session(user: OptionalAccount, session: DB, settings: SettingsDep) -> SessionOut:
    """Como `/me`, pero responde 200 sin sesión: la web lo consulta en cada visita."""
    space = session.get(DemoSpace, user.demo_id) if user and user.demo_id else None
    return SessionOut(
        account=Account.model_validate(user) if user else None,
        demo_available=settings.demo_spaces,
        demo_expires_at=db_utc(space.expires_at) if space else None,
    )


@router.post("/api/demo", response_model=Account, status_code=201)
def demo(
    data: DemoRequest,
    request: Request,
    response: Response,
    current: OptionalAccount,
    session: DB,
    settings: SettingsDep,
) -> User:
    """Abre un recinto de prueba privado, o cambia de rol dentro del que ya está abierto."""
    if not settings.demo_spaces:
        raise HTTPException(404, "La demostración no está habilitada.")
    if current is None or current.demo_id is None:
        request.app.state.limits.check("demo", client_ip(request), limit=5, seconds=3600)
    user = enter_demo(session, data.role, current.demo_id if current else None)
    set_session(response, settings.jwt_secret, user.id, settings.secure_cookies)
    return user
