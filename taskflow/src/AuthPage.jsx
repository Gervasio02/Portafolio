import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { PerfilesDemo, perfilDe } from "./perfiles.jsx";
import { EnlacePortafolio, Logo } from "./ui.jsx";

export function AuthPage({
  pendingInvitation,
  signIn,
  demo,
  notice,
  initialMode = "login",
  onBack,
}) {
  const [mode, setMode] = useState(initialMode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  const login = mode === "login";
  const conPerfiles = login && !pendingInvitation && Boolean(demo);
  return (
    <main className={conPerfiles ? "ingreso con-equipo" : "ingreso"}>
      <div className="auth-top">
        <Logo />
        {onBack && (
          <button className="button ghost" onClick={onBack}>
            <ArrowLeft size={17} /> Volver a la portada
          </button>
        )}
        <EnlacePortafolio />
      </div>
      <h1>
        {!login
          ? "Crea tu cuenta"
          : conPerfiles
            ? "¿Quién llega a la pizarra?"
            : "Ingresa a tus tableros"}
      </h1>
      {!conPerfiles && (
        <p className="ingreso-intro">
          {pendingInvitation
            ? "Te invitaron a un tablero. Usa el mismo correo que recibió la invitación."
            : login
              ? "Verás primero lo que está atrasado y lo que vence esta semana."
              : "Podrás crear tableros e invitar a tu equipo con un enlace."}
        </p>
      )}
      {notice && !error && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {conPerfiles && (
        <PerfilesDemo ocupado={busy} entrar={(rol) => run(() => demo(rol))} />
      )}
      <section className="hoja" aria-labelledby="hoja-titulo">
        <h2 id="hoja-titulo" className={conPerfiles ? "" : "sr-only"}>
          {login ? "Con tu propia cuenta" : "Tus datos"}
        </h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const fields = Object.fromEntries(
              new FormData(event.currentTarget),
            );
            const perfil = conPerfiles && perfilDe(fields);
            void run(() => (perfil ? demo(perfil.rol) : signIn(mode, fields)));
          }}
        >
          {!login && (
            <label>
              Nombre
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
              />
            </label>
          )}
          <label>
            Correo
            <input
              name="email"
              type="email"
              placeholder="nombre@empresa.cl"
              autoComplete="email"
              required
            />
          </label>
          <div className="password-field">
            <label>
              Contraseña
              <input
                name="password"
                type={visible ? "text" : "password"}
                placeholder={login ? undefined : "Al menos 8 caracteres"}
                autoComplete={login ? "current-password" : "new-password"}
                minLength={login ? undefined : 8}
                required
              />
            </label>
            <button
              type="button"
              className="link"
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? "Ocultar" : "Mostrar"}
            </button>
          </div>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "Un momento…" : login ? "Iniciar sesión" : "Crear cuenta"}
          </button>
        </form>
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            setMode(login ? "register" : "login");
            setError("");
          }}
        >
          {login ? "Crear una cuenta" : "Ya tengo una cuenta"}
        </button>
        {login && (
          <p className="hint">
            ¿Olvidaste tu contraseña? Pide una temporal a quien administra
            TaskFlow.
          </p>
        )}
      </section>
    </main>
  );
}
