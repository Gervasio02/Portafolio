import { useState } from "react";
import { ConfirmButton, Logo, Modal } from "./ui.jsx";

export function PasswordForm({
  change,
  busy,
  submitLabel = "Cambiar contraseña",
  currentLabel = "Contraseña actual",
}) {
  const [mismatch, setMismatch] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const { repeat, ...fields } = Object.fromEntries(new FormData(form));
        if (repeat !== fields.newPassword) {
          setMismatch("Las dos contraseñas nuevas no son iguales.");
          return;
        }
        setMismatch("");
        if (await change(fields)) form.reset();
      }}
    >
      <label>
        {currentLabel}
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        Contraseña nueva
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          placeholder="Al menos 8 caracteres"
        />
      </label>
      <label>
        Repite la contraseña nueva
        <input
          name="repeat"
          type="password"
          autoComplete="new-password"
          required
        />
      </label>
      {mismatch && (
        <p className="alert" role="alert">
          {mismatch}
        </p>
      )}
      <button className="button primary" disabled={busy}>
        {submitLabel}
      </button>
    </form>
  );
}

// Primer ingreso con una contraseña temporal entregada por administración.
export function TemporaryPassword({ user, change, busy, error, logout }) {
  return (
    <main className="narrow-page">
      <Logo />
      <h1>Elige tu contraseña</h1>
      <p>
        Hola, {user.name}. Ingresaste con una contraseña temporal. Cámbiala por
        una que solo tú conozcas para entrar a tus tableros.
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <PasswordForm
        change={change}
        busy={busy}
        currentLabel="Contraseña temporal"
        submitLabel="Guardar y entrar"
      />
      <button className="button ghost" onClick={logout}>
        Cerrar sesión
      </button>
    </main>
  );
}

export function AccountDialog({
  user,
  close,
  rename,
  change,
  removeAccount,
  register,
  busy,
  error,
}) {
  const [password, setPassword] = useState("");
  return (
    <Modal title="Mi cuenta" close={close} error={error}>
      {user.demo ? (
        <div className="stack">
          <p>
            {user.readOnly
              ? "Usas la cuenta compartida de demostración, que solo permite consultar."
              : "Usas un espacio de demostración privado, con personas y datos ficticios. Se borra solo a las 24 horas de haberlo abierto."}
          </p>
          <p>
            Con una cuenta propia tus tableros se conservan y puedes invitar a
            tu equipo.
          </p>
          <button className="button primary" onClick={register}>
            Crear una cuenta
          </button>
        </div>
      ) : (
        <div className="stack">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void rename(
                Object.fromEntries(new FormData(event.currentTarget)),
              );
            }}
          >
            <label>
              Nombre
              <input
                name="name"
                defaultValue={user.name}
                autoComplete="name"
                minLength={2}
                maxLength={80}
                required
              />
            </label>
            <p className="hint">Ingresas con {user.email}.</p>
            <button className="button secondary" disabled={busy}>
              Guardar nombre
            </button>
          </form>
          <section>
            <h3>Contraseña</h3>
            <p className="hint">
              Al cambiarla se cierran tus sesiones en otros dispositivos.
            </p>
            <PasswordForm change={change} busy={busy} />
          </section>
          <section>
            <h3>Eliminar mi cuenta</h3>
            <p className="hint">
              Borra tus datos y los tableros que solo usas tú. No se puede
              deshacer.
            </p>
            <label>
              Escribe tu contraseña para habilitar el botón
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <ConfirmButton
              label="Eliminar mi cuenta"
              question="¿Eliminar tu cuenta y sus tableros para siempre?"
              confirm="Sí, eliminar"
              disabled={busy || !password}
              action={() => removeAccount(password)}
            />
          </section>
        </div>
      )}
    </Modal>
  );
}
