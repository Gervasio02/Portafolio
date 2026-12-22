import { describe, expect, it } from "vitest";
import {
  createGame,
  interval,
  SHIELD_GRACE,
  SIZE,
  tick,
  TIME_LIMIT,
  type Game,
} from "./engine";

const steps = (game: Game, count: number) => {
  for (let i = 0; i < count; i++) game = tick(game);
  return game;
};
const farFood = { x: 0, y: 0, kind: "normal" as const };

describe("motor determinista", () => {
  it("reproduce el mismo resultado con la misma semilla y movimientos", () => {
    let a = createGame("classic", 42);
    let b = createGame("classic", 42);
    for (const d of ["up", "left", "down", "right"] as const) {
      a = tick(a, d);
      b = tick(b, d);
    }
    expect(a).toEqual(b);
  });
  it("termina contra una pared en modo clásico", () => {
    expect(steps(createGame("classic", 3), 11).over).toBe(true);
  });
  it("atraviesa las paredes en modo sin paredes", () => {
    const game = steps(createGame("wrap", 3), 11);
    expect(game.over).toBe(false);
    expect(game.snake[0].x).toBe(0);
  });
  it("ignora un giro opuesto", () => {
    expect(tick(createGame("classic", 3), "left").direction).toBe("right");
  });
  it("aumenta la velocidad con los puntos", () => {
    const game = createGame("classic", 3);
    expect(interval({ ...game, score: 100 })).toBeLessThan(interval(game));
  });
  it("nunca deja comida sobre la serpiente", () => {
    const snake = Array.from({ length: SIZE * SIZE - 2 }, (_, i) => ({
      x: i % SIZE,
      y: Math.floor(i / SIZE),
    }));
    const game = {
      ...createGame("classic", 5),
      snake: [{ x: 18, y: 19 }, ...snake.slice(0, -1)],
      food: { x: 19, y: 19, kind: "normal" as const },
    };
    const next = tick(game);
    expect(next.snake).not.toContainEqual({
      x: next.food.x,
      y: next.food.y,
    });
  });
});

describe("escudo", () => {
  const atWall = (rules: 1 | 2) => ({
    ...steps({ ...createGame("classic", 3, rules), food: farFood }, 10),
    shield: true,
  });
  it("da pasos para girar después de absorber el choque", () => {
    const blocked = tick(atWall(2));
    expect(blocked).toMatchObject({
      over: false,
      shield: false,
      grace: SHIELD_GRACE,
    });
    const waiting = steps(blocked, 3);
    expect(waiting.over).toBe(false);
    const free = tick(waiting, "up");
    expect(free).toMatchObject({ over: false, grace: 0, direction: "up" });
  });
  it("no detiene a la serpiente para siempre", () => {
    expect(steps(atWall(2), SHIELD_GRACE + 1).over).toBe(false);
    expect(steps(atWall(2), SHIELD_GRACE + 2).over).toBe(true);
  });
  it("conserva el comportamiento de las partidas antiguas", () => {
    expect(steps(atWall(1), 1).over).toBe(false);
    expect(steps(atWall(1), 2).over).toBe(true);
  });
});

describe("contrarreloj", () => {
  it("termina solo cuando no cabe otro paso en 60 segundos", () => {
    let game = { ...createGame("timed", 3), food: farFood };
    const loop = ["up", "left", "down", "right"] as const;
    while (!game.over) game = tick(game, loop[game.tick % 4]) as typeof game;
    expect(game.timeUp).toBe(true);
    expect(game.elapsed).toBeLessThanOrEqual(TIME_LIMIT);
    expect(game.elapsed + interval(game)).toBeGreaterThan(TIME_LIMIT);
  });
});
