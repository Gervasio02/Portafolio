"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { FormState } from "@/lib/form-state";

type ServerAction = (state: FormState, form: FormData) => Promise<FormState>;

/**
 * Conecta un formulario con su acción sin perder lo escrito: React vacía los
 * campos después de cada `action`, incluso si el servidor responde con un
 * error. Sin JavaScript, el formulario se envía igual.
 */
export function useServerForm(
  serverAction: ServerAction,
  options: { resetOnSuccess?: boolean } = {},
) {
  const [state, action, pending] = useActionState(serverAction, {});
  const ref = useRef<HTMLFormElement>(null);
  const { resetOnSuccess } = options;
  useEffect(() => {
    if (state.success && resetOnSuccess) ref.current?.reset();
    if (state.fields)
      ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state, resetOnSuccess]);
  return {
    state,
    pending,
    form: {
      ref,
      action,
      noValidate: true,
      onSubmit: (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      },
    },
  };
}

export function Feedback({ state }: { state: FormState }) {
  // La zona existe siempre: así los lectores de pantalla anuncian el cambio.
  return (
    <div aria-live="polite" className="feedback">
      {state.error && <p className="notice bad">{state.error}</p>}
      {state.success && <p className="notice good">{state.success}</p>}
    </div>
  );
}

type FieldProps = {
  label: string;
  name: string;
  state: FormState;
  hint?: ReactNode;
};

function Shell({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function useField(name: string, state: FormState, hint: ReactNode) {
  const id = `${name}-${useId()}`;
  const error = state.fields?.[name];
  const described =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;
  return {
    id,
    error,
    control: {
      id,
      name,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": described,
    },
  };
}

export function TextField({
  label,
  name,
  state,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "name">) {
  const { id, error, control } = useField(name, state, hint);
  return (
    <Shell {...{ id, label, error, hint }}>
      <input {...input} {...control} />
    </Shell>
  );
}

export function PasswordField({
  label,
  name,
  state,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "name" | "type">) {
  const { id, error, control } = useField(name, state, hint);
  const [visible, setVisible] = useState(false);
  return (
    <Shell {...{ id, label, error, hint }}>
      <span className="with-action">
        <input {...input} {...control} type={visible ? "text" : "password"} />
        <button
          type="button"
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible(!visible)}
        >
          {visible ? "Ocultar" : "Ver"}
        </button>
      </span>
    </Shell>
  );
}

export function AreaField({
  label,
  name,
  state,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"textarea">, "name">) {
  const { id, error, control } = useField(name, state, hint);
  return (
    <Shell {...{ id, label, error, hint }}>
      <textarea {...input} {...control} />
    </Shell>
  );
}

export function SelectField({
  label,
  name,
  state,
  hint,
  children,
  ...input
}: FieldProps & Omit<ComponentProps<"select">, "name">) {
  const { id, error, control } = useField(name, state, hint);
  return (
    <Shell {...{ id, label, error, hint }}>
      <select {...input} {...control}>
        {children}
      </select>
    </Shell>
  );
}

/** Pide confirmar en el mismo lugar antes de una acción que no se deshace. */
export function ConfirmForm({
  action,
  fields,
  label,
  question,
  confirm,
  children,
}: {
  action: ServerAction;
  fields?: Record<string, string>;
  label: string;
  question: string;
  confirm: string;
  children?: (state: FormState) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { state, pending, form } = useServerForm(action);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  if (!open)
    return (
      <div>
        <button
          type="button"
          className="button danger"
          onClick={() => setOpen(true)}
        >
          {label}
        </button>
        <Feedback state={state} />
      </div>
    );
  return (
    <form {...form} className="confirm">
      <div
        ref={box}
        tabIndex={-1}
        role="group"
        aria-label={question}
        className="stack"
      >
        {Object.entries(fields ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <p>
          <strong>{question}</strong>
        </p>
        {children?.(state)}
        <Feedback state={state} />
        <div className="row">
          <button className="button danger-solid" disabled={pending}>
            {pending ? "Un momento…" : confirm}
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={() => setOpen(false)}
          >
            Volver
          </button>
        </div>
      </div>
    </form>
  );
}
