import { FormEvent, useState } from "react";
import { errorText, json } from "./api";
import { Llavero, Retrato } from "./Objetos";

type Enter = (token: string) => void;

export function Acceso(props: {
  enter: Enter;
  token?: string;
  start?: "login" | "register";
  done?: () => void;
  /** Atiende un usuario de demostración; con null sigue el ingreso normal. */
  shortcut?: (username: string, password: string) => Promise<void> | null;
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
      const demo = creating ? null : props.shortcut?.(username, password);
      if (demo) return await demo;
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
          De 3 a 40 letras sin tilde, números o guion bajo. Se verá en el ranking.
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

/** Muestra para la portada: una sola versión no calza con las demás. */
const HUESPEDES = [
  {
    pieza: "204",
    nombre: "Elena Rojas",
    dice: "A las 22:00 estaba en el salón de té con Tomás. No nos movimos hasta la alarma.",
    respuesta: "Tomás confirma lo que dice Elena. Compara las otras versiones.",
  },
  {
    pieza: "211",
    nombre: "Tomás Vidal",
    dice: "Tomaba té con Elena. Desde la ventana se ve la terraza: a oscuras y sin nadie.",
    respuesta: "Elena confirma dónde estaba Tomás. Fíjate en lo que él vio.",
  },
  {
    pieza: "305",
    nombre: "Rafael Montt",
    dice: "Tocaba el piano en el bar. Olga me pidió tres veces la misma canción.",
    respuesta: "Olga lo escuchaba a esa hora. Compara las otras versiones.",
  },
  {
    pieza: "317",
    nombre: "Nicolás Ferrer",
    dice: "Su llave no volvió al tablero. Lo encontraron a las 22:10.",
    respuesta: "",
  },
  {
    pieza: "402",
    nombre: "Olga Krauss",
    dice: "Estaba en el bar oyendo a Rafael. Nunca toca bien lo que le pido.",
    respuesta: "Rafael la recuerda muy bien. Compara las otras versiones.",
  },
  {
    pieza: "408",
    nombre: "Bruno Leiva",
    dice: "Salí a la terraza a tomar aire. Estuve ahí desde las 21:50.",
    respuesta:
      "Sí. Tomás vio la terraza a oscuras y vacía: Bruno no estaba ahí. Ahora falta saber si lo hizo.",
  },
];
const MIENTE = "408";
const VICTIMA = "317";

export function Portada({ enter }: { enter: Enter }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pieza, setPieza] = useState(VICTIMA);
  const [juicio, setJuicio] = useState("");
  const h = HUESPEDES.find((x) => x.pieza === pieza)!;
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
    <div className="portada">
      <h1>Alguien del Hotel Ónix miente</h1>
      <p className="bajada">
        A las 22:00 una tarjeta abrió la puerta equivocada. Diez minutos después había un
        cuerpo. Toma las llaves y escucha qué dice cada huésped.
      </p>
      <div className="tablero" role="group" aria-label="Llaves del hotel">
        {HUESPEDES.map((x) => (
          <button
            key={x.pieza}
            className={x.pieza === VICTIMA ? "gancho sin-llave" : "gancho"}
            aria-pressed={x.pieza === pieza}
            onClick={() => {
              setPieza(x.pieza);
              setJuicio("");
            }}
          >
            <Llavero>{x.pieza}</Llavero>
            <span>{x.nombre}</span>
          </button>
        ))}
      </div>
      <div className="mostrador">
        <div className="testimonio">
          <div className="arco">
            <Retrato nombre={h.nombre} />
          </div>
          <div aria-live="polite">
            <h2>
              {h.nombre}, habitación {h.pieza}
            </h2>
            <p>{pieza === VICTIMA ? h.dice : `«${h.dice}»`}</p>
            {juicio === pieza && (
              <p className={pieza === MIENTE ? "acierto" : "desacierto"}>{h.respuesta}</p>
            )}
          </div>
          {pieza !== VICTIMA && juicio !== pieza && (
            <button className="boton suave" onClick={() => setJuicio(pieza)}>
              Creo que miente
            </button>
          )}
        </div>
        <div className="entrar">
          <p>
            En un caso completo tienes 25 preguntas y tres pruebas para saber quién fue.
          </p>
          <button className="boton grande" disabled={busy} onClick={guest}>
            {busy ? "Abriendo el hotel…" : "Jugar como invitado"}
          </button>
          <a href="#/ingresar">Ver usuarios e ingresar</a>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="ayuda">
            Sin registro ni datos personales. Tus casos quedan en este navegador por 30
            días.
          </p>
        </div>
      </div>
    </div>
  );
}
