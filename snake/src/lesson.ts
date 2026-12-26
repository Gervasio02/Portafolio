// Lecciones de la guía jugable. Usa el motor real, pero en un terreno de
// práctica: no pide pase, no suma puntos y nunca llega al servidor.
import {
  createGame,
  interval,
  opposite,
  SIZE,
  tick,
  type Direction,
  type FoodKind,
  type Game,
  type Point,
} from "./engine";

export type StepId =
  | "girar"
  | "murta"
  | "espino"
  | "boldo"
  | "cerco"
  | "pausar";
export const STEPS: StepId[] = [
  "girar",
  "murta",
  "espino",
  "boldo",
  "cerco",
  "pausar",
];

export type Lesson = {
  /** Índice en STEPS; al terminar vale STEPS.length. */
  step: number;
  game: Game;
  previous: Game;
  queue: Direction[];
  /** La serpiente espera quieta hasta el primer giro, para poder leer. */
  waiting: boolean;
  paused: boolean;
  turns: number;
  /** Pasos a salvo después de comer junto al cerco. */
  safe: number;
  note: "" | "choque" | "cola" | "atras" | "pausa";
};

const FOOD: Partial<Record<StepId, FoodKind>> = {
  espino: "gold",
  boldo: "slow",
};
/** Un poco más lento que una partida real. */
export const lessonInterval = (lesson: Lesson) => interval(lesson.game) * 1.2;
export const isDone = (lesson: Lesson) => lesson.step >= STEPS.length;

const VECTOR: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Busca un lugar cercano que obligue a girar; en el cerco, pegado al borde. */
function place(game: Game, step: StepId): Game {
  const head = game.snake[0];
  const ahead = VECTOR[game.direction];
  const onEdge = step === "cerco";
  let best: { point: Point; cost: number } | null = null;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const border = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
      if (onEdge ? border !== 0 : border < 3) continue;
      // Las esquinas serían una trampa para quien recién aprende.
      if (onEdge && (x < 4 || x > 15) && (y < 4 || y > 15)) continue;
      const dx = x - head.x;
      const dy = y - head.y;
      const forward = dx * ahead.x + dy * ahead.y;
      const aside = Math.abs(dx * ahead.y) + Math.abs(dy * ahead.x);
      if (forward < 1 || aside < 2) continue;
      if (game.snake.some((p) => p.x === x && p.y === y)) continue;
      const cost = Math.abs(forward + aside - 7);
      if (!best || cost < best.cost) best = { point: { x, y }, cost };
    }
  // De espaldas al terreno no queda nada adelante: sirve el centro.
  const point =
    best?.point ??
    (onEdge
      ? { x: 10, y: head.y < 10 ? 19 : 0 }
      : { x: head.x < 10 ? 14 : 5, y: head.y < 10 ? 14 : 5 });
  return { ...game, food: { ...point, kind: FOOD[step] ?? "normal" } };
}

function enter(step: number, from: Game): Lesson {
  const game = step < STEPS.length ? place(from, STEPS[step]) : from;
  return {
    step,
    game,
    previous: game,
    queue: [],
    waiting: true,
    paused: false,
    turns: 0,
    safe: 0,
    note: "",
  };
}

/** Empieza, o retoma en el paso donde quedó. */
export const startLesson = (step = 0): Lesson =>
  enter(Math.min(Math.max(0, step), STEPS.length - 1), createGame("classic", 7));

export const skipStep = (lesson: Lesson): Lesson =>
  isDone(lesson) ? lesson : enter(lesson.step + 1, lesson.game);

export function steer(lesson: Lesson, direction: Direction): Lesson {
  if (isDone(lesson) || lesson.paused) return lesson;
  const last = lesson.queue.at(-1) ?? lesson.game.direction;
  if (opposite(last, direction)) return { ...lesson, note: "atras" };
  const awake = { ...lesson, waiting: false, note: "" as const };
  if (last === direction || lesson.queue.length >= 2) return awake;
  return { ...awake, queue: [...lesson.queue, direction] };
}

export function togglePause(lesson: Lesson): Lesson {
  if (isDone(lesson)) return lesson;
  if (!lesson.paused) return { ...lesson, paused: true, note: "pausa" };
  if (STEPS[lesson.step] === "pausar")
    return enter(STEPS.length, lesson.game);
  return { ...lesson, paused: false, note: "" };
}

export function advance(lesson: Lesson): Lesson {
  if (isDone(lesson) || lesson.waiting || lesson.paused) return lesson;
  const step = STEPS[lesson.step];
  const [wanted, ...queue] = lesson.queue;
  const before = lesson.game;
  let game = tick(before, wanted ?? before.direction);
  if (game.over) {
    // En una partida terminaría aquí; en la práctica se vuelve al medio.
    const head = before.snake[0];
    const v = VECTOR[game.direction];
    const x = head.x + v.x;
    const y = head.y + v.y;
    const wall = x < 0 || y < 0 || x >= SIZE || y >= SIZE;
    return {
      ...enter(lesson.step, createGame("classic", 7)),
      note: wall ? "choque" : "cola",
    };
  }
  const ate = game.score > before.score;
  if (ate && (step === "murta" || step === "espino" || step === "boldo"))
    return { ...enter(lesson.step + 1, game), previous: before };
  if (ate) game = place(game, step === "cerco" ? "murta" : step);

  const turns = lesson.turns + (game.direction !== before.direction ? 1 : 0);
  const safe =
    step === "cerco" && (ate || lesson.safe > 0) ? lesson.safe + 1 : 0;
  if ((step === "girar" && turns >= 3) || safe > 3)
    return { ...enter(lesson.step + 1, game), previous: before };
  return { ...lesson, game, previous: before, queue, turns, safe };
}
