import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  dateLabel,
  dayTitle,
  daysBetween,
  MAX_DAYS,
  plural,
  shiftDate,
  today,
} from "./format";

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | ReservaYa`;
  }, [title]);
}

export function ErrorNote({
  error,
  retry,
}: {
  error: Error | null | undefined;
  retry?: () => void;
}) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      <span>{error.message}</span>
      {retry && (
        <button type="button" className="link" onClick={retry}>
          Reintentar
        </button>
      )}
    </p>
  );
}

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Cerrarlo antes de quitarlo de la página devuelve el foco al botón que lo abrió.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Semana de 7 días anclada a hoy: elegir un día no mueve los demás de lugar. */
export const weekStart = (day: string) => {
  const distance = Math.max(0, daysBetween(today(), day));
  return shiftDate(today(), Math.floor(distance / 7) * 7);
};

export function DayStrip({
  day,
  onChange,
  free,
  disabled = false,
}: {
  day: string;
  onChange: (day: string) => void;
  free?: Record<string, number>;
  disabled?: boolean;
}) {
  const min = today();
  const max = shiftDate(min, MAX_DAYS);
  const start = weekStart(day);
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(start, i)).filter(
    (value) => value <= max,
  );
  const move = (value: string) => {
    if (value >= min && value <= max) onChange(value);
  };
  return (
    <div className="days">
      <div className="days-head">
        <strong>{dayTitle(day)}</strong>
        <label>
          <span className="sr-only">Ir a una fecha</span>
          <input
            type="date"
            min={min}
            max={max}
            value={day}
            disabled={disabled}
            onChange={(event) => move(event.target.value)}
          />
        </label>
      </div>
      <div className="days-row">
        <button
          type="button"
          className="icon-button"
          aria-label="Semana anterior"
          disabled={disabled || start <= min}
          onClick={() => move(shiftDate(start, -7))}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div className="days-week" role="group" aria-label="Día">
          {days.map((value) => {
            const count = free?.[value];
            return (
              <button
                key={value}
                type="button"
                className="day"
                aria-pressed={value === day}
                aria-label={
                  dayTitle(value) +
                  (count === undefined
                    ? ""
                    : `, ${plural(count, "turno libre", "turnos libres")}`)
                }
                disabled={disabled}
                onClick={() => move(value)}
              >
                <span>{dateLabel(value, { weekday: "short" })}</span>
                <strong>{Number(value.slice(-2))}</strong>
                {count !== undefined && (
                  <small>
                    {count ? plural(count, "libre", "libres") : "lleno"}
                  </small>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Semana siguiente"
          disabled={disabled || shiftDate(start, 7) > max}
          onClick={() => move(shiftDate(start, 7))}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Un correo largo se corta en el punto o la arroba, nunca a mitad de palabra. */
export function Contact({ text }: { text: string }) {
  return text.split(/(?=[@.])/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

export const formData = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return new FormData(event.currentTarget);
};
