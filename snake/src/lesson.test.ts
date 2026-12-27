import { describe, expect, it } from "vitest";
import { opposite, type Direction } from "./engine";
import { REVIEW_STEPS, SUSPECT, practice, turnOf } from "./revision";
import {
  advance,
  isDone,
  skipStep,
  startLesson,
  steer,
  STEPS,
  togglePause,
  type Lesson,
} from "./lesson";

const all: Direction[] = ["up", "right", "down", "left"];
/** Juega como alguien que va directo a la fruta sin chocar. */
function walk(lesson: Lesson, until: (l: Lesson) => boolean, limit = 200) {
  for (let i = 0; i < limit && !until(lesson); i++) {
    const { snake, food, direction } = lesson.game;
    const best = all
      .filter((d) => !opposite(direction, d))
      .map((d) => {
        const after = advance({ ...lesson, waiting: false, queue: [d] });
        const [head] = after.game.snake;
        return {
          d,
          cost:
            after.note !== "" ||
            (head.x === snake[0].x && head.y === snake[0].y)
              ? 999
              : Math.abs(head.x - food.x) + Math.abs(head.y - food.y),
        };
      })
      .sort((a, b) => a.cost - b.cost)[0].d;
    lesson = advance(steer(lesson, best));
  }
  return lesson;
}

describe("tutorial jugable", () => {
  it("se completa haciendo cada acción, en orden", () => {
    let lesson = startLesson();
    for (const direction of ["up", "right", "down"] as Direction[])
      lesson = advance(steer(lesson, direction));
    expect(STEPS[lesson.step]).toBe("murta");
    expect(lesson.game.food.kind).toBe("normal");
    lesson = walk(lesson, (l) => STEPS[l.step] === "espino");
    expect(lesson.game.food.kind).toBe("gold");
    lesson = walk(lesson, (l) => STEPS[l.step] === "boldo");
    expect(lesson.game.food.kind).toBe("slow");
    lesson = walk(lesson, (l) => STEPS[l.step] === "cerco");
    expect(lesson.game.slow).toBeGreaterThan(0);
    const { x, y } = lesson.game.food;
    expect(Math.min(x, y, 19 - x, 19 - y)).toBe(0);
    lesson = walk(lesson, (l) => STEPS[l.step] === "pausar");
    expect(STEPS[lesson.step]).toBe("pausar");
    lesson = togglePause(lesson);
    expect(isDone(lesson)).toBe(false);
    expect(isDone(togglePause(lesson))).toBe(true);
  });
  it("espera quieta hasta el primer giro", () => {
    const lesson = startLesson();
    expect(advance(lesson)).toBe(lesson);
    expect(steer(lesson, "left")).toMatchObject({
      waiting: true,
      note: "atras",
    });
    expect(advance(steer(lesson, "right")).game.tick).toBe(1);
  });
  it("al chocar repite el mismo paso en vez de terminar", () => {
    let lesson = steer(startLesson(4), "right");
    for (let i = 0; i < 12; i++) lesson = advance(lesson);
    expect(lesson).toMatchObject({ step: 4, note: "choque", waiting: true });
    expect(lesson.game.over).toBe(false);
  });
  it("retoma donde quedó y deja saltar pasos hasta el final", () => {
    expect(startLesson(3).step).toBe(3);
    expect(startLesson(99).step).toBe(STEPS.length - 1);
    let lesson = startLesson();
    for (const _ of STEPS) lesson = skipStep(lesson);
    expect(isDone(lesson)).toBe(true);
    expect(skipStep(lesson)).toBe(lesson);
  });
  it("siempre deja la fruta en un lugar libre", () => {
    for (const seedStep of [1, 2, 3, 4]) {
      const { snake, food } = startLesson(seedStep).game;
      expect(snake.some((p) => p.x === food.x && p.y === food.y)).toBe(false);
    }
  });
});

describe("revisión de práctica", () => {
  it("la sospechosa va casi siempre por el camino más corto", () => {
    const { games, replay, route } = practice();
    const suspect = games.find((game) => game.id === SUSPECT)!;
    expect(replay.score).toBeGreaterThanOrEqual(150);
    expect(suspect.score).toBe(replay.score);
    expect(route.shortest / route.walked).toBeGreaterThanOrEqual(0.95);
    expect(REVIEW_STEPS.length).toBeGreaterThanOrEqual(4);
  });
  it("ordena por señal y no por puntaje", () => {
    const base = {
      reviewedAt: null,
      hiddenAt: null,
      player: { blocked: false },
    };
    const turn = (flags: string[], more = {}) =>
      turnOf({ ...base, flags, ...more });
    expect(turn(["ruta_casi_perfecta"])).toBe("primero");
    expect(turn(["puntaje_extraordinario"])).toBe("despues");
    expect(turn([])).toBe("sin_senales");
    expect(turn(["ruta_casi_perfecta"], { reviewedAt: "x" })).toBe("resueltas");
    expect(turn([], { hiddenAt: "x" })).toBe("resueltas");
  });
});
