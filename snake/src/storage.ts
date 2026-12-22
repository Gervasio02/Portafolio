import type { Mode } from "./engine";

// El almacenamiento puede estar bloqueado (modo privado, cookies apagadas): el
// juego debe funcionar igual, solo que sin recordar nada.
export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Sin almacenamiento no hay marca que recordar. */
  }
}

export function readBest(mode: Mode): number {
  // Antes había una sola marca para los tres modos; se conserva en Clásico.
  const value =
    read(`snake-best-${mode}`) ??
    (mode === "classic" ? read("snake-best") : null);
  return Number(value) || 0;
}
export const writeBest = (mode: Mode, score: number) =>
  write(`snake-best-${mode}`, String(score));
