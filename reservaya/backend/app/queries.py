"""Consultas y reglas compartidas. Todo pasa por `demo_id`: nadie alcanza datos de otro recinto."""

from collections.abc import Iterable
from datetime import date

from fastapi import HTTPException
from sqlalchemy import Select, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .models import Block, Booking, Court, Schedule, Service, User
from .schemas import AdminBookingOut, BookingOut, ServiceAvailability, ServiceData, ServiceOut, SlotOut
from .time_slots import db_utc, local, now_utc, slot_price, slot_time


def in_venue(column, demo_id: int | None):
    return column.is_(None) if demo_id is None else column == demo_id


def commit(session: Session, message: str) -> None:
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        raise HTTPException(409, message) from error


def get_court(session: Session, court_id: int, demo_id: int | None, lock: bool = False) -> Court:
    query = select(Court).where(Court.id == court_id, in_venue(Court.demo_id, demo_id))
    court = session.scalar(
        query.with_for_update().execution_options(populate_existing=True) if lock else query
    )
    if court is None:
        raise HTTPException(404, "Cancha no encontrada.")
    return court


def get_service(session: Session, service_id: int, demo_id: int | None, public: bool = True) -> Service:
    query = (
        select(Service)
        .join(Court, Court.id == Service.court_id)
        .where(Service.id == service_id, in_venue(Court.demo_id, demo_id))
        .execution_options(populate_existing=True)
    )
    if public:
        query = query.where(Service.active, Court.active)
    service = session.scalar(query)
    if service is None:
        raise HTTPException(404, "Servicio no disponible.")
    return service


def get_booking(session: Session, booking_id: int, user: User, lock: bool = False) -> Booking:
    query = (
        select(Booking)
        .join(Court, Court.id == Booking.court_id)
        .where(Booking.id == booking_id, in_venue(Court.demo_id, user.demo_id))
    )
    if user.role != "admin":
        query = query.where(Booking.user_id == user.id)
    booking = session.scalar(query.with_for_update(of=Booking) if lock else query)
    if booking is None:
        raise HTTPException(404, "Reserva no encontrada.")
    return booking


def upcoming_bookings(session: Session, court_id: int) -> list[Booking]:
    return list(
        session.scalars(
            select(Booking)
            .where(Booking.court_id == court_id, Booking.status == "confirmed", Booking.starts_at > now_utc())
            .order_by(Booking.starts_at)
        )
    )


def place_booking(session: Session, service_id: int, day: date, hour: int, user: User, **extra) -> Booking:
    """Valida y agrega la reserva con la cancha bloqueada. Quien llama hace el commit."""
    starts_at = slot_time(day, hour)
    court = get_court(
        session, get_service(session, service_id, user.demo_id).court_id, user.demo_id, lock=True
    )
    # Se relee con el candado tomado: precio o visibilidad pudieron cambiar en la espera.
    service = get_service(session, service_id, user.demo_id)
    if starts_at <= now_utc():
        raise HTTPException(422, "El horario ya pasó.")
    if not session.scalar(
        select(Schedule.id).where(
            Schedule.court_id == court.id, Schedule.weekday == day.weekday(), Schedule.hour == hour
        )
    ):
        raise HTTPException(409, "La cancha no abre en ese horario. Elige otro turno.")
    if session.scalar(select(Block.id).where(Block.court_id == court.id, Block.starts_at == starts_at)):
        raise HTTPException(409, "Este horario está bloqueado por el recinto. Elige otro turno.")
    taken = session.scalar(
        select(Booking).where(
            Booking.court_id == court.id, Booking.starts_at == starts_at, Booking.status == "confirmed"
        )
    )
    if taken:
        own = taken.user_id == user.id and taken.customer_name is None and not extra.get("customer_name")
        raise HTTPException(
            409,
            "Ya tienes reservado este turno. Está en Mis reservas."
            if own
            else "Otra persona ya reservó este horario. Elige otro turno.",
        )
    booking = Booking(
        user_id=user.id,
        service_id=service.id,
        court_id=court.id,
        starts_at=starts_at,
        created_at=now_utc(),
        price=slot_price(service.price, hour, service.peak_percent),
        **extra,
    )
    session.add(booking)
    return booking


def availability(
    session: Session, services: Iterable[Service], days: list[date]
) -> list[ServiceAvailability]:
    services = list(services)
    if not services or not days:
        return []
    courts = {service.court_id for service in services}
    hours: dict[tuple[int, int], list[int]] = {}
    for row in session.scalars(select(Schedule).where(Schedule.court_id.in_(courts)).order_by(Schedule.hour)):
        hours.setdefault((row.court_id, row.weekday), []).append(row.hour)
    first, last = slot_time(min(days), 0), slot_time(max(days), 23)

    def taken(model, *conditions) -> set:
        rows = session.execute(
            select(model.court_id, model.starts_at).where(
                model.court_id.in_(courts), model.starts_at.between(first, last), *conditions
            )
        )
        return {(court_id, db_utc(starts_at)) for court_id, starts_at in rows}

    booked = taken(Booking, Booking.status == "confirmed")
    blocked = taken(Block)
    now = now_utc()
    result = []
    for service in services:
        for day in days:
            slots = []
            for hour in hours.get((service.court_id, day.weekday()), []):
                key = (service.court_id, slot_time(day, hour))
                status = (
                    "elapsed"
                    if key[1] <= now
                    else "blocked"
                    if key in blocked
                    else "booked"
                    if key in booked
                    else "available"
                )
                slots.append(SlotOut(hour=hour, available=status == "available", status=status))
            result.append(
                ServiceAvailability(
                    service_id=service.id,
                    day=day,
                    slots=slots,
                    rates={s.hour: slot_price(service.price, s.hour, service.peak_percent) for s in slots},
                )
            )
    return result


def booking_fields(booking: Booking, service: str, court: str) -> dict:
    return {
        "id": booking.id,
        "service_id": booking.service_id,
        "service": service,
        "court": court,
        "starts_at": db_utc(booking.starts_at),
        "status": booking.status,
        "price": booking.price,
        "cancelled_by": booking.cancelled_by,
        "cancel_reason": booking.cancel_reason,
    }


def as_booking(session: Session, booking: Booking) -> BookingOut:
    service = session.get(Service, booking.service_id)
    court = session.get(Court, booking.court_id)
    return BookingOut(**booking_fields(booking, service.name, court.name))


def admin_booking_query(demo_id: int | None) -> Select:
    return (
        select(Booking, Service.name, Court.name, User)
        .join(Service, Service.id == Booking.service_id)
        .join(Court, Court.id == Booking.court_id)
        .join(User, User.id == Booking.user_id)
        .where(in_venue(Court.demo_id, demo_id))
    )


def as_admin_booking(booking: Booking, service: str, court: str, user: User) -> AdminBookingOut:
    walk_in = booking.customer_name is not None
    return AdminBookingOut(
        **booking_fields(booking, service, court),
        court_id=booking.court_id,
        created_at=db_utc(booking.created_at),
        customer=booking.customer_name or user.name,
        contact=booking.customer_phone if walk_in else user.email,
        walk_in=walk_in,
    )


def own_bookings(session: Session, user: User) -> list[BookingOut]:
    rows = session.execute(
        select(Booking, Service.name, Court.name)
        .join(Service, Service.id == Booking.service_id)
        .join(Court, Court.id == Booking.court_id)
        .where(Booking.user_id == user.id, Booking.customer_name.is_(None))
        .order_by(Booking.starts_at.desc(), Booking.id.desc())
        .limit(200)
    )
    return [BookingOut(**booking_fields(*row)) for row in rows]


def as_service(service: Service, court: str) -> ServiceOut:
    return ServiceOut(
        id=service.id, court=court, **ServiceData.model_validate(service, from_attributes=True).model_dump()
    )


def venue_services(session: Session, demo_id: int | None, public: bool) -> list[tuple[Service, str]]:
    query = (
        select(Service, Court.name).join(Court).where(in_venue(Court.demo_id, demo_id)).order_by(Service.id)
    )
    if public:
        query = query.where(Service.active, Court.active)
    return [tuple(row) for row in session.execute(query)]


def count_outside_schedule(session: Session, court_id: int, weekdays: set[int]) -> int:
    open_hours = {
        (row.weekday, row.hour)
        for row in session.scalars(select(Schedule).where(Schedule.court_id == court_id))
    }
    starts = [local(booking.starts_at) for booking in upcoming_bookings(session, court_id)]
    return sum(
        start.weekday() in weekdays and (start.weekday(), start.hour) not in open_hours for start in starts
    )


def count(session: Session, query: Select) -> int:
    return session.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
