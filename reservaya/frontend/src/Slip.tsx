import type { ReactNode } from "react";
import type { Booking, Sport } from "./api";
import { CourtDrawing } from "./CourtDrawing";
import {
  courtLabel,
  dateLabel,
  isoDay,
  isoHour,
  price,
  slotRange,
} from "./format";

/** El papel que se muestra en recepción. */
export function Slip({
  booking,
  reference,
  sport,
  heading: Heading = "h2",
  title,
  children,
}: {
  booking: Booking;
  reference: string;
  sport?: Sport;
  heading?: "h1" | "h2";
  title: string;
  children?: ReactNode;
}) {
  const day = isoDay(booking.starts_at);
  const cancelled = booking.status === "cancelled";
  return (
    <article className="papel comprobante">
      <header>
        <Heading>{title}</Heading>
        <p className="codigo">{reference}</p>
      </header>
      {sport && <CourtDrawing sport={sport} lit={!cancelled} />}
      <p className="cuando">
        <strong>{slotRange(isoHour(booking.starts_at))}</strong>
        <span>
          {dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}
        </span>
      </p>
      <dl className="facts">
        <dt>Cancha</dt>
        <dd>
          {booking.service}
          <small>{courtLabel(booking.court)}</small>
        </dd>
        <dt>Estado</dt>
        <dd>
          <span className={`timbre ${cancelled ? "anulado" : ""}`}>
            {cancelled ? "Cancelada" : "Confirmada"}
          </span>
        </dd>
        <dt>{cancelled ? "Valor" : "Por pagar"}</dt>
        <dd>{price(booking.price)}</dd>
      </dl>
      {children}
    </article>
  );
}
