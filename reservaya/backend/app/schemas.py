from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)


def printable(value: str) -> str:
    """PostgreSQL no guarda el carácter nulo y los de control solo ensucian los listados."""
    if any(ord(char) < 32 and char not in "\n\t" for char in value):
        raise ValueError("El texto tiene caracteres no permitidos.")
    return value


Printable = AfterValidator(printable)
DbId = Annotated[int, Field(gt=0, le=2_147_483_647)]
Email = Annotated[
    str,
    StringConstraints(max_length=254, strip_whitespace=True, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$"),
    Printable,
]
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80), Printable]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160), Printable]
Hour = Annotated[int, Field(ge=8, le=22)]
Weekday = Annotated[int, Field(ge=0, le=6)]
Sport = Literal["futbol", "padel", "tenis"]
Role = Literal["client", "admin"]


class Login(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"examples": [{"email": "cliente@reservaya.test", "password": "tu-contraseña"}]}
    )
    email: Email
    password: Annotated[str, Field(min_length=1, max_length=128)]


class SignUp(Login):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {"name": "Camila Pérez", "email": "camila@example.com", "password": "Una-clave-larga"}
            ]
        }
    )
    name: PersonName
    password: Annotated[str, Field(min_length=10, max_length=128)]


class Account(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    name: str
    role: Role


class SessionOut(BaseModel):
    account: Account | None
    demo_available: bool
    demo_expires_at: datetime | None = None


class DemoRequest(BaseModel):
    role: Role


class ServiceData(BaseModel):
    court_id: DbId
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100), Printable]
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240), Printable]
    sport: Sport
    price: Annotated[int, Field(ge=1, le=200000)]
    peak_percent: Annotated[int, Field(ge=0, le=100)] = 20
    active: bool = True


class ServiceOut(ServiceData):
    model_config = ConfigDict(from_attributes=True)
    id: int
    court: str


class Slot(BaseModel):
    model_config = ConfigDict(json_schema_extra={"examples": [{"day": "2027-03-18", "hour": 18}]})
    day: date
    hour: Hour


class SlotOut(BaseModel):
    hour: int
    available: bool
    status: Literal["available", "booked", "blocked", "elapsed"]


class AvailabilityOut(BaseModel):
    day: date
    slots: list[SlotOut]
    rates: dict[int, int] = Field(default_factory=dict)


class ServiceAvailability(AvailabilityOut):
    service_id: int


class BookingCreate(Slot):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"service_id": 1, "day": "2027-03-18", "hour": 18, "expected_price": 28800}]
        }
    )
    service_id: DbId
    # Precio que la persona vio en pantalla: si cambió mientras decidía, no se confirma a ciegas.
    expected_price: Annotated[int, Field(ge=1, le=1_000_000)] | None = None


class AdminBookingCreate(Slot):
    service_id: DbId
    customer_name: PersonName
    customer_phone: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, max_length=30, pattern=r"^[+\d][\d\s()-]{5,}$")
        ]
        | None
    ) = None


class BookingOut(BaseModel):
    id: int
    service_id: int
    service: str
    court: str
    starts_at: datetime
    status: Literal["confirmed", "cancelled"]
    price: int
    cancelled_by: Literal["client", "venue"] | None = None
    cancel_reason: str | None = None


class AdminBookingOut(BookingOut):
    court_id: int
    created_at: datetime
    customer: str
    contact: str | None
    walk_in: bool


class CancelData(BaseModel):
    reason: Reason


class CourtData(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80), Printable]
    active: bool = True


class CourtCreate(CourtData):
    copy_schedule_from: DbId | None = None


class CourtOut(BaseModel):
    id: int
    name: str
    active: bool
    upcoming: int


class ScheduleData(BaseModel):
    weekday: Weekday
    hours: Annotated[list[Hour], Field(max_length=15)]

    @field_validator("hours")
    @classmethod
    def validate_hours(cls, hours: list[int]) -> list[int]:
        return sorted(set(hours))


class ScheduleOut(ScheduleData):
    # Reservas futuras que quedaron fuera del horario nuevo. Se respetan.
    kept_bookings: int = 0


class WeekData(BaseModel):
    days: Annotated[list[ScheduleData], Field(min_length=1, max_length=7)]

    @field_validator("days")
    @classmethod
    def one_entry_per_weekday(cls, days: list[ScheduleData]) -> list[ScheduleData]:
        if len({entry.weekday for entry in days}) != len(days):
            raise ValueError("Cada día de la semana puede venir una sola vez.")
        return days


class WeekOut(BaseModel):
    days: list[ScheduleData]
    kept_bookings: int


class BlockData(Slot):
    reason: Reason


class BlockRange(BaseModel):
    start_day: date
    end_day: date
    from_hour: Hour
    to_hour: Annotated[int, Field(ge=9, le=23)]
    reason: Reason

    @model_validator(mode="after")
    def ordered(self) -> "BlockRange":
        if self.end_day < self.start_day:
            raise ValueError("La fecha de término no puede ser anterior a la de inicio.")
        if self.to_hour <= self.from_hour:
            raise ValueError("La hora de término debe ser posterior a la de inicio.")
        return self


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: Role
    active: bool
    created_at: datetime | None
    bookings: int
    upcoming: int


class UserPatch(BaseModel):
    active: bool | None = None
    role: Role | None = None
