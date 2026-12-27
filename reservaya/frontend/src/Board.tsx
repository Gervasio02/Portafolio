import type { CSSProperties, ReactNode } from "react";
import type { Sport } from "./api";
import { hourLabel, HOURS } from "./format";

export const PEAK_HOUR = 18;
type Lane = {
  id: number;
  sport?: Sport;
  label: string;
  head: ReactNode;
  cells: Map<number, ReactNode>;
};

/** Las horas que muestra el tablero: de la primera apertura al último cierre. */
export const openHours = (lanes: Iterable<number>[]) => {
  const all = lanes.flatMap((hours) => [...hours]);
  if (!all.length) return [];
  const first = Math.min(...all);
  const last = Math.max(...all);
  return HOURS.filter((hour) => hour >= first && hour <= last);
};

/** Tramos en que la cancha no abre, para que la franja nunca quede con huecos. */
function closedSpans(hours: number[], cells: Map<number, ReactNode>) {
  const spans: { start: number; size: number; text: string }[] = [];
  hours.forEach((hour, index) => {
    if (cells.has(hour)) return;
    const last = spans.at(-1);
    if (last && last.start + last.size === index) last.size++;
    else spans.push({ start: index, size: 1, text: "" });
  });
  for (const span of spans) {
    const end = span.start + span.size;
    span.text =
      span.size === hours.length
        ? "No abre este día"
        : end === hours.length
          ? `Cierra a las ${hourLabel(hours[span.start])}`
          : span.start === 0
            ? `Abre a las ${hourLabel(hours[end])}`
            : "No abre";
  }
  return spans;
}

/**
 * El día completo: horas a lo largo y canchas a lo ancho. En pantallas angostas
 * la misma grilla se da vuelta y las horas bajan.
 */
export function Board({
  label,
  hours,
  lanes,
  past,
  pastWidth = 0.8,
  peak,
  chosen = null,
  onHour,
  hourProps,
}: {
  label: string;
  hours: number[];
  lanes: Lane[];
  past: Set<number>;
  /** Cuánto ocupa una hora pasada frente a una por venir. */
  pastWidth?: number;
  peak: boolean;
  chosen?: number | null;
  onHour?: (hour: number) => void;
  hourProps?: (hour: number) => object;
}) {
  const peakIndex = peak ? hours.findIndex((hour) => hour >= PEAK_HOUR) : -1;
  const place = (index: number, size = 1) =>
    ({
      "--i": index + 2,
      "--m": index + 2 + (peakIndex >= 0 && index >= peakIndex ? 1 : 0),
      "--span": size,
      // Al darse vuelta, un tramo que cruza la hora punta también ocupa su letrero.
      "--mspan": size + (peakIndex > index && peakIndex < index + size ? 1 : 0),
    }) as CSSProperties;
  if (!hours.length) return null;
  return (
    <section
      className={`tablero ${lanes.length > 4 ? "muchas" : ""}`}
      aria-label={label}
      style={
        {
          "--lanes": lanes.length,
          "--cols": hours
            .map((hour) => `minmax(0,${past.has(hour) ? pastWidth : 1}fr)`)
            .join(" "),
        } as CSSProperties
      }
    >
      {peakIndex >= 0 && (
        <p className="punta" style={place(peakIndex, hours.length - peakIndex)}>
          Hora punta
        </p>
      )}
      <div
        className="horas"
        role="group"
        aria-label={onHour ? "Ver el recinto a otra hora" : "Horas"}
      >
        {hours.map((hour, index) =>
          onHour && !past.has(hour) ? (
            <button
              key={hour}
              type="button"
              className="hora"
              style={place(index)}
              aria-pressed={chosen === hour}
              onClick={() => onHour(hour)}
              {...hourProps?.(hour)}
            >
              <span>{hourLabel(hour)}</span>
            </button>
          ) : (
            <span
              key={hour}
              className={`hora ${past.has(hour) ? "pasada" : ""}`}
              style={place(index)}
              data-actual={chosen === hour || undefined}
            >
              <span>{hourLabel(hour)}</span>
            </span>
          ),
        )}
      </div>
      {lanes.map((lane, row) => (
        <article
          key={lane.id}
          className={`carril ${lane.sport ? `surface-${lane.sport}` : ""}`}
          style={{ "--c": row } as CSSProperties}
        >
          <header className="carril-nombre">{lane.head}</header>
          <ul aria-label={lane.label}>
            {hours.map(
              (hour, index) =>
                lane.cells.has(hour) && (
                  <li
                    key={hour}
                    style={place(index)}
                    className={past.has(hour) ? "pasada" : undefined}
                    data-elegida={chosen === hour || undefined}
                  >
                    {lane.cells.get(hour)}
                  </li>
                ),
            )}
            {closedSpans(hours, lane.cells).map((span) => (
              <li
                key={`cerrado-${span.start}`}
                className="hueco"
                style={place(span.start, span.size)}
              >
                {span.text}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
