"use client";

import { useState } from "react";
import { money } from "@/lib/money";

type Day = { key: string; label: string; sales: number };

/** Tope del eje: 1, 2 o 5 por una potencia de diez, para leer cifras redondas. */
function niceMax(value: number) {
  if (value <= 0) return 10_000;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10]
    .map((step) => step * power)
    .find((n) => n >= value)!;
}
const compact = (value: number) =>
  value >= 1_000_000
    ? `$${(value / 1_000_000).toLocaleString("es-CL")} M`
    : value >= 1000
      ? `$${(value / 1000).toLocaleString("es-CL")} mil`
      : `$${value}`;

export function SalesChart({ days }: { days: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...days.map((day) => day.sales)));
  const shown = active === null ? null : days[active];
  // Con muchos días se rotulan pocos, siempre incluido el último.
  const every = Math.ceil(days.length / 5);
  return (
    <figure className="chart">
      <p className="chart-read" aria-hidden>
        {shown
          ? `${shown.label}: ${money(shown.sales)}`
          : "Toca una barra para ver el monto del día"}
      </p>
      <div className="chart-plot" aria-hidden>
        <div className="chart-axis">
          <span>{compact(max)}</span>
          <span>{compact(max / 2)}</span>
          <span>$0</span>
        </div>
        <div className="chart-bars" onPointerLeave={() => setActive(null)}>
          {days.map((day, index) => (
            <div
              key={day.key}
              className={active === index ? "slot active" : "slot"}
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
            >
              <i style={{ height: `${(day.sales / max) * 100}%` }} />
              {(days.length - 1 - index) % every === 0 && (
                <span>{day.label}</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <details className="fold small">
        <summary>Ver los montos en una tabla</summary>
        <div
          className="table-scroll"
          tabIndex={0}
          role="group"
          aria-label="Ventas por día"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col" className="num">
                  Ventas
                </th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((day) => (
                <tr key={day.key}>
                  <td>{day.label}</td>
                  <td className="num">{money(day.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
