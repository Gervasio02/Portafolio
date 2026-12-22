import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, type Booking } from "./api";
import { bookingWhen, price } from "./format";
import { ErrorNote, usePageTitle } from "./ui";

export function ReceiptPage() {
  const { id } = useParams();
  usePageTitle(`Comprobante RY-${id}`);
  const receipt = useQuery({
    queryKey: ["bookings", "receipt", id],
    queryFn: () =>
      api<{ reference: string; booking: Booking }>(`/bookings/${id}/receipt`),
  });
  const booking = receipt.data?.booking;
  return (
    <main id="contenido" className="container page narrow">
      <Link to="/reservas" className="back">
        <ArrowLeft size={18} aria-hidden="true" /> Mis reservas
      </Link>
      {receipt.isPending && <p role="status">Preparando el comprobante…</p>}
      <ErrorNote error={receipt.error} />
      {booking && (
        <>
          <article className="receipt">
            <header>
              <h1>Comprobante de reserva</h1>
              <p>{receipt.data?.reference}</p>
            </header>
            <dl>
              <dt>Turno</dt>
              <dd>{bookingWhen(booking.starts_at)}</dd>
              <dt>Cancha</dt>
              <dd>
                {booking.service}, {booking.court}
              </dd>
              <dt>Estado</dt>
              <dd>
                {booking.status === "confirmed" ? "Confirmada" : "Cancelada"}
              </dd>
              <dt>Total</dt>
              <dd>{price(booking.price)}</dd>
            </dl>
            <p className="hint">
              Reserva de demostración, sin pago ni validez tributaria.
            </p>
          </article>
          <button
            type="button"
            className="button no-print"
            onClick={() => window.print()}
          >
            Imprimir o guardar como PDF
          </button>
        </>
      )}
    </main>
  );
}
