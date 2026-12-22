from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException

CHILE = ZoneInfo("America/Santiago")
MAX_ADVANCE = 60
PEAK_HOURS = range(18, 22)


def now_utc() -> datetime:
    return datetime.now(UTC)


def today_chile() -> date:
    return now_utc().astimezone(CHILE).date()


def slot_time(day: date, hour: int) -> datetime:
    return datetime.combine(day, time(hour, tzinfo=CHILE)).astimezone(UTC)


def day_bounds(day: date) -> tuple[datetime, datetime]:
    return slot_time(day, 0), slot_time(day + timedelta(days=1), 0)


def db_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def local(value: datetime) -> datetime:
    return db_utc(value).astimezone(CHILE)


def available_day(day: date) -> None:
    today = today_chile()
    if not today <= day <= today + timedelta(days=MAX_ADVANCE):
        raise HTTPException(422, f"Elige una fecha dentro de los próximos {MAX_ADVANCE} días.")


def future_slot(day: date, hour: int) -> datetime:
    available_day(day)
    starts_at = slot_time(day, hour)
    if starts_at <= now_utc():
        raise HTTPException(422, "El horario ya pasó.")
    return starts_at


def slot_price(base_price: int, hour: int, peak_percent: int = 20) -> int:
    """Los turnos que parten entre las 18 y las 21 horas llevan el recargo de punta del servicio."""
    return (base_price * (100 + peak_percent) + 50) // 100 if hour in PEAK_HOURS else base_price
