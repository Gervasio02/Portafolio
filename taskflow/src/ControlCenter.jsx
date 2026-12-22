import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { OperationsPanel } from "./OperationsPanel.jsx";
import { useLiveRefresh } from "./live.js";
import {
  capital,
  displayDate,
  dueState,
  plural,
  priorities,
  roles,
} from "./ui.jsx";
import "./control.css";

const stages = [
  ["todo", "Por hacer"],
  ["doing", "En progreso"],
  ["done", "Hecho"],
];
const levels = [
  ["high", "Alta"],
  ["medium", "Media"],
  ["low", "Baja"],
];
const displayTime = (date) =>
  new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(new Date(date));

function Distribution({ title, kind, items, values, total }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="distribution" aria-hidden="true">
        {items.map(([key]) => (
          <span
            key={key}
            className={`${kind}-${key}`}
            style={{ flexGrow: values[key] }}
          />
        ))}
      </div>
      <dl className="legend">
        {items.map(([key, label]) => (
          <div key={key}>
            <dt>
              <span className={`${kind}-${key}`} />
              {label}
            </dt>
            <dd>
              {values[key].toLocaleString("es-CL")}
              <small>
                {total ? Math.round((values[key] * 100) / total) : 0} %
              </small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// La semana de entregas: lo atrasado a la izquierda y los siete días que vienen.
function Week({ data, openBoard }) {
  const start = Date.parse(`${data.asOfDate}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start + index * 86400000);
    const key = date.toISOString().slice(0, 10);
    return {
      key,
      label:
        index === 0
          ? "Hoy"
          : index === 1
            ? "Mañana"
            : capital(
                new Intl.DateTimeFormat("es-CL", {
                  weekday: "long",
                  timeZone: "UTC",
                }).format(date),
              ),
      number: displayDate(date),
      cards: data.upcomingCards.filter((card) => card.dueAt === key),
    };
  });
  return (
    <section className="week" aria-labelledby="week-title">
      <h2 id="week-title">Entregas de la semana</h2>
      <ol>
        {days.map((day, index) => (
          <li
            key={day.key}
            className={`${index === 0 ? "is-today" : ""}${day.cards.length ? "" : " is-free"}`}
          >
            <h3>
              {day.label} <span>{day.number}</span>
            </h3>
            {day.cards.length ? (
              <ul>
                {day.cards.map((card) => (
                  <li key={card.id}>
                    <button
                      type="button"
                      className={`tab-${card.priority.toLowerCase()}`}
                      onClick={() => openBoard(card.boardId, card.id)}
                    >
                      <strong>{card.title}</strong>
                      <span>{card.assignee ?? "Sin responsable"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Libre</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ControlCenter({
  api,
  openBoard,
  createBoard,
  revision,
  readOnly,
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState(0);
  const [loading, setLoading] = useState(true);

  useLiveRefresh(
    true,
    async (signal) => {
      try {
        const zone =
          Intl.DateTimeFormat().resolvedOptions().timeZone ||
          "America/Santiago";
        const snapshot = await api.request(
          `/dashboard?tz=${encodeURIComponent(zone)}`,
          { signal },
        );
        if (!signal.aborted) {
          setData(snapshot);
          setError("");
        }
      } catch (error) {
        if (!signal.aborted)
          setError(error.message || "No pudimos actualizar los datos.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [revision, manual],
  );

  const late = data?.totals.overdue ?? 0;
  return (
    <div className="control-center">
      <header className="page-head">
        <div>
          <h1>Centro de control</h1>
          {data && (
            <p>
              {late
                ? `${plural(late, "tarjeta está atrasada", "tarjetas están atrasadas")} y ${plural(data.totals.dueToday, "vence hoy", "vencen hoy")}.`
                : data.totals.dueToday
                  ? `Nada atrasado. ${plural(data.totals.dueToday, "tarjeta vence hoy", "tarjetas vencen hoy")}.`
                  : "Nada atrasado y nada vence hoy."}
            </p>
          )}
        </div>
        <button
          type="button"
          className="button secondary"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setManual((n) => n + 1);
          }}
        >
          <RefreshCw size={16} /> Actualizar
        </button>
      </header>
      {error && (
        <p className="alert" role="alert">
          {error}
          {data ? " Se muestran los últimos datos disponibles." : ""}
        </p>
      )}
      {!data && loading && <p role="status">Cargando tus tableros…</p>}
      {data && !data.boards.length && (
        <section className="empty-board">
          <h2>Empieza con un tablero</h2>
          <p>
            Crea uno por proyecto o equipo. Aquí verás lo atrasado y lo que
            vence en la semana.
          </p>
          {!readOnly && (
            <button
              type="button"
              className="button primary"
              onClick={createBoard}
            >
              Crear tablero
            </button>
          )}
        </section>
      )}
      {data?.boards.length > 0 && (
        <>
          <Week
            data={{
              upcomingCards: [],
              asOfDate: data.asOf.slice(0, 10),
              ...data,
            }}
            openBoard={openBoard}
          />
          <div className="control-grid">
            <section className="panel late-panel">
              <h2>
                Tarjetas atrasadas
                {late > 0 && <span className="flag flag-late">{late}</span>}
              </h2>
              {data.overdueCards.length ? (
                <ul className="work-list">
                  {data.overdueCards.map((card) => (
                    <li key={card.id}>
                      <div>
                        <strong>{card.title}</strong>
                        <span>
                          {card.boardTitle}, {card.columnTitle.toLowerCase()}.
                          Prioridad {priorities[card.priority].toLowerCase()}
                        </span>
                      </div>
                      <time
                        dateTime={card.dueAt}
                        title={displayDate(card.dueAt)}
                      >
                        {dueState(card.dueAt).text}
                      </time>
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={`Abrir tarjeta ${card.title}`}
                        onClick={() => openBoard(card.boardId, card.id)}
                      >
                        Abrir
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  No hay tarjetas abiertas con fecha vencida.
                </p>
              )}
              {late > data.overdueCards.length && (
                <p className="hint">
                  Se muestran las {data.overdueCards.length} más antiguas de{" "}
                  {late}.
                </p>
              )}
            </section>
            <OperationsPanel
              api={api}
              openBoard={openBoard}
              revision={revision}
              readOnly={readOnly}
            />
            <section className="panel wide">
              <h2>Avance por tablero</h2>
              <ul className="board-overview">
                {data.boards.map((board) => (
                  <li key={board.id}>
                    <div>
                      <h3>{board.title}</h3>
                      <p>{board.objective || "Sin objetivo definido."}</p>
                    </div>
                    <div className="overview-progress">
                      <progress
                        aria-label={`Avance de ${board.title}`}
                        max="100"
                        value={board.progress}
                      />
                      <span>
                        {board.done} de {board.total} terminadas, tu rol es{" "}
                        {roles[board.role].toLowerCase()}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => openBoard(board.id)}
                    >
                      Abrir tablero
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <Distribution
              title={`Estado de ${plural(data.totals.cards, "tarjeta", "tarjetas")}`}
              kind="stage"
              items={stages}
              values={data.status}
              total={data.totals.cards}
            />
            <Distribution
              title="Prioridades"
              kind="level"
              items={levels}
              values={data.priority}
              total={data.totals.cards}
            />
          </div>
          <p className="hint">
            Datos de las {displayTime(data.asOf)}. Se actualizan solos. Lo que
            vence hoy todavía no cuenta como atrasado.
          </p>
        </>
      )}
    </div>
  );
}
