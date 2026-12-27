import type { Booking, Sport } from "./api";

export const SPORTS: Record<Sport, string> = {
  futbol: "Fútbol",
  padel: "Pádel",
  tenis: "Tenis",
};
export const WEEKDAYS = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
export const HOURS = Array.from({ length: 15 }, (_, i) => i + 8);
export const MAX_DAYS = 60;

const zone = "America/Santiago";
const dayKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const today = () => dayKey.format(new Date());
export const shiftDate = (date: string, days: number) => {
  const utc = new Date(`${date}T12:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const isDay = (value: string | null): value is string =>
  value !== null &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-CL", { ...options, timeZone: zone }).format(
    new Date(`${day}T12:00:00Z`),
  );
/** «Hoy, 21 de diciembre», «Mañana, …» o «Jueves 24 de diciembre». */
export const dayTitle = (day: string) => {
  const distance = daysBetween(today(), day);
  const date = dateLabel(day, { day: "numeric", month: "long" });
  if (distance === 0) return `Hoy, ${date}`;
  if (distance === 1) return `Mañana, ${date}`;
  return `${capital(dateLabel(day, { weekday: "long" }))} ${date}`;
};
export const isoDay = (iso: string) => dayKey.format(new Date(iso));
export const isoHour = (iso: string) =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date(iso)),
  );
export const hourLabel = (hour: number) =>
  `${String(hour).padStart(2, "0")}:00`;
export const slotRange = (hour: number) =>
  `${hourLabel(hour)} a ${hourLabel(hour + 1)}`;
export const bookingWhen = (iso: string) =>
  `${dayTitle(isoDay(iso))}, de ${slotRange(isoHour(iso))}`;
export const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("es-CL", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
export const price = (amount: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(amount);
/** «Fútbol 5 | Cancha Norte» se guarda junto, pero se lee como dos datos. */
export const courtLabel = (name: string) => name.replaceAll(" | ", ", ");
export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function saveFile(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Evento para Google Calendar, Apple u Outlook. Las horas van en UTC. */
export function calendarEvent(booking: Booking) {
  const stamp = (date: Date) =>
    `${date.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const text = (value: string) =>
    value.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  const start = new Date(booking.starts_at);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ReservaYa//Reservas//ES",
    "BEGIN:VEVENT",
    `UID:reserva-${booking.id}@reservaya`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + 3_600_000))}`,
    `SUMMARY:${text(`${booking.service} (reserva RY-${booking.id})`)}`,
    `LOCATION:${text(booking.court)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
