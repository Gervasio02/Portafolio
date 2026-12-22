import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export const priorities = { HIGH: "Alta", MEDIUM: "Media", LOW: "Baja" };
export const roles = { OWNER: "Dueño", EDITOR: "Editor", VIEWER: "Lector" };

export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const plural = (count, one, many) =>
  `${count.toLocaleString("es-CL")} ${count === 1 ? one : many}`;

export const displayDate = (value) =>
  new Date(value).toLocaleDateString("es-CL", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export const displayMoment = (value) =>
  new Date(value).toLocaleString("es-CL", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

const localDay = (date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

// Plazo en palabras: lo atrasado y lo de hoy deben entenderse sin calcular.
export function dueState(dueAt, now = new Date()) {
  const days = Math.round(
    (Date.parse(`${dueAt.slice(0, 10)}T00:00:00Z`) - localDay(now)) / 86400000,
  );
  if (days < 0)
    return {
      tone: "late",
      text: `Venció hace ${plural(-days, "día", "días")}`,
    };
  if (days === 0) return { tone: "today", text: "Vence hoy" };
  if (days === 1) return { tone: "soon", text: "Vence mañana" };
  return { tone: "later", text: `Vence el ${displayDate(dueAt)}` };
}

export const initials = (name) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, "").charAt(0))
    .join("")
    .toUpperCase();

export function Avatar({ name }) {
  return (
    <span className="avatar" title={name} aria-hidden="true">
      {name === "Sin responsable" ? "?" : initials(name)}
    </span>
  );
}

export function Logo() {
  return (
    <div className="brand">
      <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="var(--logo-bg)" />
        <path
          d="M7 9h18M7 16h12M7 23h6"
          stroke="var(--logo-line)"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="24" cy="23" r="3.2" fill="var(--logo-dot)" />
      </svg>
      <span>TaskFlow</span>
    </div>
  );
}

function hasEdits(dialog) {
  return [...dialog.querySelectorAll("input, textarea, select")].some(
    (field) =>
      !field.disabled &&
      (field.tagName === "SELECT"
        ? [...field.options].some(
            (option) => option.selected !== option.defaultSelected,
          )
        : field.value !== field.defaultValue),
  );
}

export function Modal({ title, close, error, children, wide, guard }) {
  const dialog = useRef(null);
  const alert = useRef(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const current = dialog.current;
    if (typeof current.showModal === "function") current.showModal();
    else current.setAttribute("open", "");
    // Al cerrar, el navegador devuelve el foco al botón que abrió el diálogo.
    return () => current.close?.();
  }, []);
  useEffect(() => {
    if (error || leaving) alert.current?.scrollIntoView?.({ block: "center" });
  }, [error, leaving]);
  const attempt = () =>
    guard && !leaving && hasEdits(dialog.current) ? setLeaving(true) : close();
  return (
    <dialog
      ref={dialog}
      className={`modal${wide ? " modal-wide" : ""}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        attempt();
      }}
      onMouseDown={(event) => {
        if (event.target === dialog.current) attempt();
      }}
    >
      <div className="modal-body">
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            className="icon"
            aria-label="Cerrar"
            onClick={attempt}
          >
            <X size={20} />
          </button>
        </header>
        <div ref={alert}>
          {leaving && (
            <div className="alert leave-bar" role="alert">
              <span>Tienes cambios sin guardar.</span>
              <button
                type="button"
                className="button secondary"
                onClick={() => setLeaving(false)}
              >
                Seguir editando
              </button>
              <button type="button" className="button danger" onClick={close}>
                Descartar cambios
              </button>
            </div>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}

// Pide una segunda confirmación en el mismo lugar antes de algo irreversible.
export function ConfirmButton({ label, question, confirm, action, disabled }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button
        type="button"
        className="button danger"
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    );
  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <div>
        <button
          type="button"
          className="button danger"
          disabled={disabled}
          autoFocus
          onClick={async () => {
            await action();
            setAsking(false);
          }}
        >
          {confirm}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => setAsking(false)}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
