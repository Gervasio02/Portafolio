from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Path, Request
from sqlalchemy.orm import Session

from .auth import session_id
from .models import DemoSpace, User
from .settings import Settings
from .time_slots import db_utc, now_utc


def get_db(request: Request) -> Iterator[Session]:
    with request.app.state.sessions() as session:
        yield session


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


DB = Annotated[Session, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
IdPath = Annotated[int, Path(gt=0, le=2_147_483_647)]


def account(request: Request, session: DB, settings: SettingsDep) -> User:
    user = session.get(User, session_id(request, settings.jwt_secret))
    if user is None:
        raise HTTPException(401, "Tu sesión terminó. Vuelve a ingresar.")
    if not user.active:
        raise HTTPException(401, "Esta cuenta está desactivada. Contacta al recinto.")
    if user.demo_id is not None:
        # La copia se borra cuando alguien abre otra: hasta entonces, vencida ya no sirve.
        space = session.get(DemoSpace, user.demo_id)
        if space is None or db_utc(space.expires_at) <= now_utc():
            raise HTTPException(401, "Tu recinto de prueba venció. Abre uno nuevo para seguir.")
    return user


def optional_account(request: Request, session: DB, settings: SettingsDep) -> User | None:
    try:
        return account(request, session, settings)
    except HTTPException:
        return None


AccountDep = Annotated[User, Depends(account)]
OptionalAccount = Annotated[User | None, Depends(optional_account)]


def admin(user: AccountDep) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Solo administración puede realizar esta acción.")
    return user


AdminDep = Annotated[User, Depends(admin)]


def venue(user: OptionalAccount) -> int | None:
    """Recinto que ve quien consulta: el real (None) o su copia de demostración."""
    return user.demo_id if user else None


VenueDep = Annotated[int | None, Depends(venue)]
