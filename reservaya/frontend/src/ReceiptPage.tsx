import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, type Booking } from "./api";
import { useGuia } from "./guia";
import { useSport } from "./session";
import { Slip } from "./Slip";
import { ErrorNote, usePageTitle } from "./ui";

export function ReceiptPage() {
  const { id } = useParams();
  const { avisar, marca } = useGuia();
  usePageTitle(`Comprobante RY-${id}`);
  const receipt = useQuery({
    queryKey: ["bookings", "receipt", id],
    queryFn: () =>
      api<{ reference: string; booking: Booking }>(`/bookings/${id}/receipt`),
  });
  const booking = receipt.data?.booking;
  const sport = useSport(booking?.service_id);
  const ready = Boolean(booking);
  useEffect(() => {
    if (ready) avisar("comprobante");
  }, [ready, avisar]);
  return (
    <main id="contenido" className="container page">
      <Link to="/reservas" className="back" {...marca("mis-reservas")}>
        Volver a Mis reservas
      </Link>
      {receipt.isPending && <p role="status">Preparando el comprobante…</p>}
      <ErrorNote error={receipt.error} />
      {booking && (
        <div className="mostrador">
          <Slip
            heading="h1"
            title="Comprobante de reserva"
            reference={receipt.data!.reference}
            booking={booking}
            sport={sport}
          >
            <p className="hint">
              Reserva de demostración, sin pago ni validez tributaria.
            </p>
          </Slip>
          <div className="stack no-print">
            <h2>
              {booking.status === "confirmed"
                ? "Muéstralo al llegar"
                : "Este turno ya no corre"}
            </h2>
            <p>
              {booking.status === "confirmed"
                ? "En recepción buscan tu turno por el código. Sirve en el teléfono o impreso."
                : "La cancha quedó libre para otra persona. Puedes reservar otro turno cuando quieras."}
            </p>
            <button
              type="button"
              className="button"
              onClick={() => window.print()}
            >
              Imprimir o guardar como PDF
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
