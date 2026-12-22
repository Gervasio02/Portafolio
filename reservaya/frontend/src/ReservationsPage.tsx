import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Booking } from "./api";
import {
  bookingWhen,
  calendarEvent,
  isoDay,
  isoHour,
  dateLabel,
  price,
  saveFile,
  slotRange,
} from "./format";
import { useSession } from "./session";
import { Dialog, ErrorNote, usePageTitle } from "./ui";

const isAhead = (booking: Booking) =>
  booking.status === "confirmed" && Date.parse(booking.starts_at) > Date.now();

function BookingRow({
  booking,
  onCancel,
}: {
  booking: Booking;
  onCancel: () => void;
}) {
  const day = isoDay(booking.starts_at);
  const ahead = isAhead(booking);
  return (
    <li className={`reservation ${ahead ? "" : "past"}`}>
      <p className="reservation-date" aria-hidden="true">
        <strong>{Number(day.slice(-2))}</strong>
        <span>{dateLabel(day, { month: "short" })}</span>
      </p>
      <div className="reservation-info">
        <h3>{booking.service}</h3>
        <p>
          <span className="sr-only">{bookingWhen(booking.starts_at)}</span>
          <span aria-hidden="true">
            {dateLabel(day, { weekday: "long" })}, de{" "}
            {slotRange(isoHour(booking.starts_at))}
          </span>
        </p>
        <p className="muted">
          {booking.court}, {price(booking.price)}
        </p>
        {booking.status === "cancelled" && (
          <p className="cancelled-note">
            {booking.cancelled_by === "venue"
              ? `Cancelada por el recinto${booking.cancel_reason ? `: ${booking.cancel_reason}` : ""}`
              : "Cancelada"}
          </p>
        )}
      </div>
      <div className="row-actions">
        <Link className="link" to={`/reservas/${booking.id}/comprobante`}>
          Comprobante
        </Link>
        {ahead ? (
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
            <button type="button" className="link danger" onClick={onCancel}>
              Cancelar turno
            </button>
          </>
        ) : (
          <Link className="link" to={`/cancha/${booking.service_id}`}>
            Reservar de nuevo
          </Link>
        )}
      </div>
    </li>
  );
}

export function ReservationsPage() {
  usePageTitle("Mis reservas");
  const cache = useQueryClient();
  const session = useSession();
  const account = session.data?.account;
  const [target, setTarget] = useState<Booking | null>(null);
  const bookings = useQuery({
    queryKey: ["bookings"],
    queryFn: () => api<Booking[]>("/bookings"),
    enabled: Boolean(account),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api<Booking>(`/bookings/${id}`, "DELETE"),
    onSuccess: () => setTarget(null),
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ["bookings"] });
      void cache.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  // El próximo turno va primero; el historial, del más reciente al más antiguo.
  const ahead = bookings.data?.filter(isAhead).reverse() ?? [];
  const rest = bookings.data?.filter((item) => !isAhead(item)) ?? [];
  const row = (booking: Booking) => (
    <BookingRow
      key={booking.id}
      booking={booking}
      onCancel={() => {
        cancel.reset();
        setTarget(booking);
      }}
    />
  );

  return (
    <main id="contenido" className="container page narrow">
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
            <h2 id="ahead">Próximas</h2>
            {ahead.length ? (
              <ul className="reservations">{ahead.map(row)}</ul>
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
