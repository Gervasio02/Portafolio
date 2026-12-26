import { useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ContextoGuia } from "./guia-contexto.js";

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

// Un plazo en horas se dice con la unidad que usaría una persona.
export function lapso(ms) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (minutes < 60) return plural(minutes, "minuto", "minutos");
  const hours = Math.round(minutes / 60);
  if (hours < 48) return plural(hours, "hora", "horas");
  return plural(Math.round(hours / 24), "día", "días");
}

// Plazo de atención: cuánto queda para resolver la tarjeta o cuánto se pasó.
export function attentionState(card, closed, now = new Date()) {
  if (!card.slaDueAt) return null;
  const deadline = new Date(card.slaDueAt);
  if (closed)
    return card.completedAt && new Date(card.completedAt) > deadline
      ? { tone: "closed", text: "Se terminó fuera de plazo" }
      : null;
  const left = deadline - now;
  return left < 0
    ? { tone: "late", text: `Se pasó del plazo hace ${lapso(left)}` }
    : {
        tone: left < 6 * 3600000 ? "today" : "later",
        text: `Le ${lapso(left).startsWith("1 ") ? "queda" : "quedan"} ${lapso(left)}`,
      };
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

export function EnlacePortafolio({ className = "" }) {
  return (
    <a
      className={`enlace-portafolio ${className}`.trim()}
      href="https://gervasio.sbs/#taskflow"
      title="Volver al portafolio de Gervasio Torres"
    >
      Portafolio
    </a>
  );
}

export function Logo() {
  return (
    <div className="brand">
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
        <rect
          x="2"
          y="5"
          width="28"
          height="23"
          rx="2.5"
          fill="var(--papel)"
          stroke="var(--tinta)"
          strokeWidth="2.4"
        />
        <path d="M13 2.5h7v27h-7z" fill="var(--cinta)" />
        <path
          d="M6 13.5h4.5M6 18.5h3M23 13.5h4M23 18.5h3"
          stroke="var(--tinta)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span>TaskFlow</span>
    </div>
  );
}

// Cuenta como en una pizarra: cuatro palitos y el quinto cruzado.
// `atrasados` pinta de rojo los últimos; con `total`, los que faltan van tenues.
export function Palitos({ hechos, atrasados = 0, total = hechos }) {
  const count = Math.min(total, 25);
  const strokes = Array.from({ length: count }, (_, index) => {
    const x = Math.floor(index / 5) * 34 + (index % 5) * 6 + 4;
    const lean = [0.6, -0.5, 0.3, -0.8][index % 5] ?? 0;
    return {
      d:
        index % 5 === 4
          ? `M${x - 27} 17L${x - 2} 5`
          : `M${x + lean} 3L${x - lean} 19`,
      tone:
        index >= hechos
          ? "pendiente"
          : index >= hechos - atrasados
            ? "atrasado"
            : undefined,
    };
  });
  const width =
    Math.ceil(count / 5) * 34 - (count % 5 ? (5 - (count % 5)) * 6 : 0);
  return (
    <svg
      className="palitos"
      viewBox={`0 0 ${Math.max(width, 8)} 22`}
      width={Math.max(width, 8)}
      height="22"
      aria-hidden="true"
    >
      {strokes.map(({ d, tone }) => (
        <path key={d} d={d} className={tone} />
      ))}
    </svg>
  );
}

export function Prioridad({ value }) {
  return (
    <span className={`priority priority-${value.toLowerCase()}`}>
      <span className="marcas" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      Prioridad {priorities[value].toLowerCase()}
    </span>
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
  const { enDialogo } = useContext(ContextoGuia);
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
        {enDialogo}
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
