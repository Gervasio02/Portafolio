import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type Availability,
  type Booking,
  type Service,
  type Slot,
} from "./api";
import { AuthForm } from "./AuthForm";
import { CourtDrawing } from "./CourtDrawing";
import {
  bookingWhen,
  calendarEvent,
  dayTitle,
  hourLabel,
  isDay,
  MAX_DAYS,
  price,
  saveFile,
  shiftDate,
  slotRange,
  today,
} from "./format";
import { useSession } from "./session";
import { DayStrip, ErrorNote, usePageTitle, weekStart } from "./ui";

const SLOT_LABEL = {
  available: "Libre",
  booked: "Reservado",
  blocked: "Cerrado",
  elapsed: "Ya pasó",
};

export function SlotPicker({
  slots,
  rates = {},
  selected,
  onSelect,
  locked = false,
}: {
  slots: Slot[];
  rates?: Record<number, number>;
  selected: number | null;
  onSelect: (hour: number) => void;
  locked?: boolean;
}) {
  return (
    <div className="slots" role="group" aria-label="Hora de inicio">
      {slots.map((slot) => (
        <button
          key={slot.hour}
          type="button"
          className={`slot ${slot.available ? "free" : slot.status}`}
          aria-pressed={slot.available && selected === slot.hour}
          disabled={locked || !slot.available}
          onClick={() => onSelect(slot.hour)}
        >
          <strong>{hourLabel(slot.hour)}</strong>{" "}
          <span>
            {slot.available && rates[slot.hour]
              ? price(rates[slot.hour])
              : SLOT_LABEL[slot.status]}
          </span>
        </button>
      ))}
    </div>
  );
}

export function BookingPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const min = today();
  const askedDay = params.get("dia");
  const day =
    isDay(askedDay) && askedDay >= min && askedDay <= shiftDate(min, MAX_DAYS)
      ? askedDay
      : min;
  const askedHour = Number(params.get("hora"));
  const hour = askedHour >= 8 && askedHour <= 22 ? askedHour : null;
  const [authVisible, showAuth] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const cache = useQueryClient();
  const session = useSession();
  const account = session.data?.account;
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => api<Service[]>("/services"),
  });
  const service = services.data?.find((item) => String(item.id) === id);
  const start = weekStart(day);
  const week = useQuery({
    queryKey: ["availability", id, start],
    enabled: Boolean(service),
    refetchInterval: 30000,
    queryFn: () =>
      api<Availability[]>(`/availability?day=${start}&days=7&service_id=${id}`),
  });
  const current = week.data?.find((item) => item.day === day);
  const selected = current?.slots.find((slot) => slot.hour === hour);
  const total = hour === null ? undefined : current?.rates[hour];
  const booking = useMutation({
    mutationFn: () =>
      api<Booking>("/bookings", "POST", {
        service_id: Number(id),
        day,
        hour,
        expected_price: total,
      }),
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ["availability"] });
      void cache.invalidateQueries({ queryKey: ["bookings"] });
    },
  });
  const confirmed = booking.data;
  usePageTitle(service?.name ?? "Reservar cancha");

  useEffect(() => {
    // En teléfono el resumen queda bajo los horarios: se acerca al elegir y al confirmar.
    if (
      (hour !== null || confirmed) &&
      window.matchMedia?.("(max-width: 800px)").matches
    )
      summary.current?.scrollIntoView({ block: "center" });
  }, [hour, confirmed]);

  function choose(nextDay: string, nextHour: number | null) {
    if (booking.isPending) return;
    booking.reset();
    const next: Record<string, string> = { dia: nextDay };
    if (nextHour !== null) next.hora = String(nextHour);
    setParams(next, { replace: true });
  }

  if (!service)
    return (
      <main id="contenido" className="container page">
        {services.isPending ? (
          <p role="status">Abriendo la cancha…</p>
        ) : services.error ? (
          <ErrorNote
            error={services.error}
            retry={() => void services.refetch()}
          />
        ) : (
          <div className="empty">
            <h1>Esta cancha no está publicada</h1>
            <p>Puede que el recinto la haya cerrado o cambiado de nombre.</p>
            <Link className="button" to="/">
              Ver canchas abiertas
            </Link>
          </div>
        )}
      </main>
    );

  const free = Object.fromEntries(
    (week.data ?? []).map((item) => [
      item.day,
      item.slots.filter((slot) => slot.available).length,
    ]),
  );
  const nextFree = week.data?.find((item) => item.day > day && free[item.day]);

  return (
    <main id="contenido" className={`container page surface-${service.sport}`}>
      <Link to={`/?dia=${day}`} className="back">
        <ArrowLeft size={18} aria-hidden="true" /> Todas las canchas
      </Link>
      <div className="court-head">
        <div>
          <h1>{service.name}</h1>
          <p className="muted">
            {service.court}
          </p>
          <p>{service.description}</p>
        </div>
        <CourtDrawing sport={service.sport} />
      </div>
      <div className="booking-layout">
        <section aria-label="Elige día y hora">
          <DayStrip
            day={day}
            free={week.data ? free : undefined}
            disabled={booking.isPending}
            onChange={(value) => choose(value, null)}
          />
          {week.isPending && <p role="status">Buscando turnos…</p>}
          <ErrorNote error={week.error} retry={() => void week.refetch()} />
          {current &&
            (current.slots.length ? (
              <SlotPicker
                slots={current.slots}
                rates={current.rates}
                locked={booking.isPending}
                selected={hour}
                onSelect={(value) => choose(day, value)}
              />
            ) : (
              <p>La cancha no abre este día.</p>
            ))}
          {current && !free[day] && nextFree && (
            <p>
              <button
                type="button"
                className="button quiet"
                onClick={() => choose(nextFree.day, null)}
              >
                Ver turnos del {dayTitle(nextFree.day).toLowerCase()}
              </button>
            </p>
          )}
          <p className="hint">
            Hora de Santiago.{" "}
            {service.peak_percent > 0 &&
              `Los turnos que parten entre las 18:00 y las 21:00 llevan ${service.peak_percent} % de recargo, ya incluido en el precio. `}
            Puedes cancelar sin costo hasta que empiece el turno.
          </p>
        </section>
        <aside ref={summary} className="ticket" aria-live="polite">
          {confirmed ? (
            <div className="stack">
              <h2>Turno reservado</h2>
              <p className="ticket-when">{bookingWhen(confirmed.starts_at)}</p>
              <p>{confirmed.court}</p>
              <p className="muted">
                Reserva RY-{confirmed.id}, {price(confirmed.price)}. Pagas en el
                recinto.
              </p>
              <Link className="button" to="/reservas">
                Ver mis reservas
              </Link>
              <button
                type="button"
                className="button quiet"
                onClick={() =>
                  saveFile(
                    `reserva-RY-${confirmed.id}.ics`,
                    "text/calendar",
                    calendarEvent(confirmed),
                  )
                }
              >
                Agregar a mi calendario
              </button>
            </div>
          ) : authVisible && !account ? (
            <AuthForm done={() => showAuth(false)} />
          ) : (
            <div className="stack">
              <h2>Tu turno</h2>
              {hour === null || !selected ? (
                <p>Elige una hora libre y aquí verás el total.</p>
              ) : selected.available ? (
                <>
                  <p className="ticket-when">
                    {dayTitle(day)}, de {slotRange(hour)}
                  </p>
                  <p>{service.court}</p>
                  <p className="ticket-total">
                    <span>Total</span>
                    <strong>{price(total ?? service.price)}</strong>
                  </p>
                </>
              ) : (
                <p>
                  El turno de las {hourLabel(hour)} ya no está libre. Elige
                  otro.
                </p>
              )}
              <ErrorNote error={booking.error ?? session.error} />
              <button
                type="button"
                className="button"
                disabled={
                  !selected?.available || booking.isPending || session.isPending
                }
                onClick={() => (account ? booking.mutate() : showAuth(true))}
              >
                {booking.isPending
                  ? "Reservando…"
                  : account || session.isPending
                    ? "Reservar turno"
                    : "Ingresar y reservar"}
              </button>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
