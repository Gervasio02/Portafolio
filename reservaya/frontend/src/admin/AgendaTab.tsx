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
  type Sport,
} from "../api";
import {
  courtLabel,
  dayTitle,
  hourLabel,
  isoHour,
  plural,
  price,
  shiftDate,
  slotRange,
  today,
} from "../format";
import { Board, openHours, PEAK_HOUR } from "../Board";
import { CourtDrawing } from "../CourtDrawing";
import { useGuia } from "../guia";
import { Contact, Dialog, ErrorNote, formData } from "../ui";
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
  const { avisar, marca } = useGuia();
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
    onSuccess: () => {
      onDone();
      if (mode === "block") avisar("cerrado");
    },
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
          {...marca("cerrado", mode === "book")}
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
  const { avisar } = useGuia();
  const refresh = useRefresh();
  const open = useMutation({
    mutationFn: () => api<void>(`/admin/blocks/${id}`, "DELETE"),
    onSuccess: () => {
      onDone();
      avisar("reabierto");
    },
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
        <dd>
          <Contact text={booking.contact ?? "Sin teléfono"} />
        </dd>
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

type AgendaCourt = Agenda["courts"][number];

/** Lo que recepción necesita saber de cada cancha en este momento. */
function CourtNow({
  court,
  sport,
  hour,
  onOpen,
}: {
  court: AgendaCourt;
  sport: Sport;
  hour: number;
  onOpen: (cell: AgendaCell) => void;
}) {
  const now = court.cells.find((cell) => cell.hour === hour);
  const later = court.cells.filter((cell) => cell.hour > hour);
  const next = later[0];
  const arrival = later.find((cell) => cell.state === "booked");
  const open = later.find((cell) => cell.state === "open");
  return (
    <li>
      <CourtDrawing
        sport={sport}
        lit={now?.state === "open"}
        players={now?.state === "booked"}
      />
      <div>
        <h3>{courtLabel(court.name)}</h3>
        <p className="ahora">
          {now?.state === "booked"
            ? `Juega ${now.booking!.customer}`
            : now?.state === "blocked"
              ? `Cerrada: ${now.block!.reason}`
              : now
                ? "Vacía ahora"
                : next
                  ? `Abre a las ${hourLabel(next.hour)}`
                  : "Sin más turnos hoy"}
        </p>
        <p>
          {arrival
            ? `A las ${hourLabel(arrival.hour)} llega ${arrival.booking!.customer}.`
            : next
              ? "No espera a nadie más hoy."
              : ""}
        </p>
        {open && court.active && (
          <button type="button" className="link" onClick={() => onOpen(open)}>
            Anotar a las {hourLabel(open.hour)}
          </button>
        )}
      </div>
    </li>
  );
}

export function AgendaTab() {
  const { avisar, marca } = useGuia();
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
  const services = useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => api<Service[]>("/admin/services"),
  });
  const totals = occupancy.data;
  const courts = agenda.data?.courts ?? [];
  const cells = courts.flatMap((court) => court.cells);
  const amount = cells.reduce(
    (sum, cell) => sum + (cell.booking?.price ?? 0),
    0,
  );
  const left = courts
    .filter((court) => court.active)
    .flatMap((court) => court.cells)
    .filter((cell) => cell.state === "open" && !cell.past).length;
  const sportOf = (id: number) =>
    services.data?.find((item) => item.court_id === id)?.sport;
  const hours = openHours(
    courts.map((court) => court.cells.map((cell) => cell.hour)),
  );
  const isToday = day === today();
  const now = isoHour(new Date().toISOString());
  const past = new Set(
    cells
      .filter((cell) => cell.past && !(isToday && cell.hour === now))
      .map((cell) => cell.hour),
  );
  const show = (court: AgendaCourt, cell: AgendaCell) => {
    setTarget({ court, cell });
    if (cell.state === "booked") avisar("ver-reserva");
  };
  // La guía señala un solo control por paso: el primero que sirva.
  const pick = (test: (cell: AgendaCell) => boolean) => cells.find(test);
  const booked =
    pick((cell) => cell.state === "booked" && !cell.past) ??
    pick((cell) => cell.state === "booked");
  const free = pick((cell) => cell.state === "open" && !cell.past);
  const blocked = pick((cell) => cell.state === "blocked" && !cell.past);
  const mark = (cell: AgendaCell) => ({
    ...marca("ver-reserva", cell === booked),
    ...marca("cerrado", cell === free),
    ...marca("reabierto", cell === blocked),
  });
  return (
    <section aria-label="Agenda del día">
      <div className="toolbar day-nav">
        <h2>{dayTitle(day)}</h2>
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
        {!isToday && (
          <button
            type="button"
            className="link"
            onClick={() => setDay(today())}
          >
            Volver a hoy
          </button>
        )}
      </div>
      <ErrorNote
        error={agenda.error ?? occupancy.error}
        retry={() => {
          void agenda.refetch();
          void occupancy.refetch();
        }}
      />
      {agenda.isPending && <p role="status">Cargando la agenda…</p>}
      {isToday && hours.length > 0 && (
        <ul className="ahora-canchas" aria-label={`Ahora, ${hourLabel(now)}`}>
          {courts
            .filter((court) => sportOf(court.id))
            .map((court) => (
              <CourtNow
                key={court.id}
                court={court}
                sport={sportOf(court.id)!}
                hour={now}
                onOpen={(cell) => show(court, cell)}
              />
            ))}
        </ul>
      )}
      {totals && agenda.data && (
        <p className="balance">
          {totals.percentage === null ? (
            "No hay turnos abiertos este día."
          ) : (
            <>
              {left > 0 ? (
                <strong>
                  {left === 1
                    ? "Queda 1 turno libre"
                    : `Quedan ${left} turnos libres`}
                </strong>
              ) : (
                <strong>No quedan turnos libres</strong>
              )}
              . Hay {totals.occupied} de {totals.bookable} reservados (
              {totals.percentage.toLocaleString("es-CL")} %) por {price(amount)}
              {totals.blocked > 0 &&
                ` y ${plural(totals.blocked, "cerrado", "cerrados")}`}
              .
            </>
          )}
        </p>
      )}
      <Board
        label="Tablero del día"
        hours={hours}
        past={past}
        chosen={isToday ? now : null}
        peak={
          hours.some((hour) => hour >= PEAK_HOUR) &&
          Boolean(services.data?.some((item) => item.peak_percent > 0))
        }
        lanes={courts.map((court) => ({
          id: court.id,
          sport: sportOf(court.id),
          label: `Turnos de ${court.name}`,
          head: (
            <h3>
              {court.name.split(" | ").at(-1)}
              {court.name.includes(" | ") && (
                <small>{court.name.split(" | ")[0]}</small>
              )}
              {!court.active && <small>Cerrada al público</small>}
            </h3>
          ),
          cells: new Map(
            court.cells.map((cell) => [
              cell.hour,
              <button
                key={cell.hour}
                type="button"
                className={`casilla ${cell.state === "open" ? (cell.past ? "elapsed" : "libre") : cell.state === "booked" ? "gente" : "blocked"} ${past.has(cell.hour) ? "past" : ""}`}
                disabled={cell.past && cell.state !== "booked"}
                onClick={() => show(court, cell)}
                {...mark(cell)}
              >
                <span className="sr-only">{hourLabel(cell.hour)}</span>{" "}
                <span>
                  {cell.state === "blocked" && (
                    <span className="sr-only">Cerrado: </span>
                  )}
                  {cellText(cell)}
                </span>
              </button>,
            ]),
          ),
        }))}
      />
      {agenda.data && !hours.length && (
        <p className="muted">
          Ninguna cancha abre este día.{" "}
          <Link to="/admin/horarios">Definir horario</Link>
        </p>
      )}
      {hours.length > 0 && (
        <p className="hint">
          Toca un turno libre para anotar a quien llama o para cerrarlo, y un
          nombre para ver su contacto o cancelar.
        </p>
      )}
      {target && (
        <Dialog
          title={`${dayTitle(day)}, de ${slotRange(target.cell.hour)}`}
          onClose={close}
        >
          <p className="muted">
            {courtLabel(target.court.name)}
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
