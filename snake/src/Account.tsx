import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  api,
  ApiError,
  messageOf,
  useLoad,
  type Profile,
  type Session,
} from "./api";
import { achievements, MODE_LABEL } from "./progress";

export function Account({
  session,
  pendingScore,
  savedCount,
  onWatch,
}: {
  session: Session;
  /** Puntaje de la partida que se guardará al entrar, si hay una esperando. */
  pendingScore: number | null;
  savedCount: number;
  onWatch: (id: string) => Promise<void>;
}) {
  const { user } = session;
  if (!user)
    return <AccessForm session={session} pendingScore={pendingScore} />;
  if (user.role === "demo")
    return (
      <main className="page">
        <h1>Estás de visita</h1>
        <p className="lead">
          Abriste el panel de moderación en modo de solo lectura. Para guardar
          partidas necesitas una cuenta propia.
        </p>
        <button
          className="button"
          onClick={() => void session.close("Saliste de la demostración.")}
        >
          Salir de la demostración
        </button>
      </main>
    );
  return (
    <ProfileView
      key={user.id}
      session={session}
      savedCount={savedCount}
      onWatch={onWatch}
    />
  );
}

function AccessForm({
  session,
  pendingScore,
}: {
  session: Session;
  pendingScore: number | null;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  function check() {
    const value = name.trim();
    if (!value) return { message: "Escribe tu nombre.", field: "name" };
    if (creating && value.length < 3)
      return {
        message: "El nombre necesita al menos 3 caracteres.",
        field: "name",
      };
    if (creating && !/^[a-zA-Z0-9_]+$/.test(value))
      return {
        message: "Usa solo letras sin tilde, números y guion bajo.",
        field: "name",
      };
    if (!password)
      return { message: "Escribe tu contraseña.", field: "password" };
    if (creating && password.length < 8)
      return {
        message: `Le faltan ${8 - password.length} caracteres para llegar a 8.`,
        field: "password",
      };
    return null;
  }
  const fail = (problem: { message: string; field?: string }) => {
    setError(problem);
    form.current
      ?.querySelector<HTMLInputElement>(`[name="${problem.field ?? "name"}"]`)
      ?.focus();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = check();
    if (problem) return fail(problem);
    setBusy(true);
    setError(null);
    try {
      await session.open(creating ? "register" : "login", {
        name: name.trim(),
        password,
      });
    } catch (e) {
      setBusy(false);
      fail({
        message: messageOf(e),
        field:
          e instanceof ApiError
            ? (e.field ?? (e.status === 409 ? "name" : undefined))
            : undefined,
      });
    }
  }
  const errorFor = (field: string) =>
    error?.field === field ? (
      <span className="field-error" id={`${field}-error`} role="alert">
        {error.message}
      </span>
    ) : null;

  return (
    <main className="page narrow">
      <h1>{creating ? "Crea tu cuenta" : "Entra a tu cuenta"}</h1>
      <p className="lead">
        {pendingScore !== null
          ? `Tu partida de ${pendingScore} puntos está esperando: se guarda apenas entres.`
          : "Con cuenta apareces en el ranking y guardas tus partidas y logros. Para jugar no hace falta."}
      </p>
      {session.notice && (
        <p className="notice" role="status">
          {session.notice}
        </p>
      )}
      <form
        ref={form}
        className="access"
        noValidate
        onSubmit={(e) => void submit(e)}
      >
        <label htmlFor="name">Nombre</label>
        <input
          id="name"
          name="name"
          value={name}
          maxLength={24}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error?.field === "name"}
          aria-describedby={
            error?.field === "name" ? "name-error" : "name-help"
          }
          onChange={(e) => setName(e.target.value)}
        />
        {errorFor("name") ??
          (creating && (
            <span className="help" id="name-help">
              Se muestra en el ranking. De 3 a 24 letras, números o guion bajo.
            </span>
          ))}
        <label htmlFor="password">Contraseña</label>
        <div className="password">
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            value={password}
            maxLength={72}
            autoComplete={creating ? "new-password" : "current-password"}
            autoCapitalize="none"
            aria-invalid={error?.field === "password"}
            aria-describedby={
              error?.field === "password" ? "password-error" : "password-help"
            }
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? "Ocultar" : "Mostrar"}
          </button>
        </div>
        {errorFor("password") ??
          (creating && (
            <span className="help" id="password-help">
              Al menos 8 caracteres. No pedimos correo, así que no se puede
              recuperar: guárdala bien.
            </span>
          ))}
        {error && !error.field && (
          <p className="field-error" role="alert">
            {error.message}
          </p>
        )}
        <button className="button go" disabled={busy}>
          {busy ? "Un momento…" : creating ? "Crear cuenta" : "Entrar"}
        </button>
      </form>
      <p>
        {creating ? "¿Ya tienes una?" : "¿Primera vez aquí?"}{" "}
        <button
          className="link"
          onClick={() => {
            setCreating(!creating);
            setError(null);
          }}
        >
          {creating ? "Entrar a mi cuenta" : "Crear una cuenta"}
        </button>
      </p>
    </main>
  );
}

function ProfileView({
  session,
  savedCount,
  onWatch,
}: {
  session: Session;
  savedCount: number;
  onWatch: (id: string) => Promise<void>;
}) {
  const user = session.user!;
  const { data, error, reload } = useLoad(
    () => api<Profile>("/profile"),
    [savedCount],
  );
  const [removing, setRemoving] = useState(false);
  const medals = achievements(data?.modes ?? []);
  const unlocked = medals.filter((medal) => medal.unlocked).length;
  return (
    <main className="page">
      <div className="page-head">
        <h1>{user.name}</h1>
        <button className="button small" onClick={() => void session.close()}>
          Cerrar sesión
        </button>
      </div>
      {error && (
        <div className="empty" role="alert">
          <p>{error}</p>
          <button className="button" onClick={reload}>
            Volver a cargar
          </button>
        </div>
      )}
      {!data && !error && <p className="empty">Cargando tus partidas…</p>}
      {data && (
        <>
          {data.blocked && (
            <p className="notice">
              Moderación dejó tu cuenta fuera del ranking. Puedes seguir
              jugando, pero tus partidas no se guardan.
            </p>
          )}
          {data.publicName !== user.name && (
            <p className="notice">
              Moderación ocultó tu nombre. En el ranking apareces como{" "}
              <b>{data.publicName}</b>.
            </p>
          )}
          <dl className="stats">
            <div>
              <dt>Partidas</dt>
              <dd>{data.stats.played}</dd>
            </div>
            <div>
              <dt>Promedio</dt>
              <dd>{Math.round(data.stats.average)}</dd>
            </div>
            {(["classic", "wrap", "timed"] as const).map((mode) => (
              <div key={mode}>
                <dt>Mejor en {MODE_LABEL[mode]}</dt>
                <dd>
                  {data.modes.find((item) => item.mode === mode)?.best ?? "–"}
                </dd>
              </div>
            ))}
          </dl>
          <div className="columns">
            <section>
              <h2>Últimas partidas</h2>
              {data.games.length === 0 ? (
                <p className="empty">
                  Todavía no guardas partidas. Termina una con al menos una
                  fruta y aparecerá aquí.
                </p>
              ) : (
                <ul className="history">
                  {data.games.map((item) => (
                    <li key={item.id}>
                      <strong>{item.score}</strong>
                      <span>
                        {MODE_LABEL[item.mode]}
                        {item.daily && ", desafío diario"}
                        <small>
                          {new Date(item.createdAt).toLocaleString("es-CL", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </small>
                        {item.hidden && (
                          <small>Moderación la sacó del ranking</small>
                        )}
                      </span>
                      <button
                        className="button small"
                        onClick={() => void onWatch(item.id)}
                        aria-label={`Ver la partida de ${item.score} puntos`}
                      >
                        Ver
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h2>
                Logros: {unlocked} de {medals.length}
              </h2>
              <ul className="medals">
                {medals.map((medal) => (
                  <li key={medal.id} className={medal.unlocked ? "won" : ""}>
                    <b>{medal.title}</b>
                    <span>{medal.description}</span>
                    <progress
                      max={medal.target}
                      value={medal.progress}
                      aria-label={medal.title}
                    />
                    <small>
                      {medal.unlocked
                        ? "Conseguido"
                        : `${medal.progress} de ${medal.target}`}
                    </small>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          {user.role !== "admin" && (
            <button className="link danger" onClick={() => setRemoving(true)}>
              Borrar mi cuenta
            </button>
          )}
        </>
      )}
      {removing && (
        <RemoveAccount
          session={session}
          played={data?.stats.played ?? 0}
          onCancel={() => setRemoving(false)}
        />
      )}
    </main>
  );
}

function RemoveAccount({
  session,
  played,
  onCancel,
}: {
  session: Session;
  played: number;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!password) return setError("Escribe tu contraseña.");
    setBusy(true);
    try {
      await api("/profile", "DELETE", { password });
      await session.close("Tu cuenta y tus partidas se borraron.");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} onClose={onCancel} aria-labelledby="borrar">
      <form noValidate onSubmit={(e) => void remove(e)}>
        <h2 id="borrar">¿Borrar tu cuenta?</h2>
        <p>
          Se borran tu nombre, tus logros y{" "}
          {played === 1 ? "tu partida guardada" : `tus ${played} partidas`}. No
          se puede deshacer.
        </p>
        <label htmlFor="confirm">Contraseña</label>
        <input
          id="confirm"
          type="password"
          autoComplete="current-password"
          value={password}
          aria-invalid={error !== ""}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <span className="field-error" role="alert">
            {error}
          </span>
        )}
        <div className="dialog-actions">
          <button className="button danger" disabled={busy}>
            {busy ? "Borrando…" : "Borrar mi cuenta"}
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={() => dialog.current?.close()}
          >
            Conservarla
          </button>
        </div>
      </form>
    </dialog>
  );
}
