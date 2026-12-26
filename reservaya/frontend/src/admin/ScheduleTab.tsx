import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, type Block, type Schedule } from "../api";
import {
  bookingWhen,
  hourLabel,
  HOURS,
  MAX_DAYS,
  plural,
  shiftDate,
  today,
  WEEKDAYS,
} from "../format";
import { useGuia } from "../guia";
import { ErrorNote, formData } from "../ui";
import { CourtSelect, useCourts, useRefresh } from "./shared";

function WeekEditor({ courtId }: { courtId: number }) {
  const refresh = useRefresh();
  const saved = useQuery({
    queryKey: ["admin", "schedule", courtId],
    queryFn: () => api<Schedule[]>(`/admin/courts/${courtId}/schedule`),
  });
  const [draft, setDraft] = useState<Schedule[] | null>(null);
  const week = draft ?? saved.data;
  const save = useMutation({
    mutationFn: (days: Schedule[]) =>
      api<{ days: Schedule[]; kept_bookings: number }>(
        `/admin/courts/${courtId}/week`,
        "PUT",
        { days },
      ),
    onSuccess: async () => {
      await saved.refetch();
      setDraft(null);
      refresh();
    },
  });
  const toggle = (weekday: number, hours: number[]) => {
    save.reset();
    setDraft(
      week!.map((entry) =>
        entry.weekday === weekday ? { weekday, hours } : entry,
      ),
    );
  };
  if (saved.isPending) return <p role="status">Cargando horario…</p>;
  if (!week)
    return <ErrorNote error={saved.error} retry={() => void saved.refetch()} />;
  return (
    <div className="stack">
      <p>
        Marca las horas en que la cancha abre cada semana. Toca el nombre del
        día para abrirlo o cerrarlo completo.
      </p>
      <table className="week">
        <caption className="sr-only">Horario semanal</caption>
        <thead>
          <tr>
            <td />
            {week.map((entry) => {
              const all = entry.hours.length === HOURS.length;
              return (
                <th key={entry.weekday} scope="col">
                  <button
                    type="button"
                    aria-label={`${WEEKDAYS[entry.weekday]}: ${entry.hours.length ? "cerrar todo el día" : "abrir todo el día"}`}
                    onClick={() =>
                      toggle(entry.weekday, entry.hours.length ? [] : HOURS)
                    }
                    data-all={all}
                  >
                    {WEEKDAYS[entry.weekday].slice(0, 3)}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {HOURS.map((hour) => (
            <tr key={hour}>
              <th scope="row">{hourLabel(hour)}</th>
              {week.map((entry) => {
                const open = entry.hours.includes(hour);
                return (
                  <td key={entry.weekday}>
                    <input
                      type="checkbox"
                      checked={open}
                      aria-label={`${WEEKDAYS[entry.weekday]} ${hourLabel(hour)}`}
                      onChange={() =>
                        toggle(
                          entry.weekday,
                          open
                            ? entry.hours.filter((value) => value !== hour)
                            : [...entry.hours, hour].sort((a, b) => a - b),
                        )
                      }
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ErrorNote error={save.error} />
      {save.isSuccess && !draft && (
        <p className="success" role="status">
          Horario guardado.
          {save.data.kept_bookings > 0 &&
            ` Hay ${plural(save.data.kept_bookings, "reserva", "reservas")} fuera del horario nuevo: siguen en pie. Si no puedes recibirlas, cancélalas desde la agenda.`}
        </p>
      )}
      <div className="toolbar">
        <button
          type="button"
          className="button"
          disabled={!draft || save.isPending}
          onClick={() => save.mutate(week)}
        >
          {save.isPending ? "Guardando…" : "Guardar horario"}
        </button>
        {draft && (
          <button
            type="button"
            className="link"
            onClick={() => {
              setDraft(null);
              save.reset();
            }}
          >
            Descartar cambios
          </button>
        )}
      </div>
    </div>
  );
}

/** Une turnos seguidos con el mismo motivo para no listar una semana hora por hora. */
export function groupBlocks(blocks: Block[]) {
  const groups: { reason: string; blocks: Block[] }[] = [];
  for (const block of blocks) {
    const last = groups.at(-1);
    const previous = last?.blocks.at(-1);
    if (
      last &&
      previous &&
      last.reason === block.reason &&
      Date.parse(block.starts_at) - Date.parse(previous.starts_at) === 3_600_000
    )
      last.blocks.push(block);
    else groups.push({ reason: block.reason, blocks: [block] });
  }
  return groups;
}

function Closures({ courtId }: { courtId: number }) {
  const { avisar } = useGuia();
  const refresh = useRefresh();
  const min = today();
  const [start, setStart] = useState(shiftDate(min, 1));
  const [end, setEnd] = useState(shiftDate(min, 1));
  const [from, setFrom] = useState(8);
  const [to, setTo] = useState(23);
  const blocks = useQuery({
    queryKey: ["admin", "blocks", courtId],
    queryFn: () => api<Block[]>(`/admin/courts/${courtId}/blocks`),
  });
  const close = useMutation({
    mutationFn: (reason: string) =>
      api<{ created: number; already_blocked: number }>(
        `/admin/courts/${courtId}/blocks/range`,
        "POST",
        {
          start_day: start,
          end_day: end,
          from_hour: from,
          to_hour: to,
          reason,
        },
      ),
    onSuccess: () => avisar("cerrado"),
    onSettled: refresh,
  });
  const open = useMutation({
    mutationFn: async (ids: number[]) => {
      for (const id of ids) await api<void>(`/admin/blocks/${id}`, "DELETE");
    },
    onSuccess: () => avisar("reabierto"),
    onSettled: refresh,
  });
  const max = shiftDate(min, MAX_DAYS);
  return (
    <div className="stack">
      <form
        className="stack"
        onSubmit={(event) => {
          open.reset();
          close.mutate(String(formData(event).get("reason")));
        }}
      >
        <div className="pair">
          <label>
            Desde el
            <input
              type="date"
              required
              min={min}
              max={max}
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                if (event.target.value > end) setEnd(event.target.value);
              }}
            />
          </label>
          <label>
            Hasta el
            <input
              type="date"
              required
              min={start || min}
              max={max}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <label>
            Desde las
            <select
              value={from}
              onChange={(event) => {
                const value = Number(event.target.value);
                setFrom(value);
                if (to <= value) setTo(value + 1);
              }}
            >
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hasta las
            <select
              value={to}
              onChange={(event) => setTo(Number(event.target.value))}
            >
              {HOURS.map((hour) => hour + 1)
                .filter((hour) => hour > from)
                .map((hour) => (
                  <option key={hour} value={hour}>
                    {hourLabel(hour)}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <label>
          Motivo
          <input
            name="reason"
            required
            minLength={2}
            maxLength={160}
            placeholder="Ej.: feriado, torneo interno"
          />
        </label>
        <ErrorNote error={close.error ?? open.error} />
        {close.isSuccess && (
          <p className="success" role="status">
            {close.data.created
              ? `Listo: ${plural(close.data.created, "turno cerrado", "turnos cerrados")}.`
              : "Esos turnos ya estaban cerrados."}
          </p>
        )}
        <button className="button" disabled={close.isPending}>
          {close.isPending ? "Cerrando…" : "Cerrar cancha"}
        </button>
      </form>
      <h3>Cierres vigentes</h3>
      <ErrorNote error={blocks.error} retry={() => void blocks.refetch()} />
      {blocks.data && !blocks.data.length && (
        <p className="muted">Ninguno: la cancha sigue su horario normal.</p>
      )}
      <ul className="plain-list">
        {groupBlocks(blocks.data ?? []).map((group) => (
          <li key={group.blocks[0].id}>
            <div>
              <strong>{group.reason}</strong>
              <p className="muted">
                {bookingWhen(group.blocks[0].starts_at)}
                {group.blocks.length > 1 &&
                  ` y ${plural(group.blocks.length - 1, "hora más", "horas más")}`}
              </p>
            </div>
            <button
              type="button"
              className="link"
              disabled={open.isPending}
              aria-label={`Abrir de nuevo: ${group.reason}, ${bookingWhen(group.blocks[0].starts_at)}`}
              onClick={() => {
                close.reset();
                open.mutate(group.blocks.map((block) => block.id));
              }}
            >
              Abrir de nuevo
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScheduleTab() {
  const courts = useCourts();
  const [chosen, setChosen] = useState<number | null>(null);
  const courtId = chosen ?? courts.data?.[0]?.id ?? null;
  return (
    <section aria-label="Horarios y cierres">
      <ErrorNote error={courts.error} retry={() => void courts.refetch()} />
      <div className="filter-form">
        <CourtSelect
          courts={courts.data ?? []}
          value={courtId}
          onChange={setChosen}
        />
      </div>
      {courtId && (
        <div className="split" key={courtId}>
          <div>
            <h2>Horario semanal</h2>
            <WeekEditor courtId={courtId} />
          </div>
          <div>
            <h2>Cerrar por unas horas o días</h2>
            <Closures courtId={courtId} />
          </div>
        </div>
      )}
    </section>
  );
}
