import {
  createGame,
  tick,
  opposite,
  SIZE,
  type Game,
  type Mode,
  type Move,
} from "../src/engine";

export type Verification =
  | { valid: false; reason: string }
  | { valid: true; duration: number; flags: Flag[] };

/** Señales que mandan una partida a revisión. No la rechazan por sí solas. */
export type Flag = "ruta_casi_perfecta" | "puntaje_extraordinario";

const MIN_FOODS = 15;
const PERFECT_ROUTE = 0.95;
const EXTRAORDINARY_SCORE = 1500;

const reject = (reason: string): Verification => ({ valid: false, reason });

/** Pasos mínimos entre la cabeza y la comida, sin contar el cuerpo. */
function distance(game: Game): number {
  const dx = Math.abs(game.snake[0].x - game.food.x);
  const dy = Math.abs(game.snake[0].y - game.food.y);
  return game.mode === "wrap"
    ? Math.min(dx, SIZE - dx) + Math.min(dy, SIZE - dy)
    : dx + dy;
}

/** Vuelve a jugar la partida paso a paso y compara el resultado. */
export function verifyReplay(data: {
  mode: Mode;
  seed: number;
  ticks: number;
  moves: Move[];
  score: number;
}): Verification {
  let game = createGame(data.mode, data.seed);
  let index = 0;
  let foods = 0;
  let shortest = 0;
  let walked = 0;
  let target = distance(game);
  let since = 0;

  for (let n = 0; n < data.ticks; n++) {
    if (game.over) return reject("Hay movimientos después del final.");
    let direction = game.direction;
    const move = data.moves[index];
    if (move?.tick === n) {
      if (
        move.direction === game.direction ||
        opposite(game.direction, move.direction)
      )
        return reject("Hay un giro imposible.");
      direction = move.direction;
      index++;
    }
    const next = tick(game, direction);
    since++;
    if (next.score > game.score) {
      foods++;
      shortest += target;
      walked += since;
      target = distance(next);
      since = 0;
    }
    game = next;
  }

  if (index !== data.moves.length)
    return reject("La secuencia de movimientos no calza.");
  if (!game.over) return reject("La partida no llegó a su final.");
  if (game.score !== data.score)
    return reject("El puntaje no coincide con los movimientos.");

  const flags: Flag[] = [];
  // Una persona da rodeos; un programa suele ir siempre por el camino mínimo.
  if (foods >= MIN_FOODS && shortest / walked >= PERFECT_ROUTE)
    flags.push("ruta_casi_perfecta");
  if (game.score >= EXTRAORDINARY_SCORE) flags.push("puntaje_extraordinario");
  return { valid: true, duration: game.elapsed, flags };
}
