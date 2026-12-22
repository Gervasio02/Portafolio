import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  api,
  type AdminBooking,
  type Agenda,
  type AgendaCell,
  type Occupancy,
  type Service,
} from "../api";
import {
  dayTitle,
  hourLabel,
  price,
  shiftDate,
  slotRange,
  today,
} from "../format";
import { Dialog, ErrorNote, formData } from "../ui";
import { CancelBooking, useRefresh } from "./shared";

type Target = { court: Agenda["courts"][number]; cell: AgendaCell };

const cellText = (cell: AgendaCell) =>
  cell.state === "booked"
    ? cell.booking!.customer
    : cell.state === "blocked"
      ? cell.block!.reason
      : cell.past
        ? "Sin uso"
        : "Libre";

function OpenSlot({
  target,
  day,
  onDone,
}: {
  target: Target;
  day: string;
  onDone: () => void;
}) {
  const refresh = useRefresh();
  const [mode, setMode] = useState<"book" | "block">("book");
  const services = useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => api<Service[]>("/admin/services"),
  });
  const options =
    services.data?.filter(
      (item) => item.court_id === target.court.id && item.active,
    ) ?? [];
  const save = useMutation({
    mutationFn: ({ path, data }: { path: string; data: object }) =>
      api(path, "POST", { day, hour: target.cell.hour, ...data }),
    onSuccess: onDone,
    onSettled: refresh,
  });
  return (
    <>
      <div className="filters" role="group" aria-label="Qué quieres hacer">
        <button
          type="button"
          aria-pressed={mode === "book"}
          onClick={() => {
            setMode("book");
            save.reset();
          }}
        >
          Anotar reserva
        </button>
        <button
          type="button"
          aria-pressed={mode === "block"}
          onClick={() => {
            setMode("block");
            save.reset();
          }}
        >
          Cerrar turno
        </button>
      </div>
      {mode === "book" ? (
        services.isSuccess && !options.length ? (
          <p>
            Esta cancha no tiene un servicio con precio visible.{" "}
            <Link to="/admin/canchas">Créalo en Canchas y precios</Link> para
            poder reservarla.
          </p>
        ) : (
          <form
            key="book"
            className="stack"
            onSubmit={(event) => {
              const form = formData(event);
              save.mutate({
                path: "/admin/bookings",
                data: {
                  service_id: Number(form.get("service")),
                  customer_name: form.get("name"),
                  customer_phone: form.get("phone") || null,
                },
              });
            }}
          >
            <label>
              Servicio
              <select name="service">
                {options.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nombre de quien reserva
              <input name="name" required minLength={2} maxLength={80} />
            </label>
            <label>
              Teléfono (opcional)
              <input
                name="phone"
                type="tel"
                maxLength={30}
                pattern="[+0-9][0-9 \(\)\-]{5,}"
                title="Solo números, espacios y el signo +"
              />
            </label>
            <ErrorNote error={save.error ?? services.error} />
            <button
              className="button"
              disabled={save.isPending || !options.length}
            >
              {save.isPending ? "Anotando…" : "Anotar reserva"}
            </button>
          </form>
        )
      ) : (
        <form
          key="block"
          className="stack"
          onSubmit={(event) =>
            save.mutate({
              path: `/admin/courts/${target.court.id}/blocks`,
              data: { reason: formData(event).get("reason") },
            })
          }
        >
          <label>
            Motivo
            <input
              name="reason"
              required
              minLength={2}
              maxLength={160}
              placeholder="Ej.: mantención de la red"
            />
          </label>
          <p className="hint">
            Solo tú ves el motivo. Para cerrar una tarde o varios días usa{" "}
            <Link to="/admin/horarios">Horarios y cierres</Link>.
          </p>
          <ErrorNote error={save.error} />
          <button className="button" disabled={save.isPending}>
            {save.isPending ? "Cerrando…" : "Cerrar turno"}
          </button>
        </form>
      )}
    </>
  );
}

function BlockedSlot({ id, onDone }: { id: number; onDone: () => void }) {
  const refresh = useRefresh();
  const open = useMutation({
    mutationFn: () => api<void>(`/admin/blocks/${id}`, "DELETE"),
    onSuccess: onDone,
    onSettled: refresh,
  });
  return (
    <div className="stack">
      <ErrorNote error={open.error} />
      <button
        type="button"
        className="button"
        disabled={open.isPending}
        onClick={() => open.mutate()}
      >
        {open.isPending ? "Abriendo…" : "Volver a abrir el turno"}
      </button>
    </div>
  );
}

function BookedSlot({
  booking,
  past,
  onDone,
}: {
  booking: AdminBooking;
  past: boolean;
  onDone: () => void;
}) {
  return (
    <>
      <dl className="facts">
        <dt>Cliente</dt>
        <dd>{booking.customer}</dd>
        <dt>Contacto</dt>
        <dd>{booking.contact ?? "Sin teléfono"}</dd>
        <dt>Servicio</dt>
        <dd>{booking.service}</dd>
        <dt>Total</dt>
        <dd>{price(booking.price)}</dd>
        <dt>Origen</dt>
        <dd>{booking.walk_in ? "Anotada por el recinto" : "Reserva web"}</dd>
      </dl>
      {!past && <CancelBooking booking={booking} onDone={onDone} />}
    </>
  );
}

export function AgendaTab() {
  const [day, setDay] = useState(today);
  const [target, setTarget] = useState<Target | null>(null);
  const close = () => setTarget(null);
  const agenda = useQuery({
    queryKey: ["admin", "agenda", day],
    queryFn: () => api<Agenda>(`/admin/agenda?day=${day}`),
    refetchInterval: 30000,
  });
  const occupancy = useQuery({
    queryKey: ["admin", "occupancy", day],
    queryFn: () => api<Occupancy>(`/admin/occupancy?day=${day}`),
    refetchInterval: 30000,
  });
  const totals = occupancy.data;
  const amount = agenda.data?.courts
    .flatMap((court) => court.cells)
    .reduce((sum, cell) => sum + (cell.booking?.price ?? 0), 0);
  return (
    <section aria-label="Agenda del día">
      <div className="toolbar day-nav">
        <button
          type="button"
          className="button quiet"
          onClick={() => setDay(shiftDate(day, -1))}
        >
          Día anterior
        </button>
        <label>
          <span className="sr-only">Fecha de la agenda</span>
          <input
            type="date"
            required
            min="2020-01-01"
            max="2099-12-31"
            value={day}
            onChange={(event) =>
              event.target.validity.valid && setDay(event.target.value)
            }
          />
        </label>
        <button
          type="button"
          className="button quiet"
          onClick={() => setDay(shiftDate(day, 1))}
        >
          Día siguiente
        </button>
        {day !== today() && (
          <button
            type="button"
            className="link"
            onClick={() => setDay(today())}
          >
            Volver a hoy
          </button>
        )}
      </div>
      <h2>{dayTitle(day)}</h2>
      {totals && amount !== undefined && (
        <p>
          {totals.percentage === null ? (
            "No hay turnos abiertos este día."
          ) : (
            <>
              <strong>{totals.occupied}</strong> de {totals.bookable} turnos
              reservados ({totals.percentage.toLocaleString("es-CL")} %),{" "}
              <strong>{price(amount)}</strong> en reservas
              {totals.blocked > 0 && <>. {totals.blocked} cerrados</>}.
            </>
          )}
        </p>
      )}
      <ErrorNote
        error={agenda.error ?? occupancy.error}
        retry={() => {
          void agenda.refetch();
          void occupancy.refetch();
        }}
      />
      {agenda.isPending && <p role="status">Cargando la agenda…</p>}
      <div className="agenda">
        {agenda.data?.courts.map((court) => (
          <article key={court.id}>
            <h3>
              {court.name}
              {!court.active && " (cerrada)"}
            </h3>
            {court.cells.length ? (
              <ul>
                {court.cells.map((cell) => (
                  <li key={cell.hour}>
                    <button
                      type="button"
                      className={`agenda-cell ${cell.state} ${cell.past ? "past" : ""}`}
                      disabled={cell.past && cell.state !== "booked"}
                      onClick={() => setTarget({ court, cell })}
                    >
                      <strong>{hourLabel(cell.hour)}</strong>
                      <span>
                        {cell.state === "blocked" && (
                          <span className="sr-only">Cerrado: </span>
                        )}
                        {cellText(cell)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                No abre este día.{" "}
                <Link to="/admin/horarios">Definir horario</Link>
              </p>
            )}
          </article>
        ))}
      </div>
      {target && (
        <Dialog
          title={`${dayTitle(day)}, de ${slotRange(target.cell.hour)}`}
          onClose={close}
        >
          <p className="muted">
            {target.court.name}
            {target.cell.block && `. Cerrado: ${target.cell.block.reason}`}
          </p>
          {target.cell.booking ? (
            <BookedSlot
              booking={target.cell.booking}
              past={target.cell.past}
              onDone={close}
            />
          ) : target.cell.block ? (
            <BlockedSlot id={target.cell.block.id} onDone={close} />
          ) : (
            <OpenSlot target={target} day={day} onDone={close} />
          )}
        </Dialog>
      )}
    </section>
  );
}
