// Motor del juego. Lo usan el navegador (para jugar y reproducir partidas) y el
// servidor (para verificarlas), así que debe ser determinista: la misma semilla
// y los mismos giros producen siempre el mismo resultado.

export type Direction = "up" | "down" | "left" | "right";
export type Mode = "classic" | "wrap" | "timed";
export type Point = { x: number; y: number };
export type FoodKind = "normal" | "gold" | "slow" | "shield";
export type Food = Point & { kind: FoodKind };
export type Move = { tick: number; direction: Direction };

/**
 * Versión de las reglas. Las partidas guardadas recuerdan con cuál se jugaron
 * para poder reproducirlas igual aunque el juego cambie.
 *  1: reglas originales.
 *  2: el escudo da unos pasos para reaccionar y el tiempo de Contrarreloj lo
 *     lleva el motor (antes lo medía el navegador y no siempre coincidía).
 */
export type Rules = 1 | 2;
export const CURRENT_RULES: Rules = 2;

export type Game = {
  snake: Point[];
  direction: Direction;
  food: Food;
  score: number;
  tick: number;
  seed: number;
  mode: Mode;
  rules: Rules;
  over: boolean;
  won: boolean;
  timeUp: boolean;
  shield: boolean;
  /** Pasos que quedan para salir del choque que absorbió el escudo. */
  grace: number;
  slow: number;
  /** Tiempo de juego en milisegundos: la suma de los intervalos de cada paso. */
  elapsed: number;
};

export const SIZE = 20;
export const TIME_LIMIT = 60_000;
export const SHIELD_GRACE = 8;
export const SLOW_TICKS = 30;

const vectors: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const opposite = (a: Direction, b: Direction) =>
  vectors[a].x + vectors[b].x === 0 && vectors[a].y + vectors[b].y === 0;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function random(seed: number): number {
  let x = seed >>> 0 || 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

const specials: FoodKind[] = ["gold", "slow", "shield"];

function spawn(
  snake: Point[],
  seed: number,
): { food: Food; seed: number } | null {
  const taken = new Set(snake.map((p) => p.y * SIZE + p.x));
  const free: Point[] = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (!taken.has(y * SIZE + x)) free.push({ x, y });
  if (!free.length) return null;
  const next = random(seed);
  const roll = random(next);
  return {
    food: {
      ...free[next % free.length],
      kind: roll % 10 < 3 ? specials[roll % 3] : "normal",
    },
    seed: roll,
  };
}

export function createGame(
  mode: Mode,
  seed: number,
  rules: Rules = CURRENT_RULES,
): Game {
  const snake = [
    { x: 9, y: 10 },
    { x: 8, y: 10 },
    { x: 7, y: 10 },
  ];
  const spawned = spawn(snake, seed)!;
  return {
    snake,
    direction: "right",
    food: spawned.food,
    score: 0,
    tick: 0,
    seed: spawned.seed,
    mode,
    rules,
    over: false,
    won: false,
    timeUp: false,
    shield: false,
    grace: 0,
    slow: 0,
    elapsed: 0,
  };
}

/** Milisegundos que dura el próximo paso. */
export function interval(game: Pick<Game, "score" | "slow">): number {
  return (
    Math.max(65, 160 - Math.floor(game.score / 50) * 10) *
    (game.slow ? 1.5 : 1)
  );
}

export function tick(game: Game, requested: Direction = game.direction): Game {
  if (game.over) return game;
  const next = advance(game, requested);
  next.elapsed = game.elapsed + interval(game);
  if (
    next.rules >= 2 &&
    next.mode === "timed" &&
    !next.over &&
    next.elapsed + interval(next) > TIME_LIMIT
  ) {
    next.over = true;
    next.timeUp = true;
  }
  return next;
}

function advance(game: Game, requested: Direction): Game {
  const direction = opposite(game.direction, requested)
    ? game.direction
    : requested;
  const v = vectors[direction];
  let head = { x: game.snake[0].x + v.x, y: game.snake[0].y + v.y };
  if (game.mode === "wrap")
    head = { x: (head.x + SIZE) % SIZE, y: (head.y + SIZE) % SIZE };
  const eats = same(head, game.food);
  const body = eats ? game.snake : game.snake.slice(0, -1);
  const wall =
    head.x < 0 || head.y < 0 || head.x >= SIZE || head.y >= SIZE;
  let slow = Math.max(0, game.slow - 1);

  if (wall || body.some((p) => same(p, head))) {
    if (game.rules === 1)
      return {
        ...game,
        direction,
        tick: game.tick + 1,
        over: !game.shield,
        shield: false,
        slow,
      };
    // El escudo detiene a la serpiente contra el obstáculo y deja unos pasos
    // para girar. Conserva la dirección anterior: si no, el giro siguiente
    // podría apuntar contra el propio cuello.
    const saved = game.shield || game.grace > 0;
    return {
      ...game,
      tick: game.tick + 1,
      over: !saved,
      shield: false,
      grace: game.shield ? SHIELD_GRACE : Math.max(0, game.grace - 1),
      slow,
    };
  }

  const snake = [head, ...body];
  let { score, shield, food, seed } = game;
  let won = false;
  if (eats) {
    score += food.kind === "gold" ? 30 : 10;
    if (food.kind === "shield") shield = true;
    if (food.kind === "slow") slow = SLOW_TICKS;
    const spawned = spawn(snake, seed);
    if (spawned) {
      food = spawned.food;
      seed = spawned.seed;
    } else won = true;
  }
  return {
    ...game,
    snake,
    direction,
    food,
    seed,
    score,
    shield,
    slow,
    grace: 0,
    tick: game.tick + 1,
    won,
    over: won,
  };
}
