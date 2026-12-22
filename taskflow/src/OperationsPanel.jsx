import { useState } from "react";
import { useLiveRefresh } from "./live.js";
import { Avatar, displayMoment, plural } from "./ui.jsx";

const labels = {
  onTrack: "Abiertas dentro de plazo",
  overdue: "Abiertas con SLA vencido",
  met: "Cerradas a tiempo",
  breached: "Cerradas fuera de plazo",
  unknown: "Cerradas sin fecha registrada",
  unconfigured: "Sin SLA",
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
      <section className="panel sla-panel">
        <h2>
          Avisos de SLA
          {unread > 0 && (
            <span className="flag flag-late">{unread} sin leer</span>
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
                    {n.boardTitle}. Venció el {displayMoment(n.deadline)}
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
            <summary>Cumplimiento de SLA</summary>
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
              El SLA cuenta horas corridas desde que se creó la tarjeta y es
              independiente de la fecha límite. Los avisos se ven solo aquí: no
              se envían correos.
            </p>
          </details>
        )}
      </section>
      <section className="panel people-panel">
        <h2>Carga por persona</h2>
        {data && !people.length && (
          <p className="muted">
            Asigna responsables a las tarjetas para ver cómo se reparte el
            trabajo.
          </p>
        )}
        <ul className="people">
          {people.map((person) => (
            <li key={person.id}>
              <Avatar name={person.name} />
              <div>
                <strong>{person.name}</strong>
                <span>
                  {plural(person.total - person.done, "abierta", "abiertas")} y{" "}
                  {plural(person.done, "terminada", "terminadas")}
                </span>
              </div>
              {person.overdue > 0 && (
                <span className="flag flag-late">
                  {person.overdue} con SLA vencido
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
