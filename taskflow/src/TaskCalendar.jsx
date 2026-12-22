import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dueState, priorities } from "./ui.jsx";
import "./calendar.css";

const pad = (number) => String(number).padStart(2, "0");
const days = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

function shift(month, step) {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, number - 1 + step, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

export function TaskCalendar({ cards, openCard, initialMonth, closedColumn }) {
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const today = `${thisMonth}-${pad(now.getDate())}`;
  const [month, setMonth] = useState(initialMonth || thisMonth);
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const rows = Array.from(
    { length: Math.ceil((offset + count) / 7) },
    (_, week) =>
      Array.from(
        { length: 7 },
        (_, weekday) => week * 7 + weekday - offset + 1,
      ),
  );
  const title = new Intl.DateTimeFormat("es-CL", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(first);
  const unplanned = cards.filter((card) => !card.dueAt);
  const planned = cards.some((card) => card.dueAt?.startsWith(month));
  const tone = (card) =>
    card.columnId && card.columnId === closedColumn
      ? "closed"
      : dueState(card.dueAt, now).tone;
  return (
    <section aria-label="Calendario de tareas" className="task-calendar">
      <div className="calendar-bar">
        <button
          type="button"
          className="button secondary"
          aria-label="Mes anterior"
          onClick={() => setMonth(shift(month, -1))}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className="button secondary"
          aria-label="Mes siguiente"
          onClick={() => setMonth(shift(month, 1))}
        >
          <ChevronRight size={18} />
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={month === thisMonth}
          onClick={() => setMonth(thisMonth)}
        >
          Este mes
        </button>
        <label>
          <span className="sr-only">Mes del calendario</span>
          <input
            type="month"
            value={month}
            min="1900-01"
            max="9999-12"
            onChange={(event) => {
              if (/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(event.target.value))
                setMonth(event.target.value);
            }}
          />
        </label>
      </div>
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            {days.map((day) => (
              <th key={day} scope="col">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((day, column) => {
                if (day < 1 || day > count)
                  return <td key={column} className="outside" />;
                const date = `${month}-${pad(day)}`;
                const due = cards.filter(
                  (card) => card.dueAt?.slice(0, 10) === date,
                );
                return (
                  <td
                    key={column}
                    className={`${due.length ? "" : "free"}${date === today ? " today" : ""}`}
                  >
                    <time dateTime={date}>
                      <span className="weekday">{days[column]} </span>
                      {day}
                      {date === today && <span className="now"> hoy</span>}
                    </time>
                    {due.map((card) => (
                      <button
                        type="button"
                        key={card.id}
                        className={`due-${tone(card)}`}
                        onClick={() => openCard(card)}
                      >
                        <strong>{card.title}</strong>
                        <small>
                          Prioridad {priorities[card.priority].toLowerCase()}
                        </small>
                      </button>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {!planned && (
        <p className="calendar-empty">
          Ninguna tarjeta con los filtros actuales vence en {title}.
        </p>
      )}
      {unplanned.length > 0 && (
        <section className="unplanned">
          <h2 className="unplanned-title">
            Sin fecha límite ({unplanned.length})
          </h2>
          <ul>
            {unplanned.map((card) => (
              <li key={card.id}>
                <button type="button" onClick={() => openCard(card)}>
                  {card.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
