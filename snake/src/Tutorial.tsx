import { useCallback, useEffect, useRef, useState } from "react";
import { KEYS, Pad, SwipeBoard } from "./BoardControls";
import { Tail } from "./Drawings";
import type { Direction } from "./engine";
import { createRenderer, type Pop } from "./render";
import { playBump, playFood } from "./sound";
import { read, write } from "./storage";
import {
  advance,
  isDone,
  lessonInterval,
  skipStep,
  startLesson,
  steer,
  STEPS,
  togglePause,
  type Lesson,
  type StepId,
} from "./lesson";
import { useSharpCanvas } from "./useSharpCanvas";

const KEY = "snake-guia-jugador";
const savedStep = () => Number(read(KEY)) || 0;
export const tutorialDone = () => savedStep() >= STEPS.length;
export const tutorialStarted = () => savedStep() > 0 && !tutorialDone();

const TEXT: Record<StepId, { title: string; how: string; why: string }> = {
  girar: {
    title: "Gira tres veces",
    how: "Hacia arriba, hacia un lado y otra vez.",
    why: "La culebra nunca se detiene sola: solo decides hacia dónde va.",
  },
  murta: {
    title: "Come la murta",
    how: "Es la fruta roja con corona. Pasa por encima.",
    why: "Vale 10 puntos y te alarga un tramo. Mientras más larga, menos espacio te queda.",
  },
  espino: {
    title: "Ahora, la flor de espino",
    how: "Es el pompón amarillo con puntas claras.",
    why: "Vale 30 puntos, lo mismo que tres murtas.",
  },
  boldo: {
    title: "Prueba el boldo",
    how: "Son dos hojas verdes en una ramita.",
    why: "Vale 10 puntos y te hace ir más lento por 30 pasos: sirve cuando ya vas rápido.",
  },
  cerco: {
    title: "Come junto al cerco y sal",
    how: "Llega a la murta del borde y gira antes de tocar las ramas.",
    why: "En Clásico y Contrarreloj, tocar el cerco termina la partida.",
  },
  pausar: {
    title: "Pausa y vuelve",
    how: "Pausa con la barra espaciadora o el botón, y después sigue.",
    why: "Al volver a una partida real, una cuenta de 3 te da tiempo de ubicarte.",
  },
};
const NOTE: Record<Lesson["note"], string> = {
  "": "",
  choque: "Eso era el cerco: en una partida se acababa. Prueba otra vez.",
  cola: "Te cruzaste con tu propia cola. Prueba otra vez.",
  atras: "No puede darse vuelta en el lugar: gira primero hacia un lado.",
  pausa: "En pausa. Presiona Seguir cuando quieras volver.",
};

export function Tutorial({
  muted,
  onPlay,
}: {
  muted: boolean;
  onPlay: () => void;
}) {
  const [lesson, setLesson] = useState<Lesson>(() =>
    startLesson(tutorialDone() ? 0 : savedStep()),
  );
  const current = useRef(lesson);
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<ReturnType<typeof createRenderer> | null>(null);
  const pop = useRef<Pop | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const paint = useCallback((progress = 1) => {
    if (!canvas.current) return;
    draw.current ??= createRenderer(canvas.current);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { previous, game } = current.current;
    draw.current(
      previous,
      game,
      still ? 1 : progress,
      still ? null : pop.current,
      still ? 1000 : performance.now(),
    );
  }, []);
  useSharpCanvas(canvas, paint);

  const update = useCallback(
    (next: Lesson) => {
      const before = current.current;
      if (next === before) return;
      current.current = next;
      if (next.step !== before.step) write(KEY, String(next.step));
      setLesson(next);
      if (next.waiting || next.paused || isDone(next)) paint();
    },
    [paint],
  );
  const onSteer = useCallback(
    (direction: Direction) => update(steer(current.current, direction)),
    [update],
  );
  const onPause = useCallback(
    () => update(togglePause(current.current)),
    [update],
  );

  const done = isDone(lesson);
  const running = !lesson.waiting && !lesson.paused && !done;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = 0;
    let wait = 0;
    const loop = (now: number) => {
      wait += Math.min(now - (last || now), 100);
      last = now;
      const pace = lessonInterval(current.current);
      if (wait >= pace) {
        wait -= pace;
        const before = current.current;
        const after = advance(before);
        if (after.game.score > before.game.score) {
          pop.current = { ...before.game.food, at: now };
          if (!mutedRef.current) playFood(before.game.food.kind);
        } else if (after.note && !mutedRef.current) playBump();
        update(after);
        if (after.waiting || isDone(after)) return;
      }
      paint(wait / pace);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running, paint, update]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      const key = event.key.toLowerCase();
      const direction = KEYS[key];
      if (isDone(current.current)) return;
      if (direction) {
        event.preventDefault();
        onSteer(direction);
      } else if (
        !event.repeat &&
        ((event.code === "Space" && !target.closest?.("button, a")) ||
          key === "p" ||
          key === "escape")
      ) {
        event.preventDefault();
        onPause();
      }
    };
    const onBlur = () => {
      const now = current.current;
      if (!now.waiting && !now.paused) onPause();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [onSteer, onPause]);

  // En pantallas chicas la explicación puede haber quedado fuera de la vista.
  // En las más bajas se parte desde el letrero, para que quepan los botones.
  useEffect(() => {
    title.current
      ?.closest(".sign")
      ?.scrollIntoView({ block: innerHeight < 700 ? "start" : "nearest" });
  }, [lesson.step]);
  // Al terminar, el foco pasa al cierre: los controles ya no están.
  useEffect(() => {
    if (done) title.current?.focus();
  }, [done]);

  const step = STEPS[lesson.step];
  const text = step ? TEXT[step] : null;
  return (
    <div className={`lesson ${done ? "" : "is-active"}`}>
      <section className="field" aria-label="Terreno de práctica">
        <SwipeBoard
          active={!done && !lesson.paused}
          className={lesson.paused ? "is-dim" : ""}
          onSteer={onSteer}
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label="Terreno de práctica con cerco"
          />
        </SwipeBoard>
        {!done && <Pad onSteer={onSteer} />}
      </section>
      <section className="sign lesson-text" aria-label="Lección">
        <p className="lesson-count">
          {done ? "Lección completa" : `Paso ${lesson.step + 1} de ${STEPS.length}`}
        </p>
        <Tail ratio={lesson.step / STEPS.length} />
        <div aria-live="polite">
          <h2 ref={title} tabIndex={-1}>
            {text?.title ?? "Ya sabes moverte en el matorral"}
          </h2>
          <p>
            <b>
              {text?.how ??
                "Falta conocer el piñón: te salva de un choque, si giras antes de 8 pasos."}
            </b>
          </p>
          <p className="lesson-note">
            {NOTE[lesson.note] ||
              (lesson.waiting && !done
                ? "La culebra espera a que elijas hacia dónde partir."
                : "")}
          </p>
        </div>
      </section>
      <section className="sign lesson-more" aria-label="Por qué importa">
        <p aria-live="polite">
          {text?.why ??
            "Lo que hiciste aquí no suma puntos ni aparece en el ranking."}
        </p>
        <div className="sign-actions">
          {done ? (
            <>
              <button className="button go" onClick={onPlay}>
                Jugar de verdad
              </button>
              <button className="link" onClick={() => update(startLesson())}>
                Repetir la lección
              </button>
            </>
          ) : (
            <>
              <button
                className={`button ${step === "pausar" ? "is-pointed" : ""}`}
                onClick={onPause}
              >
                {lesson.paused ? "Seguir" : "Pausar"}
              </button>
              <button
                className="link"
                onClick={() => update(skipStep(current.current))}
              >
                Saltar este paso
              </button>
              <button className="link" onClick={onPlay}>
                Salir a jugar
              </button>
            </>
          )}
        </div>
        {!done && (
          <>
            <p className="keys">Gira con las flechas o con W, A, S y D.</p>
            <p className="touch">Desliza el dedo o usa los botones.</p>
          </>
        )}
      </section>
    </div>
  );
}
