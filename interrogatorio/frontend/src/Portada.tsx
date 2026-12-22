import { FormEvent, useState } from "react";
import { errorText, json } from "./api";

type Enter = (token: string) => void;

export function Acceso(props: {
  enter: Enter;
  token?: string;
  start?: "login" | "register";
  done?: () => void;
}) {
  const [kind, setKind] = useState(props.start ?? "login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const creating = kind === "register";
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await json<{ token: string }>(
        `/auth/${kind}`,
        props.token,
        "POST",
        { username, password },
      );
      props.enter(token);
      props.done?.();
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="acceso" onSubmit={send}>
      <h2>{creating ? "Crear cuenta" : "Entrar a mi cuenta"}</h2>
      <label>
        Usuario
        <input
          required
          minLength={3}
          maxLength={40}
          pattern="[a-zA-Z0-9_]+"
          title="Letras sin tilde, números o guion bajo"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          aria-describedby={creating ? "ayuda-usuario" : undefined}
          onChange={(e) => setUsername(e.target.value)}
        />
      </label>
      {creating && (
        <p className="ayuda" id="ayuda-usuario">
          De 3 a 40 letras sin tilde, números o guion bajo. Se verá en el
          ranking.
        </p>
      )}
      <label>
        Contraseña
        <input
          required
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete={creating ? "new-password" : "current-password"}
          value={password}
          aria-describedby={creating ? "ayuda-clave" : undefined}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {creating && (
        <p className="ayuda" id="ayuda-clave">
          Mínimo 8 caracteres. No hay forma de recuperarla: guárdala bien.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="boton" disabled={busy}>
        {busy ? "Un momento…" : creating ? "Crear cuenta" : "Entrar"}
      </button>
      <button
        type="button"
        className="enlace"
        onClick={() => {
          setKind(creating ? "login" : "register");
          setError("");
        }}
      >
        {creating ? "Ya tengo cuenta" : "Quiero crear una cuenta"}
      </button>
    </form>
  );
}

const ROOMS = ["204", "211", "305", "317", "402", "408"];

export function Portada({ enter }: { enter: Enter }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function guest() {
    setBusy(true);
    setError("");
    try {
      enter((await json<{ token: string }>("/auth/guest", "", "POST")).token);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <>
      <section className="portada">
        <div>
          <h1>Alguien del Hotel Ónix miente</h1>
          <p className="bajada">
            A las 22:00 una tarjeta abrió la puerta equivocada. Diez minutos
            después había un cuerpo. Tienes 25 preguntas y tres pruebas para
            descubrir quién fue.
          </p>
          <div className="fila">
            <button className="boton grande" disabled={busy} onClick={guest}>
              {busy ? "Abriendo el hotel…" : "Jugar como invitado"}
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="ayuda">
            Sin registro ni datos personales. Tus casos quedan asociados a este
            navegador por 30 días.
          </p>
        </div>
        <div className="tablero" aria-hidden="true">
          {ROOMS.map((r) => (
            <span key={r} className={r === "317" ? "gancho vacio" : "gancho"}>
              <i>{r}</i>
            </span>
          ))}
        </div>
      </section>
      <section className="hoja explicacion">
        <div>
          <h2>Cómo se resuelve un caso</h2>
          <ol className="pasos">
            <li>
              <strong>Mira las pruebas.</strong> El color de una tarjeta, la mano
              con que alguien escribe y una pisada. Ninguna trae un nombre.
            </li>
            <li>
              <strong>Interroga.</strong> Pregunta dónde estaban, qué vieron y
              cómo se llevaban con la víctima.
            </li>
            <li>
              <strong>Coteja.</strong> Muestra una prueba a alguien y tendrá que
              decir la verdad sobre ese detalle.
            </li>
            <li>
              <strong>Acusa.</strong> Solo una persona calza con las tres
              pruebas. Si culpas a otra, el caso se cierra con 0 puntos.
            </li>
          </ol>
        </div>
        <Acceso enter={enter} />
      </section>
    </>
  );
}
