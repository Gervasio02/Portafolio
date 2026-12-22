import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Direction, FoodKind, Mode } from "./engine";
import { Fruit } from "./Fruit";
import { MODE_LABEL, MODES, type DailyChallenge } from "./progress";
import type { GameControl } from "./useGame";
import type { SaveState } from "./main";

const RULES: Record<Mode, { short: string; long: string }> = {
  classic: {
    short: "Con cerco",
    long: "El cerco rodea todo el terreno. Si lo chocas, se acaba.",
  },
  wrap: {
    short: "Terreno abierto",
    long: "Sal por un borde y entras por el opuesto. Solo te frena tu propia cola.",
  },
  timed: {
    short: "60 segundos, con cerco",
    long: "Junta lo que puedas en 60 segundos. El cerco también cuenta.",
  },
};
const FRUITS: { kind: FoodKind; name: string; effect: string }[] = [
  { kind: "normal", name: "Murta", effect: "10 puntos" },
  { kind: "gold", name: "Flor de espino", effect: "30 puntos" },
  {
    kind: "slow",
    name: "Hoja de boldo",
    effect: "10 puntos y vas más lento por 30 pasos",
  },
  {
    kind: "shield",
    name: "Piñón",
    effect: "10 puntos y aguantas un choque: gira antes de 8 pasos",
  },
];
const ENDING = {
  crash: "Chocaste",
  time: "Se acabó el tiempo",
  full: "¡Llenaste el terreno!",
};
const points = (score: number) => (score === 1 ? "1 punto" : `${score} puntos`);

const PAD: { direction: Direction; label: string; turn: number }[] = [
  { direction: "up", label: "Arriba", turn: 0 },
  { direction: "left", label: "Izquierda", turn: 270 },
  { direction: "down", label: "Abajo", turn: 180 },
  { direction: "right", label: "Derecha", turn: 90 },
];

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
}) {
  const { status, mode, hud, finished, watched } = game;
  const active =
    status === "playing" || status === "paused" || status === "resuming";
  const watching = status === "watching" || status === "watched";
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);

  let overlay: ReactNode = null;
  if (status === "ready" || status === "starting")
    overlay = (
      <>
        <h2>{MODE_LABEL[mode]}</h2>
        <p>{RULES[mode].long}</p>
        <button
          className="button go"
          disabled={status === "starting"}
          onClick={() => void game.start()}
        >
          {status === "starting" ? "Preparando el terreno…" : "Jugar"}
        </button>
        <p className="keys">
          Gira con las flechas o WASD. Pausa con espacio.
        </p>
        <p className="touch">Gira deslizando el dedo o con los botones.</p>
      </>
    );
  else if (status === "paused")
    overlay = (
      <>
        <h2>En pausa</h2>
        <p>Llevas {points(hud.score)}. Una cuenta de 3 te da tiempo al volver.</p>
        <button className="button go" onClick={game.resume}>
          Seguir jugando
        </button>
        <button className="link" onClick={() => game.choose(mode)}>
          Dejar esta partida
        </button>
      </>
    );
  else if (status === "over" && finished)
    overlay = (
      <>
        <h2>{ENDING[finished.ending]}</h2>
        <p className="result">{points(finished.replay.score)}</p>
        {record && <p className="record">Nueva mejor marca</p>}
        <SaveNote save={save} onRetry={onRetrySave} onAccount={onAccount} />
        <button
          className="button go"
          onClick={() => void game.start(finished.daily !== null)}
        >
          Jugar otra vez
        </button>
        <div className="overlay-links">
          <button
            className="link"
            onClick={() => game.watch(finished.replay)}
          >
            Ver repetición
          </button>
          <button className="link" onClick={() => game.choose(mode)}>
            Cambiar de modo
          </button>
        </div>
      </>
    );
  else if (status === "watched" && watched)
    overlay = (
      <>
        <h2>Fin de la repetición</h2>
        <p>
          {watched.player ?? "Tu partida"}: {points(watched.score)} en{" "}
          {MODE_LABEL[watched.mode]}.
        </p>
        <button className="button go" onClick={() => game.watch(watched)}>
          Verla de nuevo
        </button>
        <button className="link" onClick={game.stopWatching}>
          Volver a jugar
        </button>
      </>
    );

  return (
    <main
      className={`play ${active ? "is-active" : ""}`}
      hidden={hidden}
      id="jugar"
    >
      <section className="hud" aria-label="Marcador">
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
          {hud.shield && <span>Escudo listo</span>}
          {hud.grace && <span className="warn">¡Gira!</span>}
          {hud.slow > 0 && <span>Lento: {hud.slow} pasos</span>}
        </p>
      </section>

      <section className="field" aria-label="Terreno de juego">
        <div
          className="board"
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse" && status === "playing")
              swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            const from = swipe.current;
            if (!from || from.id !== e.pointerId) return;
            const dx = e.clientX - from.x;
            const dy = e.clientY - from.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
            // Gira apenas se reconoce el gesto, sin esperar a levantar el dedo.
            game.steer(
              Math.abs(dx) > Math.abs(dy)
                ? dx > 0
                  ? "right"
                  : "left"
                : dy > 0
                  ? "down"
                  : "up",
            );
            swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => (swipe.current = null)}
          onPointerCancel={() => (swipe.current = null)}
        >
          <canvas
            ref={game.canvas}
            role="img"
            aria-label={`Tablero de Snake en modo ${MODE_LABEL[watched?.mode ?? mode]}`}
          />
          {overlay && <div className="overlay">{overlay}</div>}
          {status === "resuming" && (
            <div className="count" aria-hidden="true">
              {game.countdown}
            </div>
          )}
        </div>
        {watching && watched ? (
          <div className="bar">
            <span>
              Repetición de <b>{watched.player ?? "tu partida"}</b>
            </span>
            <span className="speeds" role="group" aria-label="Velocidad">
              {[1, 2, 4].map((value) => (
                <button
                  key={value}
                  aria-pressed={game.speed === value}
                  onClick={() => game.setSpeed(value)}
                >
                  {value}×
                </button>
              ))}
            </span>
            <button className="button small" onClick={game.stopWatching}>
              Salir
            </button>
          </div>
        ) : (
          <div className="bar">
            <button
              className="button small bar-pause"
              disabled={!active || status === "resuming"}
              onClick={() =>
                status === "paused" ? game.resume() : game.pause()
              }
            >
              {status === "paused" ? "Seguir" : "Pausar"}
            </button>
            <button
              className="button small quiet"
              aria-pressed={!muted}
              onClick={onMute}
            >
              {muted ? "Sonido apagado" : "Sonido encendido"}
            </button>
          </div>
        )}
        {!watching && (
          <div className="pad" role="group" aria-label="Controles de dirección">
            {PAD.map(({ direction, label, turn }) => (
              <button
                key={direction}
                className={`pad-${direction}`}
                aria-label={label}
                onPointerDown={(e) => {
                  e.preventDefault();
                  game.steer(direction);
                }}
                // Los toques ya se atendieron arriba; esto es para el teclado.
                onClick={(e) => e.detail === 0 && game.steer(direction)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M4 16 12 7l8 9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    transform={`rotate(${turn} 12 12)`}
                  />
                </svg>
              </button>
            ))}
          </div>
        )}
      </section>

      <fieldset className="modes" disabled={active || status === "starting"}>
        <legend>Modo de juego</legend>
        <div>
          {MODES.map((item) => (
            <label key={item}>
              <input
                type="radio"
                name="modo"
                checked={mode === item}
                onChange={() => game.choose(item)}
              />
              <span>
                <b>{MODE_LABEL[item]}</b>
                <small>{RULES[item].short}</small>
              </span>
            </label>
          ))}
        </div>
        {active && (
          <p className="hint">
            Para cambiar de modo, pausa y deja esta partida.
          </p>
        )}
      </fieldset>

      <section className="extra">
        <div className="daily">
          <h2>Desafío de hoy</h2>
          <p>
            {challenge.label} Hoy la fruta sale en el mismo orden para todas las
            personas.
          </p>
          <button
            className="button"
            disabled={active || status === "starting"}
            onClick={() => void game.start(true)}
          >
            {challengeDone ? "Mejorar mi desafío" : "Jugar el desafío"}
          </button>
          {challengeDone && <p className="done">Ya lo cumpliste hoy.</p>}
        </div>
        <div className="legend">
          <h2>Qué hay en el terreno</h2>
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
        </div>
      </section>
      <Announcer game={game} />
    </main>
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
    if (hud.grace) setText("El escudo te salvó. Gira ahora.");
  }, [hud.grace]);
  return (
    <p className="sr" role="status">
      {text}
    </p>
  );
}
