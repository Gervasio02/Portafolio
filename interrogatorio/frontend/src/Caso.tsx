import {
  FormEvent,
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiError, call, Clue, errorText, Fact, Game, Suspect, Topic } from "./api";
import { Llavero, Objeto, Retrato } from "./Objetos";
import { hechosJugador, JUGADOR, Lugar, pasoActual } from "./pasos";
import { guiaJugador, Recado, useGuia } from "./Recado";

const QUESTIONS: { topic: Topic; label: string; text: string }[] = [
  { topic: "coartada", label: "Dónde estaba", text: "¿Dónde estaba a las 22:00?" },
  { topic: "testigo", label: "Qué vio", text: "¿Vio algo o a alguien esa noche?" },
  { topic: "victima", label: "La víctima", text: "¿Cómo se llevaba con la víctima?" },
  { topic: "tarjeta", label: "Su tarjeta", text: "¿De qué color era su tarjeta?" },
  { topic: "mano", label: "Su mano", text: "¿Con qué mano escribe?" },
  { topic: "calzado", label: "Sus zapatos", text: "¿Qué zapatos llevaba?" },
];
const TRAITS: { topic: Topic; label: string }[] = [
  { topic: "tarjeta", label: "Tarjeta" },
  { topic: "mano", label: "Mano" },
  { topic: "calzado", label: "Calzado" },
];

type Props = {
  game: Game;
  setGame: (g: Game) => void;
  reload: () => Promise<void>;
  token: string;
  fail: (e: unknown) => string;
};

export function Caso({ game, setGame, reload, token, fail }: Props) {
  const c = game.case;
  const [who, setWho] = useState(
    () => game.history.at(-1)?.suspect_id ?? c.suspects[0].id,
  );
  const [view, setView] = useState<"sala" | "cuaderno">("sala");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Respuestas que no gastan pregunta: se muestran, pero no quedan en el acta.
  const [aside, setAside] = useState<{ who: number; q: string; a: string } | null>(null);
  const [news, setNews] = useState("");
  const [held, setHeld] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const person = c.suspects.find((s) => s.id === who)!;
  const legacy = c.version === 1;
  const said = game.history.filter((h) => h.suspect_id === who);
  const out = game.remaining === 0;
  const facts = useBoard(game);
  const claims = facts(person, "coartada");
  const clue = c.clues.find((x) => x.id === held);
  const missing = c.physical_total - c.clues.filter((x) => x.kind === "fisica").length;

  const { jugador } = useGuia();
  const guided = jugador.estado === "activa" && jugador.caso === game.id && !legacy;
  const step = guided ? pasoActual(JUGADOR, hechosJugador(game, jugador)) : -1;
  const current = JUGADOR[step];
  /** El recado aparece en la mitad de la mesa donde se hace el paso. */
  const note = (place: Lugar) => {
    if (!current) return null;
    if (current.lugar === place)
      return (
        <Recado
          pasos={JUGADOR}
          indice={step}
          listo={() => guiaJugador({ comparo: true })}
          cerrar={() => guiaJugador({ estado: "pausada" })}
        />
      );
    const there = current.lugar === "libreta" ? "cuaderno" : "sala";
    return (
      <p className="recado desvio">
        El recado que sigue está en {there === "sala" ? "la sala" : "la libreta"}.{" "}
        <button
          onClick={() => {
            setView(there);
            scrollTo(0, 0);
          }}
        >
          {there === "sala" ? "Ir a interrogar" : "Abrir la libreta"}
        </button>
      </p>
    );
  };

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [who, said.length, aside, view]);

  async function ask(text: string, topic: Topic | null, clue: Clue | null) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNews("");
    setAside(null);
    try {
      const r = await call(`/games/${game.id}/question`, token, "POST", {
        suspect_id: who,
        message: text,
        topic,
        clue_id: clue?.id ?? null,
      });
      const [answer, end] = (await r.text())
        .split("\n\n")
        .filter(Boolean)
        .map((x) => JSON.parse(x.slice(6)));
      if (!answer.charged) setAside({ who, q: text, a: answer.text });
      else {
        const found = end.new_clues.length;
        await reload();
        if (found) {
          setNews("Hay una prueba nueva sobre la mesa.");
        }
      }
      setMessage("");
    } catch (e) {
      setError(fail(e));
      if (e instanceof ApiError && e.status === 409) void reload();
    } finally {
      setBusy(false);
    }
  }
  const write = (e: FormEvent) => {
    e.preventDefault();
    if (message.trim()) void ask(message.trim(), null, null);
  };
  const isDone = (topic: Topic) =>
    said.some(
      (h) =>
        h.topic === topic &&
        (h.clue_id === null || h.facts?.some((f) => f.suspect_id === who)),
    );
  const shown = (clue: Clue) => said.some((h) => h.clue_id === clue.id);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>{c.title}</h1>
          <p>{c.summary}</p>
        </div>
        <div className="fichas">
          <p className="restantes">
            <strong>{game.remaining}</strong>{" "}
            <span>
              {game.remaining === 1 ? "pregunta disponible" : "preguntas disponibles"}
            </span>
          </p>
          <div className="talonario" aria-hidden="true">
            {Array.from({ length: game.remaining + game.questions }, (_, i) => (
              <i key={i} className={i < game.questions ? "usada" : ""} />
            ))}
          </div>
        </div>
      </div>
      <p role="status" className="oculto">
        {current && `Guía, paso ${step + 1} de ${JUGADOR.length}: ${current.titulo}`}
      </p>
      {legacy && (
        <p className="aviso">
          Abriste este caso con las reglas anteriores: escribe tus preguntas y acusa
          cuando quieras.
        </p>
      )}

      <div className="llaves" role="group" aria-label="Personas del caso">
        {c.suspects.map((s) => (
          <button
            key={s.id}
            className="llave"
            aria-pressed={s.id === who}
            onClick={() => {
              setWho(s.id);
              setView("sala");
              setError("");
              setNews("");
            }}
          >
            <Llavero>{s.room}</Llavero>
            <span className="nombre">
              <strong>{s.name}</strong>
              <span>{s.role}</span>
              {game.discarded.includes(s.id) && <em>Fuera de sospecha</em>}
            </span>
          </button>
        ))}
      </div>

      <div className="pestanas vistas" role="group" aria-label="Vista">
        <button aria-pressed={view === "sala"} onClick={() => setView("sala")}>
          Interrogar
        </button>
        <button
          aria-pressed={view === "cuaderno"}
          onClick={() => {
            setView("cuaderno");
          }}
        >
          Libreta
        </button>
      </div>

      <div className="mesa" data-vista={view} data-paso={current?.id}>
        <section className="sala" aria-labelledby="persona">
          <div className="persona">
            <div className="arco">
              <Retrato nombre={person.name} />
            </div>
            <div>
              <h2 id="persona">{person.name}</h2>
              <p>
                {person.role}, habitación {person.room}. Carácter: {person.personality}.
              </p>
              {!legacy && (
                <dl className="version">
                  <dt>A las 22:00</dt>
                  <dd>
                    {claims.length ? (
                      <Celda facts={claims} topic="coartada" />
                    ) : (
                      "Todavía no le preguntas dónde estaba."
                    )}
                  </dd>
                </dl>
              )}
            </div>
          </div>
          <div
            className="acta"
            ref={log}
            role="log"
            aria-label={`Conversación con ${person.name}`}
            tabIndex={0}
          >
            {said.length === 0 && aside?.who !== who && (
              <p className="vacio">
                Todavía no conversas con esta persona. Elige un tema o muéstrale una
                prueba.
              </p>
            )}
            {said.map((h, i) => {
              const clue = c.clues.find((x) => x.id === h.clue_id);
              return (
                <div key={i} className="turno">
                  <p className="pregunta">
                    <span className="oculto">Tú: </span>
                    {h.question}
                    {clue && legacy && ` (${clue.title})`}
                  </p>
                  <p className="respuesta">
                    <span className="oculto">{person.name}: </span>
                    {h.answer}
                  </p>
                </div>
              );
            })}
            {aside?.who === who && (
              <div className="turno gratis">
                <p className="pregunta">
                  <span className="oculto">Tú: </span>
                  {aside.q}
                </p>
                <p className="respuesta">
                  <span className="oculto">{person.name}: </span>
                  {aside.a}
                </p>
                <p className="ayuda">No gastaste ninguna pregunta.</p>
              </div>
            )}
          </div>
          <p role="status" className={news ? "aviso nuevo" : "oculto"}>
            {news}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {note("sala")}
          {out ? (
            <p className="aviso">
              Usaste las 25 preguntas. Revisa la libreta y acusa a quien creas
              responsable.
            </p>
          ) : (
            <div className="controles">
              {!legacy && (
                <>
                  <h3>
                    Preguntar por <small>gasta una ficha</small>
                  </h3>
                  <div className="opciones">
                    {QUESTIONS.map((q) => (
                      <button
                        key={q.topic}
                        data-tema={q.topic}
                        disabled={busy}
                        className={isDone(q.topic) ? "hecha" : ""}
                        onClick={() => ask(q.text, q.topic, null)}
                      >
                        {q.label}
                        {isDone(q.topic) && (
                          <span className="oculto"> (ya preguntado)</span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h3>
                Pruebas sobre la mesa <small>mirarlas es gratis</small>
              </h3>
              <div className="objetos">
                {c.clues.map((x) => (
                  <button
                    key={x.id}
                    aria-pressed={held === x.id}
                    onClick={() => {
                      setHeld(held === x.id ? null : x.id);
                      if (guided) guiaJugador({ miro: true });
                    }}
                  >
                    <Objeto clue={x} />
                    <span>{x.title}</span>
                    {shown(x) && <em>Ya la vio</em>}
                  </button>
                ))}
                {Array.from({ length: missing }, (_, i) => (
                  <div key={`falta-${i}`} className="por-encontrar">
                    <Objeto clue={null} />
                    <span>Por encontrar</span>
                  </div>
                ))}
              </div>
              {clue && (
                <div className="en-mano" role="status">
                  <p>{clue.detail}</p>
                </div>
              )}
              {clue && (
                <button
                  className="boton mostrar"
                  disabled={busy}
                  onClick={() =>
                    ask(
                      `Le muestro esto: ${clue.title.toLowerCase()}. ¿Qué me dice?`,
                      null,
                      clue,
                    )
                  }
                >
                  Mostrársela a {person.name}
                </button>
              )}
              {missing > 0 && (
                <p className="ayuda">
                  {missing === 1
                    ? "Falta una prueba física. Alguien del hotel la encontró"
                    : `Faltan ${missing} pruebas físicas. Alguien del hotel las encontró`}
                  : pregunta qué vio cada persona.
                </p>
              )}
              <form onSubmit={write} className="escribir">
                <label htmlFor="pregunta">O pregunta con tus palabras</label>
                <div>
                  <input
                    id="pregunta"
                    value={message}
                    maxLength={500}
                    autoComplete="off"
                    onChange={(e) => setMessage(e.target.value)}
                  />
                  <button className="boton" disabled={busy || !message.trim()}>
                    Preguntar
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
        <Cuaderno
          game={game}
          setGame={setGame}
          token={token}
          fail={fail}
          note={note("libreta")}
          accuse={() => dialog.current?.showModal()}
        />
      </div>
      <Acusar ref_={dialog} game={game} token={token} fail={fail} reload={reload} />
    </>
  );
}

const RANK = { declarado: 0, confirmado: 1, cotejado: 2, desmentido: 2 };

/** Lo que se sabe de cada persona, según lo que ya se preguntó. */
function useBoard(game: Game) {
  return useMemo(() => {
    const board = new Map<string, Fact[]>();
    for (const f of game.history.flatMap((h) => h.facts ?? [])) {
      const key = `${f.suspect_id}/${f.topic}`;
      const list = board.get(key) ?? [];
      if (!list.some((x) => x.status === f.status)) board.set(key, [...list, f]);
    }
    return (s: Suspect, t: Topic) =>
      [...(board.get(`${s.id}/${t}`) ?? [])].sort(
        (a, b) => RANK[b.status] - RANK[a.status],
      );
  }, [game.history]);
}

function Celda({ facts, topic }: { facts: Fact[]; topic: Topic }) {
  if (!facts.length) return <span className="nada">Sin preguntar</span>;
  if (topic === "coartada")
    return (
      <>
        {facts.map((f) => (
          <span key={f.status} className={`dato ${f.status}`}>
            {f.value}
            {f.status === "confirmado" && <small>Lo confirma otra persona</small>}
            {f.status === "desmentido" && <small>Lo admitió</small>}
          </span>
        ))}
      </>
    );
  const [f] = facts;
  return (
    <span className={`dato ${f.status}`}>
      {f.value}
      <small>{f.status === "cotejado" ? "Cotejado con la prueba" : "Según dice"}</small>
    </span>
  );
}

function Cuaderno(props: {
  game: Game;
  setGame: (g: Game) => void;
  token: string;
  fail: (e: unknown) => string;
  note: ReactNode;
  accuse: () => void;
}) {
  const { game, setGame, token, fail, note, accuse } = props;
  const c = game.case;
  const facts = useBoard(game);
  const [notes, setNotes] = useState(game.notes);
  const [status, setStatus] = useState("");
  const saved = useRef(game.notes);
  const latest = useRef(notes);
  latest.current = notes;
  const url = `/games/${game.id}/notes`;

  const save = useCallback(
    async (text: string) => {
      setStatus("Guardando…");
      try {
        await call(url, token, "PUT", { notes: text });
        saved.current = text;
        setStatus("Notas guardadas.");
      } catch (e) {
        setStatus(`No se guardaron: ${fail(e)}`);
      }
    },
    [url, token, fail],
  );
  // Se guardan solas al dejar de escribir, y también al salir de la página.
  useEffect(() => {
    if (notes === saved.current) return;
    const timer = setTimeout(() => void save(notes), 900);
    return () => clearTimeout(timer);
  }, [notes, save]);
  useEffect(() => {
    const flush = () => {
      if (latest.current === saved.current) return;
      saved.current = latest.current;
      call(url, token, "PUT", { notes: latest.current }, true).catch(() => {});
    };
    addEventListener("pagehide", flush);
    return () => {
      removeEventListener("pagehide", flush);
      flush();
    };
  }, [url, token]);

  async function toggle(id: number) {
    const before = game.discarded;
    const discarded = before.includes(id)
      ? before.filter((x) => x !== id)
      : [...before, id];
    setGame({ ...game, discarded });
    try {
      await call(url, token, "PUT", { notes: latest.current, discarded });
      saved.current = latest.current;
    } catch (e) {
      setGame({ ...game, discarded: before });
      setStatus(errorText(e));
    }
  }
  const physical = c.clues.filter((x) => x.kind === "fisica");
  const left = Math.max(0, game.min_questions - game.questions);

  return (
    <section className="cuaderno hoja" aria-label="Libreta">
      {c.version > 1 && (
        <>
          <h2>Libreta del caso</h2>
          <p className="ayuda">
            Cada respuesta queda anotada aquí. Busca a quien calce con las tres pruebas.
          </p>
          {note}
          <table className="cotejo">
            <thead>
              <tr>
                <th scope="col">Persona</th>
                {TRAITS.map((t) => (
                  <th scope="col" key={t.topic}>
                    {t.label}
                  </th>
                ))}
                <th scope="col">A las 22:00</th>
              </tr>
            </thead>
            <tbody>
              <tr className="escena">
                <th scope="row">En la escena</th>
                {TRAITS.map((t) => (
                  <td key={t.topic} data-label={t.label}>
                    {physical.find((x) => x.trait === t.topic)?.value ?? "Por encontrar"}
                  </td>
                ))}
                <td data-label="A las 22:00">Entró sin que nadie lo viera</td>
              </tr>
              {c.suspects.map((s) => {
                const off = game.discarded.includes(s.id);
                return (
                  <tr key={s.id} className={off ? "descartada" : ""}>
                    <th scope="row">
                      {s.name}
                      <button className="enlace" onClick={() => toggle(s.id)}>
                        {off ? "Volver a considerar" : "Descartar"}
                        <span className="oculto"> a {s.name}</span>
                      </button>
                    </th>
                    {[
                      ...TRAITS,
                      { topic: "coartada" as Topic, label: "A las 22:00" },
                    ].map((t) => (
                      <td key={t.topic} data-label={t.label}>
                        <Celda facts={facts(s, t.topic)} topic={t.topic} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <details>
            <summary>En qué puedes confiar</summary>
            <ul>
              <li>
                Actuó una sola persona y es la única que calza con las tres pruebas.
              </li>
              <li>Todos dicen la verdad sobre lo que vieron de los demás.</li>
              <li>
                Con la prueba a la vista, nadie miente sobre su tarjeta, mano o calzado.
              </li>
              {c.difficulty !== "facil" && (
                <li>Sin verla, quien lo hizo niega uno de esos tres detalles.</li>
              )}
              <li>
                {c.difficulty === "dificil"
                  ? "Dos personas mienten sobre dónde estaban, y solo una lo hizo."
                  : "Quien miente sobre dónde estaba es quien lo hizo."}
              </li>
            </ul>
          </details>
        </>
      )}
      <details>
        <summary>Qué se sabe de esa noche</summary>
        <ul>
          {c.timeline.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
      <h2>
        <label htmlFor="notas">Tus notas</label>
      </h2>
      <textarea
        id="notas"
        rows={5}
        value={notes}
        maxLength={4000}
        onChange={(e) => {
          setNotes(e.target.value);
          setStatus("");
        }}
      />
      <p role="status" className="ayuda">
        {status || "Se guardan solas."}
      </p>
      <div className="cierre">
        <button className="boton acusar" disabled={left > 0} onClick={accuse}>
          Acusar a alguien
        </button>
        {left > 0 && (
          <p className="ayuda">
            {left === 1
              ? "Haz una pregunta más antes de acusar."
              : `Haz ${left} preguntas más antes de acusar.`}
          </p>
        )}
      </div>
    </section>
  );
}

function Acusar(props: {
  ref_: RefObject<HTMLDialogElement>;
  game: Game;

  token: string;
  fail: (e: unknown) => string;
  reload: () => Promise<void>;
}) {
  const { ref_, game, token, fail, reload } = props;
  const c = game.case;
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const target = c.suspects.find((s) => s.id === chosen);
  const facts = useBoard(game);
  const scene = c.clues.filter((x) => x.kind === "fisica");
  const physical = scene.map((x) => x.id);
  const unchecked =
    c.physical_total -
    new Set(
      game.history
        .filter((h) => h.suspect_id === chosen && physical.includes(h.clue_id ?? -1))
        .map((h) => h.clue_id),
    ).size;

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (chosen === null) return;
    setBusy(true);
    setError("");
    try {
      await call(`/games/${game.id}/accuse`, token, "POST", { suspect_id: chosen });
      ref_.current?.close();
      scrollTo(0, 0);
      await reload();
    } catch (x) {
      setError(fail(x));
      setBusy(false);
    }
  }
  return (
    <dialog ref={ref_} aria-labelledby="titulo-acusar" className="acusacion">
      <form onSubmit={confirm}>
        <h2 id="titulo-acusar">¿A quién acusas?</h2>
        <p>Es definitivo: el caso se cierra y se revela lo que pasó.</p>
        <fieldset className="elegir">
          <legend className="oculto">Persona acusada</legend>
          {c.suspects.map((s) => (
            <label key={s.id}>
              <input
                type="radio"
                name="acusada"
                required
                checked={chosen === s.id}
                onChange={() => setChosen(s.id)}
              />
              <Retrato nombre={s.name} />
              <span>
                <strong>{s.name}</strong> {s.role}
              </span>
            </label>
          ))}
        </fieldset>
        {target && c.version > 1 && (
          <div className="parte">
            <h3>Lo que tienes sobre {target.name}</h3>
            <table>
              <thead>
                <tr>
                  <th scope="col">Detalle</th>
                  <th scope="col">En la escena</th>
                  <th scope="col">En tu libreta</th>
                </tr>
              </thead>
              <tbody>
                {TRAITS.map((t) => (
                  <tr key={t.topic}>
                    <th scope="row">{t.label}</th>
                    <td data-label="En la escena">
                      {scene.find((x) => x.trait === t.topic)?.value ?? "Por encontrar"}
                    </td>
                    <td data-label="En tu libreta">
                      <Celda facts={facts(target, t.topic)} topic={t.topic} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p role="status" className="ayuda">
          {target && c.version > 1
            ? unchecked === 0
              ? `Cotejaste las tres pruebas con ${target.name}: no pierdes puntos por eso.`
              : `Te ${unchecked === 1 ? "falta 1 prueba" : `faltan ${unchecked} pruebas`} por cotejar con ${target.name}. Aunque aciertes, pierdes ${unchecked * 15} puntos.`
            : ""}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="fila">
          <button className="boton acusar" disabled={busy || chosen === null}>
            {target ? `Acusar a ${target.name}` : "Elige a una persona"}
          </button>
          <button
            type="button"
            className="boton suave"
            onClick={() => ref_.current?.close()}
          >
            Seguir investigando
          </button>
        </div>
      </form>
    </dialog>
  );
}
