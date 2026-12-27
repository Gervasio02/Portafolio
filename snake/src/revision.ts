// Revisión de práctica: tres partidas inventadas que solo existen en el
// navegador. No consulta ni cambia nada del ranking real.
import { playBot } from "./bot";
import {
  createGame,
  CURRENT_RULES,
  tick,
  type Game,
  type Mode,
} from "./engine";
import type { ReplayData } from "./api";

export const FLAGS: Record<string, string> = {
  ruta_casi_perfecta: "Fue casi siempre por el camino más corto",
  puntaje_extraordinario: "Puntaje fuera de lo común",
};

/** Qué conviene mirar antes. Se decide solo con las señales, nunca con datos. */
export type Turn = "primero" | "despues" | "sin_senales" | "resueltas";
export function turnOf(game: {
  flags: string[];
  reviewedAt: string | null;
  hiddenAt: string | null;
  player: { blocked: boolean };
}): Turn {
  if (game.hiddenAt || game.player.blocked) return "resueltas";
  if (game.flags.length === 0) return "sin_senales";
  if (game.reviewedAt) return "resueltas";
  return game.flags.includes("ruta_casi_perfecta") ? "primero" : "despues";
}

export type PracticeGame = {
  id: string;
  name: string;
  mode: Mode;
  score: number;
  flags: string[];
};
export const SUSPECT = "p2";
export type ReviewStep =
  | "elegir"
  | "mirar"
  | "ocultar"
  | "bitacora"
  | "devolver"
  | "fin";
export const REVIEW_STEPS: ReviewStep[] = [
  "elegir",
  "mirar",
  "ocultar",
  "bitacora",
  "devolver",
];

const distance = (game: Game) =>
  Math.abs(game.snake[0].x - game.food.x) +
  Math.abs(game.snake[0].y - game.food.y);

/** Pasos que dio entre fruta y fruta, contra los mínimos posibles. */
export function route(replay: ReplayData) {
  let game = createGame(replay.mode, replay.seed, replay.rules);
  let walked = 0;
  let shortest = 0;
  let since = 0;
  let target = distance(game);
  let next = 0;
  for (let n = 0; n < replay.ticks; n++) {
    const direction =
      replay.moves[next]?.tick === n
        ? replay.moves[next++].direction
        : game.direction;
    const after = tick(game, direction);
    since++;
    if (after.score > game.score) {
      walked += since;
      shortest += target;
      since = 0;
      target = distance(after);
    }
    game = after;
  }
  return { walked, shortest };
}

export function practice() {
  const { duration: _duration, ...played } = playBot("classic", 90210, 260);
  const replay: ReplayData = {
    ...played,
    rules: CURRENT_RULES,
    player: "Ejemplo Zorro",
  };
  const games: PracticeGame[] = [
    {
      id: "p1",
      name: "Ejemplo Tenca",
      mode: "wrap",
      score: 1540,
      flags: ["puntaje_extraordinario"],
    },
    {
      id: SUSPECT,
      name: "Ejemplo Zorro",
      mode: "classic",
      score: replay.score,
      flags: ["ruta_casi_perfecta"],
    },
    { id: "p3", name: "Ejemplo Degú", mode: "classic", score: 120, flags: [] },
  ];
  return { games, replay, route: route(replay) };
}
