import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { ReplayData } from "./api";
import { Tail } from "./Drawings";
import { createGame, interval, tick } from "./engine";
import { Speeds } from "./Play";
import { MODE_LABEL } from "./progress";
import { createRenderer } from "./render";
import { FLAGS, practice, REVIEW_STEPS, SUSPECT, type ReviewStep } from "./revision";
import { read, write } from "./storage";
import { useSharpCanvas } from "./useSharpCanvas";

const KEY = "snake-guia-moderador";
export const practiceSeen = () => read(KEY) !== null;
export const skipPractice = () => write(KEY, "cerrada");
const saved = (): ReviewStep =>
  REVIEW_STEPS.find((step) => step === read(KEY)) ?? "elegir";

const TEXT: Record<ReviewStep, { title: string; how: string; why: string }> = {
  elegir: {
    title: "Elige cuál revisar primero",
    how: "Toca «Revisar» en una de las tres partidas.",
    why: "El puntaje más alto no siempre es lo más raro. Fíjate en la señal de cada una.",
  },
  mirar: {
    title: "Mira cómo se movió",
    how: "Toca «Ver partida» y síguela hasta que coma varias frutas.",
    why: "Una persona duda, se pasa de largo y corrige. Un programa va siempre derecho a la fruta.",
  },
  ocultar: {
    title: "Ocúltala y explica por qué",
    how: "Toca «Ocultar», escribe el motivo y confirma.",
    why: "Quien juega sigue viendo su partida. El motivo queda para que otra persona pueda revisar tu decisión.",
  },
  bitacora: {
    title: "Encuéntrala en la bitácora",
    how: "Abre «Bitácora» y busca lo que acabas de hacer.",
    why: "Cada cambio queda con nombre, hora y motivo. Nadie modera a escondidas.",
  },
  devolver: {
    title: "Deshaz el cambio",
    how: "Vuelve a «Partidas» y toca «Devolver».",
    why: "Ocultar no borra. Si te equivocaste, la partida regresa al ranking tal como estaba.",
  },
  fin: {
    title: "Terminaste tu primera ronda",
    how: "Mirar la señal, ver la partida, decidir y dejar el motivo: ese es el trabajo.",
    why: "Todo esto era inventado: el ranking real no cambió.",
  },
};

/** Repetición chica dentro de la práctica. Avisa cuando ya se vio bastante. */
function ReplayBoard({
  replay,
  onSeen,
}: {
  replay: ReplayData;
  onSeen: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<ReturnType<typeof createRenderer> | null>(null);
  const [speed, setSpeed] = useState(2);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const state = useRef({
    game: createGame(replay.mode, replay.seed, replay.rules),
    previous: createGame(replay.mode, replay.seed, replay.rules),
    next: 0,
  });
  const [score, setScore] = useState(0);
  const paint = useCallback((progress = 1) => {
    if (!canvas.current) return;
    draw.current ??= createRenderer(canvas.current);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { previous, game } = state.current;
    draw.current(previous, game, still ? 1 : progress, null, 1000);
  }, []);
  useSharpCanvas(canvas, paint);
  useEffect(() => {
    let frame = 0;
    let last = 0;
    let wait = 0;
    const loop = (now: number) => {
      const now_ = state.current;
      wait += Math.min(now - (last || now), 100) * speedRef.current;
      last = now;
      while (wait >= interval(now_.game) && now_.game.tick < replay.ticks) {
        wait -= interval(now_.game);
        const move = replay.moves[now_.next];
        const turn = move?.tick === now_.game.tick;
        if (turn) now_.next++;
        now_.previous = now_.game;
        now_.game = tick(now_.game, turn ? move.direction : undefined);
        setScore(now_.game.score);
      }
      const over = now_.game.tick >= replay.ticks;
      paint(over ? 1 : wait / interval(now_.game));
      if (!over) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [replay, paint]);
  const enough = score >= 60;
  useEffect(() => {
    if (enough) onSeen();
  }, [enough, onSeen]);
  return (
    <div className="practice-replay">
      <div className="board">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Repetición inventada: la culebra va siempre directo a la fruta"
        />
      </div>
      <p>
        {score} de {replay.score} puntos{" "}
        <Speeds speed={speed} onSpeed={setSpeed} />
      </p>
    </div>
  );
}

export function PracticeReview({ onPanel }: { onPanel: () => void }) {
  const { games, replay, route } = useMemo(practice, []);
  const [step, setStep] = useState<ReviewStep>(saved);
  const [tab, setTab] = useState<"partidas" | "bitacora">("partidas");
  const [opened, setOpened] = useState(step !== "elegir");
  const [watching, setWatching] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  // Al retomar después de ocultar, el motivo ya se había escrito.
  const [hidden, setHidden] = useState(
    step === "bitacora" || step === "devolver" ? "Va siempre directo" : "",
  );
  const [note, setNote] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const index = REVIEW_STEPS.indexOf(step);
  const go = useCallback((next: ReviewStep) => {
    setStep(next);
    setNote("");
    write(KEY, next);
  }, []);
  const onSeen = useCallback(
    () => step === "mirar" && go("ocultar"),
    [step, go],
  );
  useEffect(() => {
    if (step === "fin") title.current?.focus();
  }, [step]);
  // En el teléfono el letrero queda arriba: se vuelve a él con cada novedad.
  useEffect(() => {
    title.current?.scrollIntoView({ block: "nearest" });
  }, [step, note]);

  function restart() {
    setTab("partidas");
    setOpened(false);
    setWatching(false);
    setAsking(false);
    setReason("");
    setHidden("");
    go("elegir");
  }
  function skip() {
    const next = REVIEW_STEPS[index + 1] ?? "fin";
    setAsking(false);
    if (next !== "elegir") setOpened(true);
    if (next === "bitacora") setHidden("Va siempre directo a la fruta");
    if (next === "devolver") setTab("bitacora");
    if (next === "fin") {
      setHidden("");
      setTab("partidas");
    }
    go(next);
  }
  function choose(id: string) {
    if (id === SUSPECT) {
      setOpened(true);
      if (step === "elegir") go("mirar");
    } else
      setNote(
        id === "p1"
          ? "Tiene muchos puntos, pero puede ser alguien que juega muy bien. Hay una señal más fuerte."
          : "Esa no tiene señales: puede esperar.",
      );
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 4)
      return setError("Escribe el motivo (al menos 4 letras).");
    setError("");
    setHidden(reason.trim());
    setAsking(false);
    setWatching(false);
    go("bitacora");
  }
  const point = (when: boolean) => (when ? " is-pointed" : "");
  const suspect = games.find((game) => game.id === SUSPECT)!;

  return (
    <div className="practice">
      <section className="sign lesson-text" aria-label="Lección">
        <p className="lesson-count">
          {index < 0
            ? "Ronda completa"
            : `Paso ${index + 1} de ${REVIEW_STEPS.length}`}
        </p>
        <Tail ratio={index < 0 ? 1 : index / REVIEW_STEPS.length} />
        <div aria-live="polite">
          <h2 ref={title} tabIndex={-1}>
            {TEXT[step].title}
          </h2>
          <p>
            <b>{TEXT[step].how}</b>
          </p>
          <p>{TEXT[step].why}</p>
          <p className="lesson-note">{note}</p>
        </div>
        <div className="sign-actions">
          {step === "fin" ? (
            <>
              <button className="button go" onClick={onPanel}>
                Ir al panel real
              </button>
              <button className="link" onClick={restart}>
                Repetir la práctica
              </button>
            </>
          ) : (
            <>
              <button className="link" onClick={skip}>
                Saltar este paso
              </button>
              <button className="link" onClick={onPanel}>
                Salir al panel
              </button>
            </>
          )}
        </div>
      </section>
      <section className="notebook" aria-label="Panel de práctica">
        <h2>Panel de práctica</h2>
        <p className="help">Partidas y nombres inventados.</p>
        <div className="tabs" role="group" aria-label="Sección de práctica">
          <button
            className={`tab${point(step === "devolver" && tab === "bitacora")}`}
            aria-pressed={tab === "partidas"}
            onClick={() => setTab("partidas")}
          >
            Partidas
          </button>
          <button
            className={`tab${point(step === "bitacora")}`}
            aria-pressed={tab === "bitacora"}
            onClick={() => {
              setTab("bitacora");
              if (step === "bitacora") go("devolver");
            }}
          >
            Bitácora
          </button>
        </div>
        {tab === "bitacora" ? (
          hidden ? (
            <ul className="history">
              <li>
                <span>
                  <b>Ocultó una partida</b>: {suspect.score} puntos de{" "}
                  {suspect.name}
                  <small>Tú, recién</small>
                  <small>Motivo: {hidden}</small>
                </span>
              </li>
            </ul>
          ) : (
            <p className="empty">Todavía no has hecho ningún cambio.</p>
          )
        ) : (
          <ul className="records">
            {games.map((game) => {
              const open = opened && game.id === SUSPECT;
              return (
                <li key={game.id} className={open ? "is-open" : ""}>
                  <strong>{game.score}</strong>
                  <div>
                    <b>{game.name}</b>
                    <small>{MODE_LABEL[game.mode]}</small>
                    {game.flags.map((flag) => (
                      <small className="flag" key={flag}>
                        {FLAGS[flag]}
                      </small>
                    ))}
                    {open && hidden && (
                      <small className="flag">Oculta: {hidden}</small>
                    )}
                    {open && (
                      <small>
                        Caminó {route.walked} pasos entre frutas; el mínimo
                        posible era {route.shortest}.
                      </small>
                    )}
                  </div>
                  <div className="row-actions">
                    {!open ? (
                      <button
                        className={`button small${point(step === "elegir")}`}
                        onClick={() => choose(game.id)}
                        aria-label={`Revisar la partida de ${game.name}`}
                      >
                        Revisar
                      </button>
                    ) : hidden ? (
                      <button
                        className={`button small${point(step === "devolver")}`}
                        onClick={() => {
                          setHidden("");
                          if (step === "devolver" || step === "bitacora")
                            go("fin");
                        }}
                      >
                        Devolver
                      </button>
                    ) : (
                      <>
                        <button
                          className={`button small${point(step === "mirar" && !watching)}`}
                          aria-pressed={watching}
                          onClick={() => setWatching(!watching)}
                        >
                          {watching ? "Cerrar partida" : "Ver partida"}
                        </button>
                        <button
                          className={`button small quiet${point(step === "ocultar" && !asking)}`}
                          aria-expanded={asking}
                          onClick={() => {
                            if (step === "mirar")
                              return setNote(
                                "Antes de decidir, mira cómo se movió.",
                              );
                            setAsking(!asking);
                          }}
                        >
                          Ocultar
                        </button>
                      </>
                    )}
                  </div>
                  {open && asking && (
                    <form className="practice-form" onSubmit={submit} noValidate>
                      <label htmlFor="motivo-practica">
                        Motivo (queda en la bitácora)
                      </label>
                      <input
                        id="motivo-practica"
                        autoFocus
                        value={reason}
                        maxLength={200}
                        aria-invalid={error !== ""}
                        onChange={(e) => {
                          setReason(e.target.value);
                          setError("");
                        }}
                      />
                      {error && (
                        <span className="field-error" role="alert">
                          {error}
                        </span>
                      )}
                      <button className="button small">Ocultar partida</button>
                    </form>
                  )}
                  {open && watching && !hidden && (
                    <ReplayBoard replay={replay} onSeen={onSeen} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
