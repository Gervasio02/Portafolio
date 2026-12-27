import { useDeferredValue, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiPage, type AdminBooking } from "../api";
import { courtLabel, bookingWhen, plural, price } from "../format";
import { Contact, ErrorNote } from "../ui";
import { CancelDialog, CourtSelect, useCourts } from "./shared";

const PAGE = 25;

export function BookingsTab() {
  const courts = useCourts();
  const [filters, setFilters] = useState({
    q: "",
    day: "",
    court: null as number | null,
    status: "",
    upcoming: true,
  });
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState<AdminBooking | null>(null);
  const change = (next: Partial<typeof filters>) => {
    setFilters({ ...filters, ...next });
    setPage(0);
  };
  const params = new URLSearchParams({
    limit: String(PAGE),
    offset: String(page * PAGE),
  });
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.day) params.set("day", filters.day);
  if (filters.court) params.set("court_id", String(filters.court));
  if (filters.status) params.set("status", filters.status);
  if (filters.upcoming && !filters.day) params.set("upcoming", "true");
  const path = useDeferredValue(`/admin/bookings?${params}`);
  const bookings = useQuery({
    queryKey: ["admin", "bookings", path],
    queryFn: () => apiPage<AdminBooking>(path),
    placeholderData: keepPreviousData,
  });
  const total = bookings.data?.total ?? 0;
  return (
    <section aria-label="Reservas">
      <div className="filter-form" role="search">
        <label className="wide">
          Buscar
          <input
            type="search"
            maxLength={100}
            placeholder="Nombre, correo, teléfono o RY-123"
            value={filters.q}
            onChange={(event) => change({ q: event.target.value })}
          />
        </label>
        <label>
          Fecha
          <input
            type="date"
            min="2020-01-01"
            max="2099-12-31"
            value={filters.day}
            onChange={(event) =>
              event.target.validity.valid && change({ day: event.target.value })
            }
          />
        </label>
        <CourtSelect
          all
          courts={courts.data ?? []}
          value={filters.court}
          onChange={(court) => change({ court })}
        />
        <label>
          Estado
          <select
            value={filters.status}
            onChange={(event) => change({ status: event.target.value })}
          >
            <option value="">Todos</option>
            <option value="confirmed">Confirmadas</option>
            <option value="cancelled">Canceladas</option>
          </select>
        </label>
        {!filters.day && (
          <label className="check">
            <input
              type="checkbox"
              checked={filters.upcoming}
              onChange={(event) => change({ upcoming: event.target.checked })}
            />
            Solo por jugar
          </label>
        )}
      </div>
      <ErrorNote
        error={bookings.error ?? courts.error}
        retry={() => void bookings.refetch()}
      />
      {bookings.isPending ? (
        <p role="status">Cargando reservas…</p>
      ) : bookings.data?.items.length ? (
        <>
          <p role="status">{plural(total, "reserva", "reservas")}</p>
          <table className="table">
            <thead>
              <tr>
                <th>Turno</th>
                <th>Cliente</th>
                <th>Cancha</th>
                <th>Total</th>
                <th>Estado</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {bookings.data.items.map((item) => (
                <tr key={item.id}>
                  <td data-label="Turno">
                    {bookingWhen(item.starts_at)}
                    <small>RY-{item.id}</small>
                  </td>
                  <td data-label="Cliente">
                    {item.customer}
                    <small>
                      <Contact text={item.contact ?? "Sin teléfono"} />
                    </small>
                  </td>
                  <td data-label="Cancha">{courtLabel(item.court)}</td>
                  <td data-label="Total">{price(item.price)}</td>
                  <td data-label="Estado">
                    <span className={`status ${item.status}`}>
                      {item.status === "confirmed" ? "Confirmada" : "Cancelada"}
                    </span>
                    {item.cancel_reason && <small>{item.cancel_reason}</small>}
                  </td>
                  <td>
                    {item.status === "confirmed" &&
                      Date.parse(item.starts_at) > Date.now() && (
                        <button
                          type="button"
                          className="link danger"
                          aria-label={`Cancelar RY-${item.id} de ${item.customer}`}
                          onClick={() => setTarget(item)}
                        >
                          Cancelar
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {total > PAGE && (
            <div className="toolbar">
              <button
                type="button"
                className="button quiet"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                Anteriores
              </button>
              <span>
                Página {page + 1} de {Math.ceil(total / PAGE)}
              </span>
              <button
                type="button"
                className="button quiet"
                disabled={(page + 1) * PAGE >= total}
                onClick={() => setPage(page + 1)}
              >
                Siguientes
              </button>
            </div>
          )}
        </>
      ) : (
        !bookings.error && (
          <div className="empty">
            <p>Ninguna reserva coincide con estos filtros.</p>
            <button
              type="button"
              className="button quiet"
              onClick={() =>
                change({
                  q: "",
                  day: "",
                  court: null,
                  status: "",
                  upcoming: false,
                })
              }
            >
              Ver todas las reservas
            </button>
          </div>
        )
      )}
      {target && (
        <CancelDialog booking={target} onClose={() => setTarget(null)} />
      )}
    </section>
  );
}
