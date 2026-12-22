import csv
import io
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import String, cast, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from ..deps import DB, AdminDep, IdPath
from ..models import Block, Booking, Court, Schedule, Service, User
from ..queries import (
    admin_booking_query,
    as_admin_booking,
    as_service,
    commit,
    count,
    count_outside_schedule,
    get_court,
    get_service,
    in_venue,
    place_booking,
    upcoming_bookings,
    venue_services,
)
from ..schemas import (
    AdminBookingCreate,
    AdminBookingOut,
    BlockData,
    BlockRange,
    BookingOut,
    CancelData,
    CourtCreate,
    CourtData,
    CourtOut,
    ScheduleData,
    ScheduleOut,
    ServiceData,
    ServiceOut,
    UserOut,
    UserPatch,
    WeekData,
    WeekOut,
)
from ..time_slots import available_day, day_bounds, db_utc, future_slot, local, now_utc, slot_time
from .public import cancel_booking

router = APIRouter(prefix="/api/admin", tags=["Administración"])
MAX_COURTS = 20
MAX_SERVICES = 60
MAX_BLOCK_DAYS = 31

ReportDay = Annotated[date, Query(ge=date(2020, 1, 1), le=date(2100, 1, 1))]
OptionalDay = Annotated[date | None, Query(ge=date(2020, 1, 1), le=date(2100, 1, 1))]
OptionalId = Annotated[int | None, Query(gt=0, le=2_147_483_647)]
SearchText = Annotated[str, Query(max_length=100)]


# --- Reservas ---------------------------------------------------------------


@router.get("/bookings", response_model=list[AdminBookingOut])
def list_bookings(
    user: AdminDep,
    session: DB,
    response: Response,
    day: OptionalDay = None,
    court_id: OptionalId = None,
    status: Literal["confirmed", "cancelled"] | None = None,
    q: SearchText = "",
    upcoming: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> list[AdminBookingOut]:
    """Reservas con filtros. El total sin paginar viaja en la cabecera `X-Total-Count`."""
    query = admin_booking_query(user.demo_id)
    if day:
        start, end = day_bounds(day)
        query = query.where(Booking.starts_at >= start, Booking.starts_at < end)
    if court_id:
        query = query.where(Booking.court_id == court_id)
    if status:
        query = query.where(Booking.status == status)
    if upcoming:
        query = query.where(Booking.starts_at > now_utc())
    if words := q.replace("\x00", "").strip():
        number = words.upper().removeprefix("RY-")
        query = query.where(
            or_(
                User.name.icontains(words, autoescape=True) & Booking.customer_name.is_(None),
                User.email.icontains(words, autoescape=True) & Booking.customer_name.is_(None),
                Booking.customer_name.icontains(words, autoescape=True),
                Booking.customer_phone.icontains(words, autoescape=True),
                cast(Booking.id, String) == number,
            )
        )
    response.headers["X-Total-Count"] = str(count(session, query.with_only_columns(Booking.id)))
    order = Booking.starts_at.asc() if day or upcoming else Booking.starts_at.desc()
    rows = session.execute(query.order_by(order, Booking.id.desc()).limit(limit).offset(offset))
    return [as_admin_booking(*row) for row in rows]


@router.post("/bookings", response_model=AdminBookingOut, status_code=201)
def book_for_customer(data: AdminBookingCreate, user: AdminDep, session: DB) -> AdminBookingOut:
    """Anota un turno para alguien que llamó o llegó al mesón."""
    future_slot(data.day, data.hour)
    booking = place_booking(
        session,
        data.service_id,
        data.day,
        data.hour,
        user,
        customer_name=data.customer_name,
        customer_phone=data.customer_phone or None,
    )
    commit(session, "Otra persona ya reservó este horario. Elige otro turno.")
    row = session.execute(admin_booking_query(user.demo_id).where(Booking.id == booking.id)).one()
    return as_admin_booking(*row)


@router.post("/bookings/{booking_id}/cancel", response_model=BookingOut)
def cancel_for_venue(booking_id: IdPath, data: CancelData, user: AdminDep, session: DB) -> BookingOut:
    """Cancela con un motivo que la persona verá en Mis reservas."""
    return cancel_booking(session, booking_id, user, data.reason)


# --- Agenda y resumen -------------------------------------------------------


@router.get("/agenda")
def agenda(day: ReportDay, user: AdminDep, session: DB) -> dict:
    """La planilla del día: cada cancha con sus turnos abiertos, reservados y bloqueados."""
    start, end = day_bounds(day)
    courts = session.scalars(
        select(Court).where(in_venue(Court.demo_id, user.demo_id)).order_by(Court.id)
    ).all()
    ids = [court.id for court in courts]
    cells: dict[tuple[int, int], dict] = {}
    for row in session.scalars(
        select(Schedule).where(Schedule.court_id.in_(ids), Schedule.weekday == day.weekday())
    ):
        cells[(row.court_id, row.hour)] = {"hour": row.hour, "state": "open"}
    for block in session.scalars(
        select(Block).where(Block.court_id.in_(ids), Block.starts_at >= start, Block.starts_at < end)
    ):
        hour = local(block.starts_at).hour
        cells[(block.court_id, hour)] = {
            "hour": hour,
            "state": "blocked",
            "block": {"id": block.id, "reason": block.reason},
        }
    rows = session.execute(
        admin_booking_query(user.demo_id).where(
            Booking.starts_at >= start, Booking.starts_at < end, Booking.status == "confirmed"
        )
    )
    for row in rows:
        booking = as_admin_booking(*row)
        hour = local(booking.starts_at).hour
        # Una reserva se muestra aunque el horario haya cambiado después: hay que respetarla.
        cells[(booking.court_id, hour)] = {"hour": hour, "state": "booked", "booking": booking}
    now = now_utc()
    for (_, hour), cell in cells.items():
        cell["past"] = slot_time(day, hour) <= now
    return {
        "day": day,
        "courts": [
            {
                "id": court.id,
                "name": court.name,
                "active": court.active,
                "cells": [cells[key] for key in sorted(cells) if key[0] == court.id],
            }
            for court in courts
            if court.active or any(key[0] == court.id and cells[key]["state"] == "booked" for key in cells)
        ],
    }


@router.get("/occupancy")
def occupancy(day: ReportDay, user: AdminDep, session: DB, court_id: OptionalId = None) -> dict:
    """Ocupación sobre el horario vigente; una reserva fuera de ese horario cuenta como turno."""
    if court_id is not None:
        ids = [get_court(session, court_id, user.demo_id).id]
    else:
        ids = list(
            session.scalars(select(Court.id).where(in_venue(Court.demo_id, user.demo_id), Court.active))
        )
    start, end = day_bounds(day)

    def starts(model, *conditions) -> set:
        rows = session.execute(
            select(model.court_id, model.starts_at).where(
                model.court_id.in_(ids), model.starts_at >= start, model.starts_at < end, *conditions
            )
        )
        return {(court, db_utc(value)) for court, value in rows}

    schedule = session.scalars(
        select(Schedule).where(Schedule.weekday == day.weekday(), Schedule.court_id.in_(ids))
    )
    reserved = starts(Booking, Booking.status == "confirmed")
    slots = {(item.court_id, slot_time(day, item.hour)) for item in schedule} | reserved
    blocked = slots & starts(Block)
    usable = slots - blocked
    occupied = len(usable & reserved)
    return {
        "day": day.isoformat(),
        "scheduled": len(slots),
        "blocked": len(blocked),
        "bookable": len(usable),
        "occupied": occupied,
        "percentage": round(100 * occupied / len(usable), 1) if usable else None,
    }


def check_range(start: date, end: date) -> None:
    if end < start:
        raise HTTPException(422, "La fecha de término no puede ser anterior a la de inicio.")
    if (end - start).days > 92:
        raise HTTPException(422, "Elige un período de hasta 3 meses.")


@router.get("/report")
def report(start: ReportDay, end: ReportDay, user: AdminDep, session: DB) -> dict:
    """Reservas y montos del período, por cancha y por hora de inicio."""
    check_range(start, end)
    rows = session.execute(
        select(Booking.court_id, Court.name, Booking.starts_at, Booking.status, Booking.price)
        .join(Court, Court.id == Booking.court_id)
        .where(
            in_venue(Court.demo_id, user.demo_id),
            Booking.starts_at >= day_bounds(start)[0],
            Booking.starts_at < day_bounds(end)[1],
        )
        .order_by(Booking.court_id)
    ).all()
    courts: dict[int, dict] = {}
    hours: dict[int, int] = {}
    cancelled = 0
    for court_id, name, starts_at, status, price in rows:
        if status != "confirmed":
            cancelled += 1
            continue
        entry = courts.setdefault(court_id, {"id": court_id, "name": name, "bookings": 0, "amount": 0})
        entry["bookings"] += 1
        entry["amount"] += price
        hour = local(starts_at).hour
        hours[hour] = hours.get(hour, 0) + 1
    return {
        "bookings": len(rows) - cancelled,
        "cancelled": cancelled,
        "amount": sum(entry["amount"] for entry in courts.values()),
        "courts": list(courts.values()),
        "hours": [{"hour": hour, "bookings": hours[hour]} for hour in sorted(hours)],
    }


def csv_text(value: str | None) -> str:
    """Un nombre como `=HYPERLINK(...)` se ejecutaría al abrir la planilla: se antepone un apóstrofo."""
    value = (value or "").strip()
    return f"'{value}" if value[:1] in {"=", "+", "-", "@", "\t", "\r"} else value


@router.get("/bookings.csv")
def export_bookings(start: ReportDay, end: ReportDay, user: AdminDep, session: DB) -> Response:
    check_range(start, end)
    rows = session.execute(
        admin_booking_query(user.demo_id)
        .where(Booking.starts_at >= day_bounds(start)[0], Booking.starts_at < day_bounds(end)[1])
        .order_by(Booking.starts_at, Booking.court_id)
    )
    output = io.StringIO()
    writer = csv.writer(output, delimiter=";", lineterminator="\r\n")
    writer.writerow(
        [
            "Reserva",
            "Fecha",
            "Hora",
            "Cancha",
            "Servicio",
            "Cliente",
            "Contacto",
            "Estado",
            "Precio",
            "Motivo",
        ]
    )
    for row in rows:
        item = as_admin_booking(*row)
        when = local(item.starts_at)
        writer.writerow(
            [
                f"RY-{item.id}",
                when.strftime("%d-%m-%Y"),
                when.strftime("%H:%M"),
                csv_text(item.court),
                csv_text(item.service),
                csv_text(item.customer),
                csv_text(item.contact),
                "Confirmada" if item.status == "confirmed" else "Cancelada",
                item.price,
                csv_text(item.cancel_reason),
            ]
        )
    return Response(
        # El BOM hace que Excel lea bien las tildes.
        "\ufeff" + output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="reservas-{start}-a-{end}.csv"'},
    )


# --- Canchas y servicios ----------------------------------------------------


@router.get("/courts", response_model=list[CourtOut])
def courts(user: AdminDep, session: DB) -> list[CourtOut]:
    pending = (
        select(Booking.court_id, func.count(Booking.id).label("total"))
        .where(Booking.status == "confirmed", Booking.starts_at > now_utc())
        .group_by(Booking.court_id)
        .subquery()
    )
    rows = session.execute(
        select(Court, pending.c.total)
        .outerjoin(pending, pending.c.court_id == Court.id)
        .where(in_venue(Court.demo_id, user.demo_id))
        .order_by(Court.id)
    )
    return [
        CourtOut(id=court.id, name=court.name, active=court.active, upcoming=total or 0)
        for court, total in rows
    ]


@router.post("/courts", response_model=CourtOut, status_code=201)
def create_court(data: CourtCreate, user: AdminDep, session: DB) -> CourtOut:
    total = session.scalar(select(func.count(Court.id)).where(in_venue(Court.demo_id, user.demo_id)))
    if total >= MAX_COURTS:
        raise HTTPException(409, f"El recinto llega hasta {MAX_COURTS} canchas.")
    copied = []
    if data.copy_schedule_from:
        source = get_court(session, data.copy_schedule_from, user.demo_id)
        copied = session.scalars(select(Schedule).where(Schedule.court_id == source.id)).all()
    court = Court(name=data.name, active=data.active, demo_id=user.demo_id)
    court_schedule = [(row.weekday, row.hour) for row in copied]
    session.add(court)
    try_flush(session)
    session.add_all([Schedule(court_id=court.id, weekday=day, hour=hour) for day, hour in court_schedule])
    session.commit()
    return CourtOut(id=court.id, name=court.name, active=court.active, upcoming=0)


def try_flush(session: DB) -> None:
    try:
        session.flush()
    except IntegrityError as error:
        session.rollback()
        raise HTTPException(409, "Ya tienes una cancha con ese nombre.") from error


@router.put("/courts/{court_id}", response_model=CourtOut)
def update_court(court_id: IdPath, data: CourtData, user: AdminDep, session: DB) -> CourtOut:
    court = get_court(session, court_id, user.demo_id, lock=True)
    pending = len(upcoming_bookings(session, court.id))
    if court.active and not data.active and pending:
        raise HTTPException(
            409,
            f"Esta cancha tiene {pending} "
            f"{'reserva próxima' if pending == 1 else 'reservas próximas'}. "
            "Cancélalas o espera a que pasen antes de cerrarla.",
        )
    court.name, court.active = data.name, data.active
    commit(session, "Ya tienes una cancha con ese nombre.")
    return CourtOut(id=court.id, name=court.name, active=court.active, upcoming=pending)


@router.get("/services", response_model=list[ServiceOut])
def services(user: AdminDep, session: DB) -> list[ServiceOut]:
    return [as_service(*row) for row in venue_services(session, user.demo_id, public=False)]


@router.post("/services", response_model=ServiceOut, status_code=201)
def create_service(data: ServiceData, user: AdminDep, session: DB) -> ServiceOut:
    court = get_court(session, data.court_id, user.demo_id, lock=True)
    if len(venue_services(session, user.demo_id, public=False)) >= MAX_SERVICES:
        raise HTTPException(409, f"El recinto llega hasta {MAX_SERVICES} servicios.")
    service = Service(**data.model_dump())
    session.add(service)
    session.commit()
    return as_service(service, court.name)


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(service_id: IdPath, data: ServiceData, user: AdminDep, session: DB) -> ServiceOut:
    service = get_service(session, service_id, user.demo_id, public=False)
    if service.court_id != data.court_id:
        raise HTTPException(422, "Crea otro servicio para cambiar la cancha.")
    court = get_court(session, data.court_id, user.demo_id, lock=True)
    for key, value in data.model_dump().items():
        setattr(service, key, value)
    session.commit()
    return as_service(service, court.name)


# --- Horarios y bloqueos ----------------------------------------------------


@router.get("/courts/{court_id}/schedule", response_model=list[ScheduleData])
def schedule(court_id: IdPath, user: AdminDep, session: DB) -> list[ScheduleData]:
    get_court(session, court_id, user.demo_id)
    rows = session.scalars(
        select(Schedule).where(Schedule.court_id == court_id).order_by(Schedule.weekday, Schedule.hour)
    ).all()
    return [
        ScheduleData(weekday=day, hours=[row.hour for row in rows if row.weekday == day]) for day in range(7)
    ]


def save_schedule(session: DB, court_id: int, days: list[ScheduleData]) -> int:
    weekdays = {entry.weekday for entry in days}
    session.execute(delete(Schedule).where(Schedule.court_id == court_id, Schedule.weekday.in_(weekdays)))
    session.add_all(
        [Schedule(court_id=court_id, weekday=day.weekday, hour=hour) for day in days for hour in day.hours]
    )
    session.flush()
    kept = count_outside_schedule(session, court_id, weekdays)
    session.commit()
    return kept


@router.put("/courts/{court_id}/schedule", response_model=ScheduleOut)
def put_schedule(court_id: IdPath, data: ScheduleData, user: AdminDep, session: DB) -> ScheduleOut:
    get_court(session, court_id, user.demo_id, lock=True)
    return ScheduleOut(**data.model_dump(), kept_bookings=save_schedule(session, court_id, [data]))


@router.put("/courts/{court_id}/week", response_model=WeekOut)
def put_week(court_id: IdPath, data: WeekData, user: AdminDep, session: DB) -> WeekOut:
    """Guarda varios días de una vez: o quedan todos o no queda ninguno."""
    get_court(session, court_id, user.demo_id, lock=True)
    return WeekOut(days=data.days, kept_bookings=save_schedule(session, court_id, data.days))


@router.get("/courts/{court_id}/blocks")
def blocks(court_id: IdPath, user: AdminDep, session: DB) -> list[dict]:
    get_court(session, court_id, user.demo_id)
    rows = session.scalars(
        select(Block).where(Block.court_id == court_id, Block.starts_at > now_utc()).order_by(Block.starts_at)
    )
    return [{"id": row.id, "starts_at": db_utc(row.starts_at), "reason": row.reason} for row in rows]


@router.post("/courts/{court_id}/blocks", status_code=201)
def block(court_id: IdPath, data: BlockData, user: AdminDep, session: DB) -> dict:
    starts_at = future_slot(data.day, data.hour)
    get_court(session, court_id, user.demo_id, lock=True)
    if session.scalar(
        select(Booking.id).where(
            Booking.court_id == court_id, Booking.starts_at == starts_at, Booking.status == "confirmed"
        )
    ):
        raise HTTPException(409, "Cancela la reserva existente antes de bloquear.")
    item = Block(court_id=court_id, starts_at=starts_at, reason=data.reason)
    session.add(item)
    commit(session, "El horario ya está bloqueado.")
    return {"id": item.id, "starts_at": starts_at, "reason": item.reason}


@router.post("/courts/{court_id}/blocks/range", status_code=201)
def block_range(court_id: IdPath, data: BlockRange, user: AdminDep, session: DB) -> dict:
    """Bloquea un tramo (una tarde, un feriado, una semana). Si choca con reservas, no bloquea nada."""
    available_day(data.start_day)
    available_day(data.end_day)
    span = (data.end_day - data.start_day).days + 1
    if span > MAX_BLOCK_DAYS:
        raise HTTPException(422, f"Bloquea hasta {MAX_BLOCK_DAYS} días por vez.")
    court = get_court(session, court_id, user.demo_id, lock=True)
    open_hours = {
        (row.weekday, row.hour)
        for row in session.scalars(select(Schedule).where(Schedule.court_id == court.id))
    }
    now = now_utc()
    starts = [
        slot_time(day, hour)
        for day in (data.start_day + timedelta(days=i) for i in range(span))
        for hour in range(data.from_hour, data.to_hour)
        if (day.weekday(), hour) in open_hours and slot_time(day, hour) > now
    ]
    if not starts:
        raise HTTPException(422, "La cancha no abre en ese tramo, o ya pasó: no hay turnos que bloquear.")
    clashes = session.scalars(
        select(Booking.starts_at)
        .where(Booking.court_id == court.id, Booking.status == "confirmed", Booking.starts_at.in_(starts))
        .order_by(Booking.starts_at)
    ).all()
    if clashes:
        listed = ", ".join(local(value).strftime("%d-%m a las %H:%M") for value in clashes[:3])
        more = f" y {len(clashes) - 3} más" if len(clashes) > 3 else ""
        raise HTTPException(409, f"Hay reservas en ese tramo: {listed}{more}. Cancélalas antes de bloquear.")
    created = session.execute(
        insert(Block)
        .values([{"court_id": court.id, "starts_at": value, "reason": data.reason} for value in starts])
        .on_conflict_do_nothing(constraint="uq_blocks_slot")
        .returning(Block.id)
    ).all()
    session.commit()
    return {"created": len(created), "already_blocked": len(starts) - len(created)}


@router.delete("/blocks/{block_id}", status_code=204)
def unblock(block_id: IdPath, user: AdminDep, session: DB) -> None:
    court_id = session.scalar(
        select(Block.court_id)
        .join(Court, Court.id == Block.court_id)
        .where(Block.id == block_id, in_venue(Court.demo_id, user.demo_id))
    )
    if court_id is None:
        raise HTTPException(404, "Bloqueo no encontrado.")
    get_court(session, court_id, user.demo_id, lock=True)
    session.execute(delete(Block).where(Block.id == block_id))
    session.commit()


# --- Cuentas ----------------------------------------------------------------


def user_query(demo_id: int | None):
    stats = (
        select(
            Booking.user_id,
            func.count(Booking.id).label("total"),
            func.count(Booking.id)
            .filter(Booking.status == "confirmed", Booking.starts_at > now_utc())
            .label("upcoming"),
        )
        .where(Booking.customer_name.is_(None))
        .group_by(Booking.user_id)
        .subquery()
    )
    return (
        select(User, stats.c.total, stats.c.upcoming)
        .outerjoin(stats, stats.c.user_id == User.id)
        .where(in_venue(User.demo_id, demo_id))
    )


def as_user(user: User, total: int | None, upcoming: int | None) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        active=user.active,
        created_at=user.created_at,
        bookings=total or 0,
        upcoming=upcoming or 0,
    )


@router.get("/users", response_model=list[UserOut])
def users(
    user: AdminDep,
    session: DB,
    response: Response,
    q: SearchText = "",
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> list[UserOut]:
    query = user_query(user.demo_id)
    if words := q.replace("\x00", "").strip():
        query = query.where(
            User.name.icontains(words, autoescape=True) | User.email.icontains(words, autoescape=True)
        )
    response.headers["X-Total-Count"] = str(count(session, query.with_only_columns(User.id)))
    rows = session.execute(
        query.order_by(User.role, func.lower(User.name), User.id).limit(limit).offset(offset)
    )
    return [as_user(*row) for row in rows]


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: IdPath, data: UserPatch, user: AdminDep, session: DB) -> UserOut:
    if user_id == user.id:
        raise HTTPException(409, "No puedes cambiar tu propio rol ni desactivar tu cuenta.")
    # Se bloquea a toda la administración: dos personas quitándose el rol a la vez dejarían el
    # recinto sin nadie a cargo.
    admins = session.scalars(
        select(User)
        .where(in_venue(User.demo_id, user.demo_id), User.role == "admin")
        .order_by(User.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()
    if not any(item.id == user.id and item.active for item in admins):
        raise HTTPException(403, "Solo administración puede realizar esta acción.")
    target = session.scalar(
        select(User)
        .where(User.id == user_id, in_venue(User.demo_id, user.demo_id))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if target is None:
        raise HTTPException(404, "Cuenta no encontrada.")
    if data.active is not None:
        target.active = data.active
    if data.role is not None:
        target.role = data.role
    session.commit()
    return as_user(*session.execute(user_query(user.demo_id).where(User.id == user_id)).one())
