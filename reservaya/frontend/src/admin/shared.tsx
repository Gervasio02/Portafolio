import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type AdminBooking, type Booking, type Court } from "../api";
import { courtLabel, bookingWhen } from "../format";
import { Dialog, ErrorNote } from "../ui";

export const useCourts = () =>
  useQuery({
    queryKey: ["admin", "courts"],
    queryFn: () => api<Court[]>("/admin/courts"),
  });

/** Un cambio del recinto puede mover agenda, ocupación, resumen y turnos públicos. */
export function useRefresh() {
  const cache = useQueryClient();
  return () => {
    void cache.invalidateQueries({ queryKey: ["admin"] });
    void cache.invalidateQueries({ queryKey: ["services"] });
    void cache.invalidateQueries({ queryKey: ["availability"] });
  };
}

export function CourtSelect({
  value,
  onChange,
  courts,
  all = false,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  courts: Court[];
  all?: boolean;
}) {
  return (
    <label>
      Cancha
      <select
        value={value ?? ""}
        onChange={(event) =>
          onChange(event.target.value ? Number(event.target.value) : null)
        }
      >
        {all && <option value="">Todas</option>}
        {courts.map((court) => (
          <option key={court.id} value={court.id}>
            {courtLabel(court.name)}
            {court.active ? "" : " (cerrada)"}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CancelBooking({
  booking,
  onDone,
}: {
  booking: AdminBooking;
  onDone: () => void;
}) {
  const refresh = useRefresh();
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () =>
      api<Booking>(`/admin/bookings/${booking.id}/cancel`, "POST", { reason }),
    onSuccess: onDone,
    onSettled: refresh,
  });
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        cancel.mutate();
      }}
    >
      <label>
        Motivo de la cancelación
        <input
          required
          minLength={2}
          maxLength={160}
          value={reason}
          placeholder="Ej.: corte de luz en el sector"
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <p className="hint">
        {booking.walk_in
          ? "Esta persona no tiene cuenta: avísale por teléfono."
          : `${booking.customer} verá el motivo en Mis reservas.`}
      </p>
      <ErrorNote error={cancel.error} />
      <button className="button danger" disabled={cancel.isPending}>
        {cancel.isPending ? "Cancelando…" : "Cancelar reserva"}
      </button>
    </form>
  );
}

export function CancelDialog({
  booking,
  onClose,
}: {
  booking: AdminBooking;
  onClose: () => void;
}) {
  return (
    <Dialog title={`Cancelar RY-${booking.id}`} onClose={onClose}>
      <p>
        {booking.customer}, {booking.service}. {bookingWhen(booking.starts_at)}.
      </p>
      <CancelBooking booking={booking} onDone={onClose} />
    </Dialog>
  );
}
