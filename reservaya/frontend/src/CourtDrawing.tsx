import { useId } from "react";
import type { Sport } from "./api";

/*
  Cada cancha vista desde arriba con sus medidas reales llevadas a 200 de largo:
  fútbol 5 (40 x 20 m), pádel (20 x 10 m) y tenis (23,77 x 10,97 m).
*/
const COURTS: Record<
  Sport,
  { floor: string; lines: string; net?: string; walls?: string }
> = {
  futbol: {
    floor: "M20 15H220V115H20Z",
    lines:
      "M120 15V115 M135 65a15 15 0 1 1 -30 0a15 15 0 1 1 30 0 M20 27.5A30 30 0 0 1 50 57.5V72.5A30 30 0 0 1 20 102.5 M220 27.5A30 30 0 0 0 190 57.5V72.5A30 30 0 0 0 220 102.5 M20 57.5H13V72.5H20 M220 57.5H227V72.5H220 M69 65h2 M169 65h2",
  },
  padel: {
    floor: "M20 15H220V115H20Z",
    lines: "M50.5 15V115 M189.5 15V115 M50.5 65H189.5",
    net: "M120 11V119",
    walls: "M60 15H20V115H60 M180 15H220V115H180",
  },
  tenis: {
    floor: "M20 19H220V111H20Z",
    lines:
      "M20 30.4H220 M20 99.6H220 M66 30.4V99.6 M174 30.4V99.6 M66 65H174 M20 65h4 M216 65h4",
    net: "M120 12V118",
  },
};
const PLAYERS: Record<Sport, [number, number][]> = {
  futbol: [
    [30, 65],
    [72, 36],
    [80, 92],
    [106, 60],
    [98, 82],
    [210, 65],
    [168, 38],
    [160, 94],
    [138, 74],
    [146, 50],
  ],
  padel: [
    [62, 40],
    [92, 88],
    [150, 44],
    [180, 90],
  ],
  tenis: [
    [34, 82],
    [206, 46],
  ],
};
const LAMPS = [
  [8, 7],
  [232, 7],
  [8, 123],
  [232, 123],
];

/** Encendida: libre. En penumbra y con gente: tomada. En penumbra y vacía: cerrada. */
export function CourtDrawing({
  sport,
  lit = true,
  players = false,
  turn = false,
}: {
  sport: Sport;
  lit?: boolean;
  players?: boolean;
  /** En pantallas angostas la cancha se para para ocupar su columna. */
  turn?: boolean;
}) {
  const id = useId();
  const court = COURTS[sport];
  const drawing = (tall: boolean) => (
    <svg
      key={String(tall)}
      className={`cancha surface-${sport} ${lit ? "encendida" : "apagada"} ${turn ? (tall ? "alta" : "ancha") : ""}`}
      viewBox={tall ? "0 0 130 240" : "0 0 240 130"}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${id}${tall}`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={tall ? "translate(130) rotate(90)" : undefined}>
        <rect className="borde" width="240" height="130" rx="3" />
        <path className="piso" d={court.floor} />
        <path className="lineas" d={`${court.floor} ${court.lines}`} />
        {court.walls && <path className="muros" d={court.walls} />}
        {court.net && <path className="red" d={court.net} />}
        {players &&
          PLAYERS[sport].map(([x, y], index) => (
            <circle
              key={x}
              className={index < PLAYERS[sport].length / 2 ? "local" : "visita"}
              cx={x}
              cy={y}
              r="4.5"
            />
          ))}
        <g className="focos">
          {LAMPS.map(([x, y]) => (
            <circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r="150"
              fill={`url(#${id}${tall})`}
            />
          ))}
        </g>
        {LAMPS.map(([x, y]) => (
          <circle key={`${x}-${y}`} className="foco" cx={x} cy={y} r="3" />
        ))}
      </g>
    </svg>
  );
  return turn ? <>{[drawing(false), drawing(true)]}</> : drawing(false);
}
