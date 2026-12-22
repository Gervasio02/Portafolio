import type { Sport } from "./api";

/** Las líneas reglamentarias de cada cancha, vistas desde arriba. */
const LINES: Record<Sport, string> = {
  futbol:
    "M100 4V96 M100 36a14 14 0 1 0 .01 0 M4 26H20A24 24 0 0 1 20 74H4 M196 26H180A24 24 0 0 0 180 74H196",
  padel: "M100 4V96 M34 4V96 M166 4V96 M34 50H166",
  tenis: "M100 4V96 M4 16H196 M4 84H196 M52 16V84 M148 16V84 M52 50H148",
};

export function CourtDrawing({ sport }: { sport: Sport }) {
  return (
    <svg className="drawing" viewBox="0 0 200 100" aria-hidden="true">
      <rect x="4" y="4" width="192" height="92" />
      <path d={LINES[sport]} />
    </svg>
  );
}
