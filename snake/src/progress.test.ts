import { describe, expect, it } from "vitest";
import { achievements, chileanDate, dailyChallenge } from "./progress";

describe("progreso", () => {
  it("calcula logros a partir de los totales de la cuenta", () => {
    const result = achievements([
      { mode: "classic", best: 120, played: 1 },
      { mode: "wrap", best: 20, played: 1 },
      { mode: "timed", best: 30, played: 1 },
    ]);
    const find = (id: string) => result.find((item) => item.id === id)!;
    expect(find("explorer").unlocked).toBe(true);
    expect(find("century").unlocked).toBe(true);
    expect(find("veteran").progress).toBe(3);
  });
  it("genera el mismo desafío para todo el día", () => {
    const morning = dailyChallenge(new Date("2026-11-23T12:00:00Z"));
    const night = dailyChallenge(new Date("2026-11-24T02:00:00Z"));
    expect(night).toEqual(morning);
    expect(morning.target).toBeGreaterThanOrEqual(60);
    expect(morning.seed).toBeGreaterThan(0);
  });
  it("cambia de día según la hora de Chile", () => {
    expect(chileanDate(new Date("2026-12-21T02:59:00Z"))).toBe("2026-12-20");
    expect(chileanDate(new Date("2026-12-21T03:00:00Z"))).toBe("2026-12-21");
  });
});
