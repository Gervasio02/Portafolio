import { FormEvent, useCallback, useEffect, useState } from "react";
import { errorText, GameSummary, json, Level, LEVELS } from "./api";
import { go, openCase } from "./App";
import { Acceso } from "./Portada";

type Theme = { slug: string; title: string; summary: string };
const ABOUT: Record<Level, string> = {
  facil: "3 personas. Tienes las tres pruebas desde el inicio y nadie miente sobre ellas.",
  medio:
    "4 personas. Falta una prueba por encontrar y quien lo hizo niega un detalle.",
  dificil:
    "5 personas. Faltan dos pruebas y alguien inocente también miente sobre dónde estaba.",
};

export function Recepcion(props: {
  token: string;
  user: string | null;
  fail: (e: unknown) => string;
}) {
  const { token, user, fail } = props;
  const [level, setLevel] = useState<Level>("facil");
  const [theme, setTheme] = useState("");
  const [code, setCode] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setListError("");
    try {
      setGames(await json<GameSummary[]>("/games", token));
    } catch (e) {
      setListError(fail(e));
    }
  }, [token, fail]);
  useEffect(() => {
    void load();
    // Si falla, queda solo «Cualquiera» y se puede jugar igual.
    json<Theme[]>("/cases")
      .then(setThemes)
      .catch(() => {});
  }, [load]);

  async function open(body: object) {
    setBusy(true);
    setError("");
    try {
      await openCase(token, body);
    } catch (e) {
      setError(fail(e));
      setBusy(false);
    }
  }
  const start = (e: FormEvent) => {
    e.preventDefault();
    void open({ difficulty: level, expediente: theme || null });
  };
  const repeat = (e: FormEvent) => {
    e.preventDefault();
    void open({ code: code.trim().toLowerCase() });
  };
  const summary = themes.find((t) => t.slug === theme)?.summary;

  return (
    <>
      <h1 className="titulo">{user ? `Casos de ${user}` : "Tus casos"}</h1>
      {error && (
        <p className="aviso error" role="alert">
          {error}
        </p>
      )}
      <div className="recepcion">
        <section className="hoja">
          <h2>Abrir un caso nuevo</h2>
          <form onSubmit={start}>
            <fieldset className="niveles">
              <legend>Dificultad</legend>
              {(Object.keys(LEVELS) as Level[]).map((l) => (
                <label key={l}>
                  <input
                    type="radio"
                    name="nivel"
                    checked={level === l}
                    onChange={() => setLevel(l)}
                  />
                  <span>
                    <strong>{LEVELS[l]}</strong>
                    {ABOUT[l]}
                  </span>
                </label>
              ))}
            </fieldset>
            <label>
              Expediente
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="">Cualquiera, al azar</option>
                {themes.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            {summary && <p className="ayuda">{summary}</p>}
            <button className="boton" disabled={busy}>
              {busy ? "Preparando el caso…" : "Abrir caso"}
            </button>
          </form>
          <details>
            <summary>Tengo el código de un caso</summary>
            <form onSubmit={repeat}>
              <label>
                Código
                <input
                  required
                  placeholder="silencio-medio-48213"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <p className="ayuda">
                Aparece al cerrar un caso. Sirve para que otra persona resuelva el
                mismo; no suma al ranking.
              </p>
              <button className="boton suave" disabled={busy}>
                Abrir ese caso
              </button>
            </form>
          </details>
        </section>
        <section className="mios">
          <h2>Casos que ya abriste</h2>
          {listError ? (
            <div role="alert">
              <p>{listError}</p>
              <button className="boton suave" onClick={load}>
                Reintentar
              </button>
            </div>
          ) : !games ? (
            <p role="status">Buscando tus casos…</p>
          ) : games.length === 0 ? (
            <p>
              Todavía no hay ninguno. Empieza por uno fácil: se resuelve en unas
              diez preguntas.
            </p>
          ) : (
            <ul>
              {games.map((g) => (
                <li key={g.id}>
                  <a href={`#/caso/${g.id}`}>
                    <strong>{g.title}</strong>
                    <span>
                      {LEVELS[g.difficulty]}.{" "}
                      {!g.finished
                        ? g.remaining === 1
                          ? "Queda 1 pregunta"
                          : `Quedan ${g.remaining} preguntas`
                        : g.score
                          ? `Resuelto con ${g.score} puntos`
                          : "Cerrado sin resolver"}
                    </span>
                    <em>{g.finished ? "Ver resolución" : "Continuar"}</em>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {!user && games && games.length > 0 && (
            <p className="ayuda">
              Juegas como invitado. <a href="#/cuenta">Crea una cuenta</a> para
              abrir estos casos desde otro equipo y entrar al ranking.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

export function Cuenta(props: { token: string; enter: (t: string) => void }) {
  return (
    <section className="hoja angosta">
      <h1>Guarda tus casos en una cuenta</h1>
      <p>
        Todo lo que jugaste como invitado pasa a la cuenta, incluidos los casos
        abiertos.
      </p>
      <Acceso {...props} start="register" done={() => go("")} />
    </section>
  );
}

type Row = { player: string; score: number; difficulty: Level };

export function Ranking() {
  const [level, setLevel] = useState<Level>("facil");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setRows(null);
    setError("");
    json<Row[]>(`/ranking?difficulty=${level}`)
      .then((r) => current && setRows(r))
      .catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [level]);
  return (
    <section className="hoja angosta">
      <h1>Ranking</h1>
      <p>El mejor resultado de cada cuenta en casos abiertos sin código.</p>
      <div className="pestanas" role="group" aria-label="Dificultad">
        {(Object.keys(LEVELS) as Level[]).map((l) => (
          <button key={l} aria-pressed={level === l} onClick={() => setLevel(l)}>
            {LEVELS[l]}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        <p role="status">Cargando resultados…</p>
      ) : rows.length === 0 ? (
        <p>
          Nadie ha resuelto un caso {LEVELS[level].toLowerCase()} con su cuenta.
          El primer puesto está libre.
        </p>
      ) : (
        <ol className="ranking">
          {rows.map((r) => (
            <li key={r.player}>
              <span>{r.player}</span>
              <strong>{r.score}</strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
