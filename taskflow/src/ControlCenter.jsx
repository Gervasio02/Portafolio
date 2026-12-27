import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { OperationsPanel } from "./OperationsPanel.jsx";
import { useLiveRefresh } from "./live.js";
import { capital, displayDate, dueState, plural, roles } from "./ui.jsx";
import "./control.css";

const displayTime = (date) =>
  new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(new Date(date));

// El tablero dice quién tiene cada tarjeta atrasada; el resumen, no.
function useOwners(api, cards, revision) {
  const [owners, setOwners] = useState({});
  const ids = cards.map(({ id }) => id).join();
  const boards = [...new Set(cards.map(({ boardId }) => boardId))].join();
  useEffect(() => {
    if (!boards) return;
    const controller = new AbortController();
    void Promise.allSettled(
      boards
        .split(",")
        .map((id) =>
          api.request(`/boards/${id}`, { signal: controller.signal }),
        ),
    ).then((results) => {
      if (controller.signal.aborted) return;
      setOwners(
        Object.fromEntries(
          results
            .filter(({ value }) => Array.isArray(value?.members))
            .flatMap(({ value }) =>
              value.columns.flatMap((column) =>
                column.cards.map((card) => [
                  card.id,
                  value.members.find(({ id }) => id === card.assigneeId)
                    ?.name ?? "Sin responsable",
                ]),
              ),
            ),
        ),
      );
    });
    return () => controller.abort();
  }, [ids, boards, revision]);
  return owners;
}

function Paper({ card, owner, open, late }) {
  const nobody = owner === "Sin responsable";
  return (
    <li>
      <button
        type="button"
        className={`papel${late ? " atrasada" : ""}`}
        data-guia={late && nobody ? "sin-dueno" : undefined}
        onClick={() => open(card.boardId, card.id)}
      >
        <strong>{card.title}</strong>
        {late && (
          <time dateTime={card.dueAt} title={displayDate(card.dueAt)}>
            {dueState(card.dueAt).text}
          </time>
        )}
        {owner && (
          <span className={`quien${nobody ? " nadie" : ""}`}>{owner}</span>
        )}
      </button>
    </li>
  );
}

// La semana entera en la pizarra. Lo atrasado queda pegado en el borde de hoy
// y no se va hasta que alguien lo termina o le cambia la fecha.
function Week({ data, owners, openBoard }) {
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
  const late = data.overdueCards;
  // Los días libres se angostan para que los ocupados se lean sin cortes.
  const widths = [
    late.length ? "minmax(0, 1.5fr)" : "minmax(0, 0.95fr)",
    ...days.map(({ cards }, index) =>
      cards.length || !index
        ? `minmax(0, ${index ? 1.1 : 1.35}fr)`
        : "minmax(0, 0.72fr)",
    ),
  ].join(" ");
  return (
    <section className="week" aria-label="Entregas de la semana">
      <ol style={{ "--dias": widths }}>
        <li className={`atrasadas${late.length ? "" : " is-free"}`}>
          <h2>Atrasado</h2>
          {late.length ? (
            <ul>
              {late.map((card) => (
                <Paper
                  key={card.id}
                  card={card}
                  owner={owners[card.id]}
                  open={openBoard}
                  late
                />
              ))}
            </ul>
          ) : (
            <p>No hay tarjetas abiertas con fecha vencida.</p>
          )}
          {data.totals.overdue > late.length && (
            <p className="hint">
              Se muestran las {late.length} más antiguas de{" "}
              {data.totals.overdue}.
            </p>
          )}
        </li>
        {days.map((day, index) => (
          <li
            key={day.key}
            className={`${index === 0 ? "is-today" : ""}${day.cards.length ? "" : " is-free"}`}
          >
            <h2>
              {day.label} <span>{day.number}</span>
            </h2>
            {day.cards.length ? (
              <ul>
                {day.cards.map((card) => (
                  <Paper
                    key={card.id}
                    card={card}
                    owner={card.assignee ?? "Sin responsable"}
                    open={openBoard}
                  />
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
  const owners = useOwners(
    api,
    data?.overdueCards ?? [],
    `${revision}-${manual}`,
  );
  return (
    <div className="control-center">
      <header className="page-head">
        <div>
          <h1>La semana</h1>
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
            owners={owners}
            openBoard={openBoard}
          />
          <OperationsPanel
            api={api}
            openBoard={openBoard}
            revision={revision}
            readOnly={readOnly}
          />
          <section className="franja">
            <h2>Tableros</h2>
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
            <p className="muted">
              En total, {data.status.todo} por hacer, {data.status.doing} en
              progreso y {plural(data.status.done, "hecha", "hechas")}. Por
              prioridad, {data.priority.high} alta, {data.priority.medium} media
              y {data.priority.low} baja.
            </p>
          </section>
          <p className="hint">
            Datos de las {displayTime(data.asOf)}. Se actualizan solos. Lo que
            vence hoy todavía no cuenta como atrasado.
          </p>
        </>
      )}
    </div>
  );
}
