import logging
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError

from ..deps import DB, AccountDep, IdPath, VenueDep
from ..models import Booking, User
from ..queries import (
    as_booking,
    as_service,
    commit,
    get_booking,
    get_service,
    own_bookings,
    place_booking,
    venue_services,
)
from ..queries import availability as read_availability
from ..schemas import AvailabilityOut, BookingCreate, BookingOut, ServiceAvailability, ServiceOut
from ..time_slots import MAX_ADVANCE, available_day, db_utc, future_slot, now_utc, today_chile

log = logging.getLogger("uvicorn.error")
router = APIRouter()
MAX_ACTIVE = 6


@router.get("/api/health", tags=["Sistema"], responses={503: {"description": "Sin base de datos."}})
def health(session: DB, response: Response) -> dict:
    # El portal lee el código de estado desde otro dominio. Solo esta ruta abre CORS, sin credenciales.
    response.headers["Access-Control-Allow-Origin"] = "*"
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError:
        log.exception("salud: la base de datos no responde")
        response.status_code = 503
        return {"ok": False}
    return {"ok": True}


@router.get("/api/services", response_model=list[ServiceOut], tags=["Disponibilidad"])
def services(venue: VenueDep, session: DB) -> list[ServiceOut]:
    return [as_service(*row) for row in venue_services(session, venue, public=True)]


@router.get("/api/availability", tags=["Disponibilidad"])
def all_availability(
    day: date,
    venue: VenueDep,
    session: DB,
    days: Annotated[int, Query(ge=1, le=7)] = 1,
    service_id: Annotated[int | None, Query(gt=0, le=2_147_483_647)] = None,
) -> list[ServiceAvailability]:
    """Turnos de todas las canchas (o de una) para uno o varios días seguidos."""
    available_day(day)
    if service_id is None:
        chosen = [service for service, _ in venue_services(session, venue, public=True)]
    else:
        chosen = [get_service(session, service_id, venue)]
    last = today_chile() + timedelta(days=MAX_ADVANCE)
    span = [day + timedelta(days=i) for i in range(days)]
    return read_availability(session, chosen, [value for value in span if value <= last])


@router.get(
    "/api/services/{service_id}/availability", response_model=AvailabilityOut, tags=["Disponibilidad"]
)
def availability(service_id: IdPath, day: date, venue: VenueDep, session: DB) -> AvailabilityOut:
    available_day(day)
    return read_availability(session, [get_service(session, service_id, venue)], [day])[0]


@router.post(
    "/api/bookings",
    response_model=BookingOut,
    status_code=201,
    tags=["Reservas"],
    responses={409: {"description": "La franja ya fue reservada o bloqueada, o el precio cambió."}},
)
def book(data: BookingCreate, user: AccountDep, session: DB) -> BookingOut:
    future_slot(data.day, data.hour)
    if user.role != "admin":
        # El candado sobre la cuenta evita pasar el tope con solicitudes paralelas.
        session.scalar(select(User.id).where(User.id == user.id).with_for_update())
        active = session.scalar(
            select(func.count(Booking.id)).where(
                Booking.user_id == user.id, Booking.status == "confirmed", Booking.starts_at > now_utc()
            )
        )
        if active >= MAX_ACTIVE:
            raise HTTPException(
                409, f"Puedes tener hasta {MAX_ACTIVE} reservas próximas. Cancela una para tomar otra."
            )
    booking = place_booking(session, data.service_id, data.day, data.hour, user)
    if data.expected_price is not None and data.expected_price != booking.price:
        price = f"${booking.price:,}".replace(",", ".")
        session.rollback()
        raise HTTPException(409, f"El precio de este turno cambió a {price}. Revisa el total y confirma.")
    commit(session, "Otra persona ya reservó este horario. Elige otro turno.")
    return as_booking(session, booking)


@router.get("/api/bookings/{booking_id}/receipt", tags=["Reservas"])
def receipt(booking_id: IdPath, user: AccountDep, session: DB) -> dict:
    booking = get_booking(session, booking_id, user)
    return {
        "reference": f"RY-{booking.id}",
        "simulated": True,
        "booking": as_booking(session, booking).model_dump(),
        "note": "Comprobante de reserva simulada, sin validez tributaria. El estado refleja la consulta actual.",
    }


@router.get("/api/bookings", response_model=list[BookingOut], tags=["Reservas"])
def bookings(user: AccountDep, session: DB) -> list[BookingOut]:
    return own_bookings(session, user)


@router.delete("/api/bookings/{booking_id}", response_model=BookingOut, tags=["Reservas"])
def cancel(booking_id: IdPath, user: AccountDep, session: DB) -> BookingOut:
    return cancel_booking(session, booking_id, user)


def cancel_booking(session: DB, booking_id: int, user: User, reason: str | None = None) -> BookingOut:
    booking = get_booking(session, booking_id, user, lock=True)
    if booking.status == "confirmed":
        if db_utc(booking.starts_at) <= now_utc():
            raise HTTPException(409, "No se puede cancelar un turno que ya comenzó.")
        own = booking.user_id == user.id and booking.customer_name is None
        booking.status = "cancelled"
        booking.cancelled_at = now_utc()
        booking.cancelled_by = "client" if own else "venue"
        booking.cancel_reason = reason
        session.commit()
    return as_booking(session, booking)
