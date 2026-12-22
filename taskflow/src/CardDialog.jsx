import { useEffect, useState } from "react";
import { api } from "./api.js";
import {
  ConfirmButton,
  Modal,
  displayDate,
  displayMoment,
  dueState,
  priorities,
} from "./ui.jsx";

const slaHours = (card) =>
  card?.slaDueAt
    ? Math.round((new Date(card.slaDueAt) - new Date(card.createdAt)) / 3600000)
    : null;

// Solo se envía lo que cambió: si otra persona editó un campo distinto
// mientras el diálogo estaba abierto, su cambio se conserva.
export function cardChanges(card, fields) {
  const before = {
    title: card.title,
    description: card.description,
    priority: card.priority,
    dueAt: card.dueAt?.slice(0, 10) ?? null,
    labels: card.labels,
    columnId: card.columnId,
    assigneeId: card.assigneeId ?? null,
    slaHours: slaHours(card),
  };
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]),
    ),
  );
}

export function CardActivity({ boardId, cardId, editable, client = api }) {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const result = await client.request(
          `/boards/${boardId}/cards/${cardId}/activity`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setEntries(result);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [boardId, cardId, client, version]);
  return (
    <section className="card-activity" aria-label="Actividad de la tarjeta">
      <h3>Comentarios y actividad</h3>
      {editable && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const body = new FormData(form).get("comment");
            setBusy(true);
            setError("");
            try {
              await client.request(
                `/boards/${boardId}/cards/${cardId}/comments`,
                { method: "POST", body: { body } },
              );
              form.reset();
              setVersion((v) => v + 1);
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Nuevo comentario
            <textarea name="comment" required maxLength={2000} rows={2} />
          </label>
          <button className="button secondary" disabled={busy} type="submit">
            {busy ? "Publicando…" : "Publicar comentario"}
          </button>
        </form>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {loading && <p role="status">Cargando actividad…</p>}
      {!loading && !entries.length && <p>Aún no hay actividad.</p>}
      <ol className="activity-list">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className={entry.action === "COMMENT" ? "comment" : undefined}
          >
            <div>
              <strong>{entry.actor?.name || "Cuenta eliminada"}</strong>
              <time dateTime={entry.createdAt}>
                {displayMoment(entry.createdAt)}
              </time>
            </div>
            <p>{entry.body}</p>
          </li>
        ))}
      </ol>
      {entries.length >= 100 && (
        <p className="hint">Se muestran los 100 eventos más recientes.</p>
      )}
    </section>
  );
}

export function BoardActivity({ boardId, close, client = api }) {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    client
      .request(`/boards/${boardId}/activity`, { signal: controller.signal })
      .then(setEntries)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [boardId, client]);
  return (
    <Modal title="Actividad del tablero" close={close} error={error} wide>
      <section aria-label="Historial del tablero">
        {loading && <p role="status">Cargando historial…</p>}
        {!loading && !error && !entries.length && (
          <p>
            Aún no hay actividad. Aquí verás quién creó, movió, cambió o eliminó
            cada tarjeta.
          </p>
        )}
        <ol className="activity-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{entry.cardTitle}</strong>
                <span>
                  {entry.actor?.name || "Cuenta eliminada"},{" "}
                  <time dateTime={entry.createdAt}>
                    {displayMoment(entry.createdAt)}
                  </time>
                </span>
              </div>
              <p>{entry.body}</p>
            </li>
          ))}
        </ol>
        {entries.length >= 200 && (
          <p className="hint">Se muestran los 200 eventos más recientes.</p>
        )}
      </section>
    </Modal>
  );
}

function CardDetails({ card, columns, members }) {
  const column = columns.find(({ id }) => id === card.columnId);
  const person = members.find(({ id }) => id === card.assigneeId);
  return (
    <div className="card-details">
      <p className="card-description">
        {card.description || "Esta tarjeta no tiene descripción."}
      </p>
      <dl>
        <div>
          <dt>Columna</dt>
          <dd>{column?.title}</dd>
        </div>
        <div>
          <dt>Prioridad</dt>
          <dd>{priorities[card.priority]}</dd>
        </div>
        <div>
          <dt>Responsable</dt>
          <dd>{person?.name ?? "Sin responsable"}</dd>
        </div>
        <div>
          <dt>Fecha límite</dt>
          <dd>
            {card.dueAt
              ? column?.position === 2
                ? displayDate(card.dueAt)
                : `${displayDate(card.dueAt)} (${dueState(card.dueAt).text.toLowerCase()})`
              : "Sin fecha"}
          </dd>
        </div>
        <div>
          <dt>Plazo de atención (SLA)</dt>
          <dd>
            {card.slaDueAt
              ? `Hasta el ${displayMoment(card.slaDueAt)}`
              : "Sin SLA"}
          </dd>
        </div>
        <div>
          <dt>Etiquetas</dt>
          <dd>{card.labels.join(", ") || "Sin etiquetas"}</dd>
        </div>
      </dl>
      <p className="hint">
        Tienes rol de lector: puedes consultar la tarjeta, pero no cambiarla.
      </p>
    </div>
  );
}

export function CardDialog({
  boardId,
  card,
  columnId,
  columns,
  members = [],
  submit,
  remove,
  editable,
  close,
  busy,
  error,
}) {
  const [labelError, setLabelError] = useState("");
  return (
    <Modal
      title={card ? card.title : "Nueva tarjeta"}
      close={close}
      error={error || labelError}
      wide={Boolean(card)}
      guard={editable}
    >
      <div className={card ? "card-dialog" : undefined}>
        {editable ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const { labels, ...fields } = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              const list = [
                ...new Set(
                  labels
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean),
                ),
              ];
              const long = list.find((label) => label.length > 24);
              if (long || list.length > 8) {
                setLabelError(
                  long
                    ? `La etiqueta «${long}» supera los 24 caracteres. Acórtala o sepárala con comas.`
                    : `Escribiste ${list.length} etiquetas y el máximo es 8.`,
                );
                return;
              }
              setLabelError("");
              const values = {
                ...fields,
                title: fields.title.trim(),
                description: fields.description.trim(),
                labels: list,
                dueAt: fields.dueAt || null,
                assigneeId: fields.assigneeId || null,
                slaHours: fields.slaHours ? Number(fields.slaHours) : null,
              };
              void submit(card ? cardChanges(card, values) : values);
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Título
                <input
                  name="title"
                  defaultValue={card?.title || ""}
                  placeholder="Qué hay que hacer"
                  required
                  pattern=".*\S.*"
                  title="Escribe qué hay que hacer."
                  maxLength={120}
                  autoFocus={!card}
                />
              </label>
              <label>
                Descripción
                <textarea
                  name="description"
                  rows="4"
                  maxLength={3000}
                  defaultValue={card?.description || ""}
                />
              </label>
              <div className="form-grid">
                <label>
                  Columna
                  <select
                    name="columnId"
                    defaultValue={card?.columnId || columnId}
                  >
                    {columns.map((column) => (
                      <option value={column.id} key={column.id}>
                        {column.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Prioridad
                  <select
                    name="priority"
                    defaultValue={card?.priority || "MEDIUM"}
                  >
                    {Object.entries(priorities).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Responsable
                  <select
                    name="assigneeId"
                    defaultValue={card?.assigneeId || ""}
                  >
                    <option value="">Sin responsable</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fecha límite
                  <input
                    name="dueAt"
                    type="date"
                    min="1900-01-01"
                    max="9999-12-31"
                    defaultValue={card?.dueAt?.slice(0, 10) || ""}
                  />
                </label>
              </div>
              <div className="field">
                <label>
                  Etiquetas
                  <input
                    name="labels"
                    defaultValue={card?.labels.join(", ") || ""}
                    placeholder="Diseño, Contenido"
                    aria-describedby="labels-hint"
                  />
                </label>
                <span className="hint" id="labels-hint">
                  Sepáralas con comas. Hasta 8, de 24 caracteres cada una.
                </span>
              </div>
              <div className="field">
                <label>
                  Plazo de atención en horas (SLA)
                  <input
                    name="slaHours"
                    type="number"
                    min="1"
                    max="8760"
                    defaultValue={slaHours(card) ?? ""}
                    placeholder="Sin SLA"
                    aria-describedby="sla-hint"
                  />
                </label>
                <span className="hint" id="sla-hint">
                  Horas corridas desde que se creó la tarjeta. Si se cumplen sin
                  llegar a Hecho, aparece un aviso en el Centro de control.
                </span>
              </div>
              <div className="modal-actions">
                {card && (
                  <ConfirmButton
                    label="Eliminar"
                    question="Se borrará la tarjeta con sus datos. Su historial queda en la actividad del tablero."
                    confirm="Eliminar tarjeta"
                    action={remove}
                    disabled={busy}
                  />
                )}
                <button type="submit" className="button primary">
                  {busy
                    ? "Guardando…"
                    : card
                      ? "Guardar cambios"
                      : "Crear tarjeta"}
                </button>
              </div>
            </fieldset>
          </form>
        ) : (
          <CardDetails card={card} columns={columns} members={members} />
        )}
        {card && (
          <CardActivity
            key={card.id}
            boardId={boardId}
            cardId={card.id}
            editable={editable}
          />
        )}
      </div>
    </Modal>
  );
}
