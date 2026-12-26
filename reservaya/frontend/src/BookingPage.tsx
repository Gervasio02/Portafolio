import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type Availability,
  type Booking,
  type Service,
  type Slot,
} from "./api";
import { AuthForm } from "./AuthForm";
import { PEAK_HOUR } from "./Board";
import { CourtDrawing } from "./CourtDrawing";
import {
  courtLabel,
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
import { useGuia } from "./guia";
import { useSession } from "./session";
import { Slip } from "./Slip";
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
          className={`slot ${slot.available ? "libre" : slot.status} ${slot.hour === PEAK_HOUR ? "sube" : ""}`}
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
  const { avisar, marca } = useGuia();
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
    onSuccess: () => avisar("reservado"),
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

  const chosen = Boolean(selected?.available);
  useEffect(() => {
    if (chosen) avisar("turno");
  }, [chosen, avisar]);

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

  const isFree = selected?.available;
  return (
    <main id="contenido" className={`container page surface-${service.sport}`}>
      <Link to={`/?dia=${day}`} className="back">
        Volver a todas las canchas
      </Link>
      <div className="court-head">
        <h1>{service.name}</h1>
        <p>
          {courtLabel(service.court)}. {service.description}
        </p>
      </div>
      <section aria-label="Elige día y hora" className="franja">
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
        {current && !free[day] && nextFree && !confirmed && (
          <p>
            <button
              type="button"
              className="button quiet"
              onClick={() => choose(nextFree.day, null)}
            >
              Ver turnos{" "}
              {nextFree.day === shiftDate(min, 1)
                ? "de mañana"
                : `del ${dayTitle(nextFree.day).toLowerCase()}`}
            </button>
          </p>
        )}
        <p className="hint">
          Hora de Santiago.{" "}
          {service.peak_percent > 0 &&
            `Desde las 18:00 el turno lleva ${service.peak_percent} % de recargo, ya incluido en el precio. `}
          Puedes cancelar sin costo hasta que empiece el turno.
        </p>
      </section>
      <div className="booking-layout">
        <div className="terreno">
          <CourtDrawing
            sport={service.sport}
            lit={Boolean(confirmed || hour === null || isFree)}
            players={Boolean(confirmed)}
          />
          <span className="letrero">
            {confirmed
              ? "Es tuya"
              : hour === null
                ? "Elige una hora"
                : hourLabel(hour)}
          </span>
        </div>
        <aside
          ref={summary}
          className={confirmed ? "" : "papel ticket"}
          aria-live="polite"
        >
          {confirmed ? (
            <div className="stack">
              <Slip
                title="Turno reservado"
                reference={`RY-${confirmed.id}`}
                booking={confirmed}
              />
              <Link
                className="button"
                to={`/reservas/${confirmed.id}/comprobante`}
                {...marca("comprobante")}
              >
                Ver comprobante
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
              <Link className="link" to="/reservas">
                Ver mis reservas
              </Link>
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
                  <p className="cuando">
                    <strong>{slotRange(hour)}</strong>
                    <span>{dayTitle(day)}</span>
                  </p>
                  <p>{courtLabel(service.court)}</p>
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
                {...marca("reservado")}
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
