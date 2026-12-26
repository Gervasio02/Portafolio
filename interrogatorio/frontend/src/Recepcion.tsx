import { FormEvent, useCallback, useEffect, useState } from "react";
import { errorText, GameSummary, json, Level, LEVELS } from "./api";
import { go, openCase } from "./App";
import { demoShortcut } from "./Ingresar";
import { Acceso } from "./Portada";
import { guiaJugador, Papel, useGuia } from "./Recado";

type Theme = { slug: string; title: string; summary: string };
const NIVELES: { level: Level; personas: number; faltan: number; nota: string }[] = [
  {
    level: "facil",
    personas: 3,
    faltan: 0,
    nota: "Tres personas y las tres pruebas a la vista. Nadie miente sobre ellas.",
  },
  {
    level: "medio",
    personas: 4,
    faltan: 1,
    nota: "Cuatro personas y una prueba por encontrar. Quien lo hizo niega un detalle.",
  },
  {
    level: "dificil",
    personas: 5,
    faltan: 2,
    nota: "Cinco personas y dos pruebas por encontrar. Alguien inocente también miente.",
  },
];

export function Recepcion(props: {
  token: string;
  user: string | null;
  fail: (e: unknown) => string;
}) {
  const { token, user, fail } = props;
  const { jugador } = useGuia();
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
  // Pedido por número: el servidor no lo cuenta para el ranking.
  async function practice() {
    setBusy(true);
    setError("");
    try {
      const seed = Math.floor(Math.random() * 2147483647);
      const caso = await openCase(token, { difficulty: "facil", seed });
      guiaJugador({ estado: "activa", caso, miro: false, comparo: false });
    } catch (e) {
      setError(fail(e));
      setBusy(false);
    }
  }
  const repeat = (e: FormEvent) => {
    e.preventDefault();
    void open({ code: code.trim().toLowerCase() });
  };
  const chosen = themes.find((t) => t.slug === theme);
  // El casillero siempre se ve completo: los espacios sin usar también cuentan.
  const libres = games ? (games.length ? (3 - (games.length % 3)) % 3 : 3) : 0;

  return (
    <>
      <div className="llegada">
        <h1 className="titulo">{user ? `Casillero de ${user}` : "Tu casillero"}</h1>
        {error && (
          <p className="aviso error" role="alert">
            {error}
          </p>
        )}
        {!jugador.estado && (
          <Papel titulo="¿Es tu primera noche aquí?">
            <p>
              Te guiamos en un caso de práctica, paso a paso hasta la acusación. No suma
              al ranking: si te equivocas, no cuenta.
            </p>
            <div className="recado-botones">
              <button disabled={busy} onClick={practice}>
                Abrir el caso de práctica
              </button>
              <button
                className="recado-cerrar"
                onClick={() => guiaJugador({ estado: "pausada" })}
              >
                Ahora no
              </button>
            </div>
          </Papel>
        )}
      </div>
      <section className="nuevos" aria-labelledby="t-nuevos">
        <div className="carpeta">
          <h2 id="t-nuevos">Abrir un caso nuevo</h2>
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
          <p>
            {chosen?.summary ??
              "El conserje elige una de las historias del hotel. Después toma la llave de la dificultad que quieras."}
          </p>
          <ul className="leyenda" aria-hidden="true">
            <li>
              <span className="cuenta-personas">
                <i />
              </span>
              Persona por interrogar
            </li>
            <li>
              <span className="cuenta-pruebas">
                <i />
              </span>
              Prueba a la vista
            </li>
            <li>
              <span className="cuenta-pruebas">
                <i className="falta" />
              </span>
              Prueba por encontrar
            </li>
          </ul>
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
                Aparece al cerrar un caso. Sirve para que otra persona resuelva el mismo;
                no suma al ranking.
              </p>
              <button className="boton suave" disabled={busy}>
                Abrir ese caso
              </button>
            </form>
          </details>
        </div>
        <ul className="llaves-nuevas">
          {NIVELES.map((n) => (
            <li key={n.level}>
              <div className="placa" aria-hidden="true">
                <strong>{LEVELS[n.level]}</strong>
                <span className="cuenta-personas">
                  {Array.from({ length: n.personas }, (_, i) => (
                    <i key={i} />
                  ))}
                </span>
                <span className="cuenta-pruebas">
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={i >= 3 - n.faltan ? "falta" : ""} />
                  ))}
                </span>
              </div>
              <h3 className="oculto">{LEVELS[n.level]}</h3>
              <p>{n.nota}</p>
              <button
                className="boton"
                disabled={busy}
                onClick={() => open({ difficulty: n.level, expediente: theme || null })}
              >
                Abrir caso {LEVELS[n.level].toLowerCase()}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="mios" aria-labelledby="t-mios">
        <h2 id="t-mios">Casos que ya abriste</h2>
        {listError ? (
          <div role="alert">
            <p>{listError}</p>
            <button className="boton suave" onClick={load}>
              Reintentar
            </button>
          </div>
        ) : !games ? (
          <p role="status">Buscando tus casos…</p>
        ) : (
          <>
            {games.length === 0 && (
              <p>Todavía no hay ninguno: cada caso que abras quedará en un espacio.</p>
            )}
            <ul className="casillero">
              {games.map((g) => (
                <li key={g.id}>
                  <a
                    href={`#/caso/${g.id}`}
                    className={g.finished ? "sobre cerrado" : "sobre"}
                  >
                    <strong>{g.title}</strong>
                    <span>
                      {LEVELS[g.difficulty]}
                      {g.id === jugador.caso && ", de práctica"}
                    </span>
                    <span>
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
              {Array.from({ length: libres }, (_, i) => (
                <li key={`libre-${i}`} className="libre" aria-hidden="true" />
              ))}
            </ul>
            {!user && games.length > 0 && (
              <p className="ayuda">
                Juegas como invitado. <a href="#/cuenta">Crea una cuenta</a> para abrir
                estos casos desde otro equipo y entrar al ranking.
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}

export function Cuenta(props: { token: string; enter: (t: string) => void }) {
  return (
    <section className="hoja angosta">
      <h1>Guarda tus casos en una cuenta</h1>
      <p>
        Todo lo que jugaste como invitado pasa a la cuenta, incluidos los casos abiertos.
      </p>
      <Acceso {...props} start="register" done={() => go("")} shortcut={demoShortcut} />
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
    <section className="huespedes">
      <h1>Libro de huéspedes ilustres</h1>
      <p>El mejor resultado de cada cuenta en casos abiertos sin código.</p>
      <div className="pestanas" role="group" aria-label="Dificultad">
        {(Object.keys(LEVELS) as Level[]).map((l) => (
          <button key={l} aria-pressed={level === l} onClick={() => setLevel(l)}>
            {LEVELS[l]}
          </button>
        ))}
      </div>
      <div className="libro abierto">
        {error ? (
          <p role="alert">{error}</p>
        ) : !rows ? (
          <p role="status">Abriendo el libro…</p>
        ) : (
          <>
            {rows.length === 0 && (
              <p>
                Nadie ha resuelto un caso {LEVELS[level].toLowerCase()} con su cuenta. El
                primer renglón está libre.
              </p>
            )}
            <ol className="ranking">
              {rows.map((r, i) => (
                <li key={r.player}>
                  <span className="puesto" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="firma">{r.player}</span>
                  <strong>{r.score} puntos</strong>
                </li>
              ))}
              {Array.from({ length: Math.max(0, 10 - rows.length) }, (_, i) => (
                <li key={`libre-${i}`} className="libre" aria-hidden="true">
                  <span className="puesto">{rows.length + i + 1}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  );
}
