import type { Mode } from "./engine";

export const MODES: Mode[] = ["classic", "wrap", "timed"];
export const MODE_LABEL: Record<Mode, string> = {
  classic: "Clásico",
  wrap: "Sin paredes",
  timed: "Contrarreloj",
};

export type ModeStats = { mode: string; best: number; played: number };
export type Achievement = {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
};
export type DailyChallenge = {
  date: string;
  mode: Mode;
  seed: number;
  target: number;
  label: string;
};

/** Se calculan con los totales de la cuenta, no con las últimas partidas. */
export function achievements(stats: ModeStats[]): Achievement[] {
  const played = stats.reduce((sum, item) => sum + item.played, 0);
  const best = stats.reduce((value, item) => Math.max(value, item.best), 0);
  const modes = stats.filter((item) => item.played > 0).length;
  const make = (
    id: string,
    title: string,
    description: string,
    value: number,
    target: number,
  ): Achievement => ({
    id,
    title,
    description,
    unlocked: value >= target,
    progress: Math.min(value, target),
    target,
  });
  return [
    make("first", "Primera muda", "Guarda tu primera partida.", played, 1),
    make("explorer", "Todo terreno", "Juega los tres modos.", modes, 3),
    make("century", "Tres cifras", "Llega a 100 puntos.", best, 100),
    make("veteran", "Diez vueltas", "Guarda diez partidas.", played, 10),
  ];
}

/** Fecha en Chile (AAAA-MM-DD): el desafío cambia a la misma hora para todos. */
export function chileanDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function dailyChallenge(date = new Date()): DailyChallenge {
  const key = chileanDate(date);
  const seed =
    [...key].reduce(
      (value, char) => (value * 31 + char.charCodeAt(0)) >>> 0,
      2166136261,
    ) || 1;
  const mode = MODES[seed % MODES.length];
  const target = 60 + (seed % 5) * 20;
  return {
    date: key,
    mode,
    seed,
    target,
    label: `Llega a ${target} puntos en ${MODE_LABEL[mode]}.`,
  };
}
