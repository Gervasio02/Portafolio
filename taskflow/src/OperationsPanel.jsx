import { useState } from "react";
import { useLiveRefresh } from "./live.js";
import { Palitos, displayMoment, lapso, plural } from "./ui.jsx";

const labels = {
  onTrack: "Abiertas dentro de plazo",
  overdue: "Abiertas que se pasaron del plazo",
  met: "Cerradas a tiempo",
  breached: "Cerradas fuera de plazo",
  unknown: "Cerradas sin fecha registrada",
  unconfigured: "Sin plazo de atención",
};

export function OperationsPanel({ api, openBoard, revision, readOnly }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState(0);
  const [busy, setBusy] = useState(false);
  useLiveRefresh(
    true,
    async (signal) => {
      try {
        const result = await api.request("/operations", { signal });
        if (!signal.aborted) {
          setData(result.sla ? result : null);
          setError("");
        }
      } catch (e) {
        if (!signal.aborted) setError(e.message);
      }
    },
    [revision, manual],
  );
  const unread = data?.notifications.filter((n) => !n.read).length ?? 0;
  const people = [...(data?.people ?? [])].sort(
    (a, b) => b.total - b.done - (a.total - a.done),
  );
  return (
    <>
      <section className="franja carga">
        <h2>Quién lleva qué</h2>
        {data && !people.length && (
          <p className="muted">
            Asigna responsables a las tarjetas para ver cómo se reparte el
            trabajo.
          </p>
        )}
        <ul>
          {people.map((person) => {
            const open = person.total - person.done;
            return (
              <li key={person.id}>
                <strong className={person.id === "unassigned" ? "nadie" : ""}>
                  {person.name}
                </strong>
                <Palitos hechos={open} atrasados={person.overdue} />
                <span>
                  {plural(open, "abierta", "abiertas")},{" "}
                  {plural(person.done, "terminada", "terminadas")}
                </span>
                {person.overdue > 0 && (
                  <span className="se-paso">
                    {plural(
                      person.overdue,
                      "se pasó del plazo",
                      "se pasaron del plazo",
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="franja">
        <h2>
          Se pasaron del plazo de atención
          {unread > 0 && (
            <span className="flag flag-today">{unread} sin leer</span>
          )}
        </h2>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        {data && !data.notifications.length && (
          <p className="muted">
            Ninguna tarjeta abierta pasó su plazo de atención.
          </p>
        )}
        {data?.notifications.length > 0 && (
          <ul className="work-list">
            {data.notifications.map((n) => (
              <li key={n.key} className={n.read ? "read" : undefined}>
                <div>
                  <strong>{n.title}</strong>
                  <span>
                    {n.boardTitle}.{" "}
                    <time
                      className="se-paso"
                      dateTime={n.deadline}
                      title={displayMoment(n.deadline)}
                    >
                      Hace {lapso(Date.now() - new Date(n.deadline))}
                    </time>
                  </span>
                </div>
                {n.read ? (
                  <span className="muted">Leída</span>
                ) : (
                  !readOnly && (
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api.request("/notifications/read", {
                            method: "POST",
                            body: { key: n.key },
                          });
                          setManual((v) => v + 1);
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Marcar como leída
                    </button>
                  )
                )}
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => openBoard(n.boardId, n.cardId)}
                >
                  Abrir tarjeta
                </button>
              </li>
            ))}
          </ul>
        )}
        {data && (
          <details>
            <summary>Cómo vamos con los plazos</summary>
            <dl className="sla-counts">
              {Object.entries(labels)
                .filter(([key]) => data.sla[key] !== undefined)
                .map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{data.sla[key]}</dd>
                  </div>
                ))}
            </dl>
            <p className="hint">
              El plazo de atención cuenta horas corridas desde que se creó la
              tarjeta y es independiente de la fecha límite. Los avisos se ven
              solo aquí: no se envían correos.
            </p>
          </details>
        )}
      </section>
    </>
  );
}
