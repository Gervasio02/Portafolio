import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pad, SwipeBoard } from "./BoardControls";
import { Fruit, Miniature } from "./Drawings";
import type { FoodKind, Mode } from "./engine";
import { MODE_LABEL, MODES, type DailyChallenge } from "./progress";
import type { GameControl } from "./useGame";
import type { SaveState } from "./main";
import { flowerOf } from "./terrain";

const RULES: Record<Mode, { short: string; long: string }> = {
  classic: {
    short: "Con cerco",
    long: "El cerco rodea todo el terreno. Si lo chocas, se acaba.",
  },
  wrap: {
    short: "Pasto abierto",
    long: "Sal por un borde y entras por el opuesto. Solo te frena tu propia cola.",
  },
  timed: {
    short: "60 segundos",
    long: "Junta lo que puedas antes de que el sol cruce el cerco. Tienes 60 segundos.",
  },
};
const FRUITS: { kind: FoodKind; name: string; effect: string }[] = [
  { kind: "normal", name: "Murta", effect: "10 puntos" },
  { kind: "gold", name: "Flor de espino", effect: "30 puntos" },
  {
    kind: "slow",
    name: "Hoja de boldo",
    effect: "10 puntos y vas lento 30 pasos",
  },
  {
    kind: "shield",
    name: "Piñón",
    effect: "10 puntos y aguantas un choque",
  },
];
const ENDING = {
  crash: "Chocaste",
  time: "Se acabó el tiempo",
  full: "¡Llenaste el terreno!",
};
const ARTICLE: Record<string, string> = {
  añañuca: "la añañuca",
  azulillo: "el azulillo",
  huilli: "el huilli",
  "flor del soldado": "la flor del soldado",
  mariposita: "la mariposita",
};
const points = (score: number) => (score === 1 ? "1 punto" : `${score} puntos`);

export function Play({
  game,
  hidden,
  best,
  record,
  save,
  onRetrySave,
  challenge,
  challengeDone,
  muted,
  onMute,
  onAccount,
  guide,
  onGuide,
}: {
  game: GameControl;
  hidden: boolean;
  best: number;
  record: boolean;
  save: SaveState;
  onRetrySave: () => void;
  challenge: DailyChallenge;
  challengeDone: boolean;
  muted: boolean;
  onMute: () => void;
  onAccount: () => void;
  /** Cómo va la lección jugable, para ofrecerla sin insistir. */
  guide: "nueva" | "empezada" | "lista";
  onGuide: () => void;
}) {
  const { status, mode, hud, finished, watched } = game;
  const active =
    status === "playing" || status === "paused" || status === "resuming";
  const watching = status === "watching" || status === "watched";

  const flower = flowerOf(challenge.seed);
  // En pantallas bajas «Jugar» queda bajo el terreno: al partir hay que verlo
  // entero, y si no cabe junto al letrero, se vuelve arriba.
  const top = useRef<HTMLElement>(null);
  const moving =
    status === "playing" || status === "resuming" || status === "watching";
  useEffect(() => {
    if (!moving || hidden) return;
    const board = top.current!.parentElement!.querySelector(".board")!;
    const box = board.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight)
      top.current!.scrollIntoView({ block: "start" });
  }, [moving, hidden]);

  const sound = (
    <button className="link" aria-pressed={!muted} onClick={onMute}>
      {muted ? "Sonido apagado" : "Sonido encendido"}
    </button>
  );

  // Un letrero junto al terreno: nunca encima, para no tapar la culebra.
  let sign: ReactNode;
  if (status === "ready" || status === "starting")
    sign = (
      <>
        <h2>{MODE_LABEL[mode]}</h2>
        <p>{RULES[mode].long}</p>
        <div className="sign-actions">
          <button
            className="button go"
            disabled={status === "starting"}
            onClick={() => void game.start()}
          >
            {status === "starting" ? "Preparando el terreno…" : "Jugar"}
          </button>
          {sound}
          {guide !== "lista" && (
            <button className="link" onClick={onGuide}>
              {guide === "nueva"
                ? "Aprender en un minuto"
                : "Retomar la lección"}
            </button>
          )}
        </div>
        <p className="keys">Gira con las flechas o WASD. Pausa con espacio.</p>
        <p className="touch">Gira deslizando el dedo o con los botones.</p>
      </>
    );
  else if (status === "paused")
    sign = (
      <>
        <h2>En pausa</h2>
        <p>Llevas {points(hud.score)}. Una cuenta de 3 te da tiempo al volver.</p>
        <div className="sign-actions">
          <button className="button go" onClick={game.resume}>
            Seguir jugando
          </button>
          <button className="link" onClick={() => game.choose(mode)}>
            Dejar esta partida
          </button>
          {sound}
        </div>
      </>
    );
  else if (status === "over" && finished)
    sign = (
      <>
        <h2>{ENDING[finished.ending]}</h2>
        <p className="result">{points(finished.replay.score)}</p>
        {record && <p className="record">Nueva mejor marca</p>}
        <SaveNote save={save} onRetry={onRetrySave} onAccount={onAccount} />
        <div className="sign-actions">
          <button
            className="button go"
            onClick={() => void game.start(finished.daily !== null)}
          >
            Jugar otra vez
          </button>
          <button className="link" onClick={() => game.watch(finished.replay)}>
            Ver repetición
          </button>
          <button className="link" onClick={() => game.choose(mode)}>
            Cambiar de modo
          </button>
        </div>
      </>
    );
  else if (watching && watched)
    sign = (
      <>
        <h2>
          {status === "watched" ? "Fin de la repetición" : "Repetición"}
        </h2>
        <p>
          {watched.player ?? "Tu partida"}: {points(watched.score)} en{" "}
          {MODE_LABEL[watched.mode]}.
        </p>
        <div className="sign-actions">
          {status === "watched" ? (
            <button className="button go" onClick={() => game.watch(watched)}>
              Verla de nuevo
            </button>
          ) : (
            <Speeds speed={game.speed} onSpeed={game.setSpeed} />
          )}
          <button className="link" onClick={game.stopWatching}>
            {status === "watched" ? "Volver a jugar" : "Salir"}
          </button>
        </div>
      </>
    );
  else
    sign = (
      <div className="sign-actions">
        <button
          className="button"
          disabled={status === "resuming"}
          onClick={game.pause}
        >
          Pausar
        </button>
        {sound}
      </div>
    );

  return (
    <main
      className={`play ${active ? "is-active" : ""}`}
      hidden={hidden}
      id="jugar"
    >
      <h1 className="sr">Snake en el matorral chileno</h1>
      <section className="hud" aria-label="Marcador" ref={top}>
        <div className="hud-main">
          <span className="hud-label">Puntos</span>
          <strong>{hud.score}</strong>
        </div>
        <div>
          <span className="hud-label">Tu mejor marca</span>
          <strong>{Math.max(best, watching ? 0 : hud.score)}</strong>
        </div>
        {(watched?.mode ?? mode) === "timed" && (
          <div className={hud.seconds <= 10 && active ? "hurry" : ""}>
            <span className="hud-label">Segundos</span>
            <strong>{hud.seconds}</strong>
          </div>
        )}
        <p className="effects">
          {hud.shield && <span>Piñón guardado</span>}
          {hud.grace && <span className="warn">¡Gira!</span>}
          {hud.slow > 0 && <span>Lento: {hud.slow} pasos</span>}
        </p>
      </section>

      <section className="field" aria-label="Terreno de juego">
        <SwipeBoard
          active={status === "playing"}
          className={status === "paused" ? "is-dim" : ""}
          onSteer={game.steer}
        >
          <canvas
            ref={game.canvas}
            role="img"
            aria-label={`Tablero de Snake en modo ${MODE_LABEL[watched?.mode ?? mode]}`}
          />
          {status === "resuming" && (
            <div className="count" aria-hidden="true">
              {game.countdown}
            </div>
          )}
        </SwipeBoard>
        {(status === "playing" || status === "resuming") && (
          <Pad onSteer={game.steer} />
        )}
      </section>

      <section className="sign" aria-label="Partida">
        {sign}
      </section>

      <section className="terrains" aria-labelledby="terrenos">
        <h2 id="terrenos">Elige el terreno</h2>
        <fieldset className="modes" disabled={active || status === "starting"}>
          <legend className="sr">Modo de juego</legend>
          {MODES.map((item) => (
            <label key={item}>
              <input
                type="radio"
                name="modo"
                checked={mode === item}
                onChange={() => game.choose(item)}
              />
              <Miniature mode={item} />
              <span>
                <b>{MODE_LABEL[item]}</b>
                <small>{RULES[item].short}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="daily">
          <Miniature mode={challenge.mode} flower={flower} />
          <div>
            <h3>Desafío de hoy</h3>
            <p>
              {challenge.label} Floreció {ARTICLE[flower.name]} y la fruta sale
              en el mismo orden para todos.
            </p>
            {challengeDone && <p className="done">Ya lo cumpliste.</p>}
            <button
              className="button small"
              disabled={active || status === "starting"}
              onClick={() => void game.start(true)}
            >
              {challengeDone ? "Mejorar mi desafío" : "Jugar el desafío"}
            </button>
          </div>
        </div>
      </section>

      <section className="legend">
        <h2>Qué se come</h2>
        <ul>
          {FRUITS.map((fruit) => (
            <li key={fruit.kind}>
              <Fruit kind={fruit.kind} />
              <span>
                <b>{fruit.name}</b> {fruit.effect}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <Announcer game={game} />
    </main>
  );
}

export function Speeds({
  speed,
  onSpeed,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
}) {
  return (
    <span className="speeds" role="group" aria-label="Velocidad">
      {[1, 2, 4].map((value) => (
        <button
          key={value}
          aria-pressed={speed === value}
          onClick={() => onSpeed(value)}
        >
          {value}×
        </button>
      ))}
    </span>
  );
}

function SaveNote({
  save,
  onRetry,
  onAccount,
}: {
  save: SaveState;
  onRetry: () => void;
  onAccount: () => void;
}) {
  switch (save.kind) {
    case "guest":
      return (
        <p className="save">
          <button className="link" onClick={onAccount}>
            Entra o crea una cuenta
          </button>{" "}
          y esta partida se guarda.
        </p>
      );
    case "saving":
      return <p className="save">Guardando…</p>;
    case "saved":
      return <p className="save">Guardada en tu cuenta.</p>;
    case "local":
      return (
        <p className="save">
          No se guarda: el servidor no respondió al empezar.
        </p>
      );
    case "error":
      return (
        <p className="save">
          {save.message}{" "}
          {save.retry && (
            <button className="link" onClick={onRetry}>
              Reintentar
            </button>
          )}
        </p>
      );
    default:
      return null;
  }
}

/** Cuenta los cambios importantes a quien usa lector de pantalla. */
function Announcer({ game }: { game: GameControl }) {
  const { status, finished, hud } = game;
  const [text, setText] = useState("");
  useEffect(() => {
    if (status === "playing") setText("Partida en curso.");
    else if (status === "paused") setText("Partida en pausa.");
    else if (status === "over" && finished)
      setText(`${ENDING[finished.ending]}. ${points(finished.replay.score)}.`);
  }, [status, finished]);
  useEffect(() => {
    if (hud.grace) setText("El piñón te salvó. Gira ahora.");
  }, [hud.grace]);
  return (
    <p className="sr" role="status">
      {text}
    </p>
  );
}
