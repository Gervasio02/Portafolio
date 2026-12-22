import { describe, expect, it } from "vitest";
import { MODES } from "../src/progress";
import { playBot } from "./bot";
import { verifyReplay } from "./verify";

describe("verificación de partidas", () => {
  it.each(MODES)("acepta una partida real en modo %s", (mode) => {
    for (let seed = 1; seed <= 15; seed++) {
      const game = playBot(mode, seed * 101, 120, 0.2);
      expect(verifyReplay(game)).toMatchObject({
        valid: true,
        duration: game.duration,
      });
    }
  });
  it("rechaza un puntaje inventado", () => {
    const game = playBot("classic", 10, 50, 0.2);
    expect(verifyReplay({ ...game, score: game.score + 100 })).toMatchObject({
      valid: false,
      reason: expect.stringContaining("puntaje"),
    });
  });
  it("rechaza partidas cortadas antes del final", () => {
    for (const mode of MODES) {
      const game = playBot(mode, 10, 50, 0.2);
      const ticks = game.ticks - 1;
      const moves = game.moves.filter((move) => move.tick < ticks);
      expect(verifyReplay({ ...game, ticks, moves }).valid).toBe(false);
    }
  });
  it("rechaza giros imposibles, desordenados o posteriores al final", () => {
    const game = playBot("classic", 10, 50, 0.2);
    const bad = [
      [{ tick: 0, direction: "left" as const }, ...game.moves],
      [...game.moves].reverse(),
      [...game.moves, { tick: game.ticks + 5, direction: "up" as const }],
    ];
    for (const moves of bad)
      expect(verifyReplay({ ...game, moves }).valid).toBe(false);
  });
  it("marca para revisión las rutas casi perfectas y no las normales", () => {
    const flagged = (clumsiness: number) => {
      let count = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const check = verifyReplay(
          playBot("classic", seed * 977, 250, clumsiness),
        );
        if (check.valid && check.flags.includes("ruta_casi_perfecta")) count++;
      }
      return count;
    };
    expect(flagged(0)).toBeGreaterThan(15);
    expect(flagged(0.2)).toBe(0);
  });
  it("verifica una partida muy larga en poco tiempo", () => {
    const game = playBot("wrap", 5, 900, 0.1);
    const start = performance.now();
    verifyReplay(game);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
