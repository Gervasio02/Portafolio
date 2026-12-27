import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Booking } from "./api";
import { CourtDrawing } from "./CourtDrawing";
import {
  courtLabel,
  bookingWhen,
  calendarEvent,
  dateLabel,
  daysBetween,
  dayTitle,
  hourLabel,
  isoDay,
  isoHour,
  plural,
  price,
  saveFile,
  slotRange,
  today,
} from "./format";
import { useGuia } from "./guia";
import { useSession, useSport } from "./session";
import { Dialog, ErrorNote, usePageTitle } from "./ui";

const isAhead = (booking: Booking) =>
  booking.status === "confirmed" && Date.parse(booking.starts_at) > Date.now();

/** Cuánto falta, dicho como lo diría una persona. */
export function timeLeft(iso: string, now = Date.now()) {
  const minutes = Math.max(1, Math.round((Date.parse(iso) - now) / 60_000));
  if (minutes < 60)
    return `Falta${minutes === 1 ? "" : "n"} ${plural(minutes, "minuto", "minutos")}`;
  const days = daysBetween(isoDay(new Date(now).toISOString()), isoDay(iso));
  if (days === 1) return "Es mañana";
  if (days > 1) return `Faltan ${days} días`;
  const hours = Math.floor(minutes / 60);
  return `Falta${hours === 1 ? "" : "n"} ${plural(hours, "hora", "horas")}`;
}

function Actions({
  booking,
  onCancel,
}: {
  booking: Booking;
  onCancel: () => void;
}) {
  const { marca } = useGuia();
  return (
    <div className="row-actions">
      <Link
        className="link"
        to={`/reservas/${booking.id}/comprobante`}
        {...marca("comprobante", isAhead(booking))}
      >
        Ver comprobante
      </Link>
      {isAhead(booking) ? (
        <>
          <button
            type="button"
            className="link"
            onClick={() =>
              saveFile(
                `reserva-RY-${booking.id}.ics`,
                "text/calendar",
                calendarEvent(booking),
              )
            }
          >
            Al calendario
          </button>
          <button
            type="button"
            className="link danger"
            onClick={onCancel}
            {...marca("cancelado")}
          >
            Cancelar turno
          </button>
        </>
      ) : (
        <Link className="link" to={`/cancha/${booking.service_id}`}>
          Reservar de nuevo
        </Link>
      )}
    </div>
  );
}

type RowProps = { booking: Booking; onCancel: () => void };

function NextBooking({ booking, onCancel }: RowProps) {
  const sport = useSport(booking.service_id);
  const day = isoDay(booking.starts_at);
  const hour = isoHour(booking.starts_at);
  return (
    <article className="proxima">
      {sport && <CourtDrawing sport={sport} />}
      <div>
        <p className="falta">{timeLeft(booking.starts_at)}</p>
        <h3>
          {booking.service}, {slotRange(hour)}
        </h3>
        <p>
          {dayTitle(day)}. {courtLabel(booking.court)}. Pagas{" "}
          {price(booking.price)} en recepción.
        </p>
        <p className="plazo">
          Puedes cancelar sin costo hasta las {hourLabel(hour)}{" "}
          {daysBetween(today(), day) === 0
            ? "de hoy"
            : `del ${dateLabel(day, { weekday: "long", day: "numeric" })}`}
          , cuando empieza el turno.
        </p>
        <Actions booking={booking} onCancel={onCancel} />
      </div>
    </article>
  );
}

function BookingRow({ booking, onCancel }: RowProps) {
  return (
    <li className="reservation">
      <p className="reservation-date">
        {dayTitle(isoDay(booking.starts_at))}
        <strong>{slotRange(isoHour(booking.starts_at))}</strong>
      </p>
      <div>
        <h3>{booking.service}</h3>
        <p className="muted">
          {courtLabel(booking.court)}, {price(booking.price)}
        </p>
        {booking.status === "cancelled" && (
          <p className="cancelled-note">
            {booking.cancelled_by === "venue"
              ? `Cancelada por el recinto${booking.cancel_reason ? `: ${booking.cancel_reason}` : ""}`
              : "Cancelada"}
          </p>
        )}
      </div>
      <Actions booking={booking} onCancel={onCancel} />
    </li>
  );
}

export function ReservationsPage() {
  usePageTitle("Mis reservas");
  const cache = useQueryClient();
  const session = useSession();
  const account = session.data?.account;
  const { avisar } = useGuia();
  const [target, setTarget] = useState<Booking | null>(null);
  const bookings = useQuery({
    queryKey: ["bookings"],
    queryFn: () => api<Booking[]>("/bookings"),
    enabled: Boolean(account),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api<Booking>(`/bookings/${id}`, "DELETE"),
    onSuccess: () => {
      setTarget(null);
      avisar("cancelado");
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ["bookings"] });
      void cache.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  // El próximo turno va primero; el historial, del más reciente al más antiguo.
  const ahead = bookings.data?.filter(isAhead).reverse() ?? [];
  const rest = bookings.data?.filter((item) => !isAhead(item)) ?? [];
  const ready = Boolean(bookings.data);
  useEffect(() => {
    if (ready) avisar("mis-reservas");
  }, [ready, avisar]);
  const ask = (booking: Booking) => () => {
    cancel.reset();
    setTarget(booking);
  };
  const row = (booking: Booking) => (
    <BookingRow key={booking.id} booking={booking} onCancel={ask(booking)} />
  );

  return (
    <main id="contenido" className="container page">
      <h1>Mis reservas</h1>
      {session.isPending || (account && bookings.isPending) ? (
        <p role="status">Cargando tus reservas…</p>
      ) : session.error || bookings.error ? (
        <ErrorNote
          error={session.error ?? bookings.error}
          retry={() => void (session.error ? session : bookings).refetch()}
        />
      ) : !account ? (
        <div className="empty">
          <p>Ingresa para ver tus turnos, cancelarlos o repetirlos.</p>
          <Link className="button" to="/ingresar?next=/reservas">
            Ingresar
          </Link>
        </div>
      ) : (
        <>
          <section aria-labelledby="ahead">
            <h2 id="ahead">Lo próximo que juegas</h2>
            {ahead.length ? (
              <>
                <NextBooking booking={ahead[0]} onCancel={ask(ahead[0])} />
                {ahead.length > 1 && (
                  <ul className="reservations">{ahead.slice(1).map(row)}</ul>
                )}
              </>
            ) : (
              <div className="empty">
                <p>No tienes turnos por jugar.</p>
                <Link to="/" className="button">
                  Buscar un turno libre
                </Link>
              </div>
            )}
          </section>
          {rest.length > 0 && (
            <section aria-labelledby="rest">
              <h2 id="rest">Anteriores y canceladas</h2>
              <ul className="reservations">{rest.map(row)}</ul>
            </section>
          )}
        </>
      )}
      {target && (
        <Dialog title="¿Cancelar este turno?" onClose={() => setTarget(null)}>
          <div className="stack">
            <p>
              {target.service}. {bookingWhen(target.starts_at)}.
            </p>
            <p className="muted">
              El turno queda libre para otra persona. Si cambias de idea,
              tendrás que reservarlo otra vez.
            </p>
            <ErrorNote error={cancel.error} />
            <div className="dialog-actions">
              <button
                type="button"
                className="button danger"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate(target.id)}
              >
                {cancel.isPending ? "Cancelando…" : "Cancelar turno"}
              </button>
              <button
                type="button"
                className="button quiet"
                onClick={() => setTarget(null)}
              >
                Conservarlo
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  );
}
