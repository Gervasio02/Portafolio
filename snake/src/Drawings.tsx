import { useEffect, useRef } from "react";
import type { Direction, FoodKind, Mode, Point } from "./engine";
import { drawFruit, drawSnake, drawSun } from "./render";
import { MARGIN, paintEdge, paintGround, type Flower } from "./terrain";

/** El mismo dibujo del tablero, para la leyenda. */
export function Fruit({ kind }: { kind: FoodKind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 88, 88);
    drawFruit(ctx, kind, 44, 42, 72);
  }, [kind]);
  return (
    <canvas
      ref={canvas}
      className="fruit"
      width="88"
      height="88"
      aria-hidden="true"
    />
  );
}

const row = (from: number, to: number, y: number): Point[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => ({
    x: from + Math.sign(to - from) * i,
    y,
  }));
const COLS = 10;
const ROWS = 4;
const SCENES: Record<
  Mode,
  { points: Point[]; direction: Direction; food: Point }
> = {
  // Frente al cerco, a punto de girar.
  classic: {
    points: [
      { x: 8, y: 1 },
      { x: 8, y: 2 },
      ...row(7, 3, 2),
      { x: 3, y: 1 },
      ...row(2, 0, 1),
    ],
    direction: "up",
    food: { x: 5, y: 0 },
  },
  // Sale por la derecha y aparece por la izquierda.
  wrap: {
    points: [...row(2, 0, 1), ...row(9, 5, 1), { x: 5, y: 2 }, { x: 4, y: 2 }],
    direction: "right",
    food: { x: 4, y: 0 },
  },
  timed: {
    points: [...row(6, 3, 2), { x: 3, y: 1 }, ...row(2, 0, 1)],
    direction: "right",
    food: { x: 8, y: 2 },
  },
};

/** Un pedazo de cada terreno, pintado con el mismo dibujo del juego. */
export function Miniature({
  mode,
  flower = null,
}: {
  mode: Mode;
  flower?: Flower | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const cell = 36;
    const patch = { look: { mode, flower }, cols: COLS, rows: ROWS, cell };
    const scene = SCENES[mode];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(paintGround(patch), 0, 0);
    const offset = (MARGIN + 0.5) * cell;
    ctx.setTransform(cell, 0, 0, cell, offset, offset);
    drawFruit(ctx, "normal", scene.food.x, scene.food.y, 1);
    drawSnake(ctx, { points: scene.points, direction: scene.direction });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(paintEdge(patch), 0, 0);
    if (mode === "timed") {
      ctx.setTransform(cell, 0, 0, cell, MARGIN * cell, MARGIN * cell);
      drawSun(ctx, 0.35, COLS);
    }
  }, [mode, flower]);
  return (
    <canvas
      ref={canvas}
      className="miniature"
      width="432"
      height="216"
      aria-hidden="true"
    />
  );
}

/** El largo de la culebra es la cantidad: puntaje, avance o logro. */
export function Tail({ ratio }: { ratio: number }) {
  return (
    <span className="tail" aria-hidden="true">
      <span
        className="tail-body"
        ref={(element) => {
          element?.style.setProperty(
            "--largo",
            String(Math.min(1, Math.max(0, ratio))),
          );
        }}
      >
        <svg viewBox="0 0 34 22" className="tail-end">
          <path d="M1 15C12 15 16 5 34 1.5V12.5C20 13 14 18 1 15Z" fill="#20261a" />
          <path d="M5 15C14 14.5 18 7 34 3.5V10.5C21 11 14 16 5 15Z" fill="#f7d65f" />
          <path d="M9 14.5C16 13.5 20 9 34 5.3V8.7C22 9 16 14.5 9 14.5Z" fill="#4b2a12" />
        </svg>
        <span className="tail-wave" />
        <svg viewBox="0 0 30 22" className="tail-head">
          <path d="M0 1.5C6 1.5 8-.5 15 .8 23 2 28 5 28 7.5S22 13.5 14 14.2C8 14.5 6 12.5 0 12.5Z" fill="#20261a" />
          <path d="M0 3.5C7 3.5 8 1.6 15 2.8 22 4 26 6 26 7.5S21 11.8 14 12.2C8 12.5 7 10.5 0 10.5Z" fill="#f7d65f" />
          <path d="M0 5.3 11 6.3Q14 7 11 7.9L0 8.7Z" fill="#4b2a12" />
          <circle cx="18.5" cy="6.3" r="1.9" fill="#20261a" />
        </svg>
      </span>
    </span>
  );
}

function Espino({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d="M-3 0C-1-18-6-26-20-40M-2-12C2-26 10-32 24-44M-1-22C0-32-2-40 2-52"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M-48-40C-46-54-30-52-26-60-18-70-4-64 2-70 12-76 22-64 32-62 46-62 52-50 50-42 38-36 26-42 14-38 2-34-8-42-20-37-32-33-44-34-48-40Z"
        fill="currentColor"
      />
    </g>
  );
}
function Quisco({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 0V-66M0-18C-16-18-16-24-16-46M0-26C15-26 15-32 15-56"
      fill="none"
      stroke="currentColor"
      strokeWidth="11"
      strokeLinecap="round"
    />
  );
}
function Chagual({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d="M0 0C-8-14-20-18-32-16M0 0C-5-18-14-28-24-32M0 0C8-14 20-18 32-16M0 0C5-18 14-28 24-32M0 0V-50"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M-7-44C-9-66-5-88 0-94 5-88 9-66 7-44Z" fill="currentColor" />
    </g>
  );
}

/** Cierre de todas las páginas: los cerros con espinos, quiscos y chaguales. */
export function Hills() {
  return (
    <svg
      className="hills"
      viewBox="0 0 1440 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <path
        className="hills-far"
        d="M0 120C120 70 210 96 330 62S560 112 700 74 930 24 1060 58 1290 92 1440 46V200H0Z"
      />
      <g className="hills-mid">
        <path d="M0 150C150 112 260 150 420 124S700 158 860 122 1180 146 1440 108V200H0Z" />
        <Espino x={250} y={140} s={0.7} />
        <Quisco x={560} y={140} s={0.6} />
        <Espino x={930} y={126} s={0.75} />
        <Chagual x={1190} y={138} s={0.6} />
      </g>
      <g className="hills-near">
        <path d="M0 176C190 150 350 186 560 172S960 190 1150 170 1360 172 1440 164V201H0Z" />
        <Quisco x={92} y={176} s={1} />
        <Espino x={410} y={182} s={1.35} />
        <Chagual x={640} y={180} s={1} />
        <Quisco x={790} y={184} s={1.15} />
        <Espino x={1080} y={182} s={1.2} />
        <Chagual x={1310} y={176} s={1.1} />
      </g>
    </svg>
  );
}
