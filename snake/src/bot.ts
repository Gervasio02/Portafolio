// Jugador automático: datos de ejemplo, pruebas y la partida inventada de la
// revisión de práctica.
import {
  createGame,
  opposite,
  SIZE,
  tick,
  type Direction,
  type Game,
  type Mode,
  type Move,
} from "./engine";

const all: Direction[] = ["up", "right", "down", "left"];

function reach(game: Game, direction: Direction) {
  const next = tick(game, direction);
  const moved =
    next.over && !next.won && !next.timeUp ? null : next.snake[0];
  if (!moved || (next.grace > 0 && next.snake === game.snake)) return Infinity;
  const dx = Math.abs(moved.x - game.food.x);
  const dy = Math.abs(moved.y - game.food.y);
  return game.mode === "wrap"
    ? Math.min(dx, SIZE - dx) + Math.min(dy, SIZE - dy)
    : dx + dy;
}

/**
 * Juega hasta llegar a `goal` puntos y después busca chocar.
 * `clumsiness` (0 a 1) es la probabilidad de dar un rodeo en cada paso.
 */
export function playBot(
  mode: Mode,
  seed: number,
  goal: number,
  clumsiness = 0,
) {
  let game = createGame(mode, seed);
  let noise = seed;
  const chance = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    return noise / 2 ** 32;
  };
  const moves: Move[] = [];
  while (!game.over && game.tick < 25_000) {
    let choice: Direction;
    if (game.score >= goal && mode !== "timed")
      choice =
        mode === "classic"
          ? game.direction
          : all[(all.indexOf(game.direction) + 1) % 4];
    else {
      const options = all
        .filter((d) => !opposite(game.direction, d))
        .map((d) => ({ d, cost: reach(game, d) }))
        .filter((o) => o.cost < Infinity)
        .sort((a, b) => a.cost - b.cost);
      const detour = options.length > 1 && chance() < clumsiness;
      choice = options[detour ? 1 : 0]?.d ?? game.direction;
    }
    if (choice !== game.direction)
      moves.push({ tick: game.tick, direction: choice });
    game = tick(game, choice);
  }
  return {
    mode,
    seed,
    ticks: game.tick,
    score: game.score,
    moves,
    duration: game.elapsed,
  };
}
