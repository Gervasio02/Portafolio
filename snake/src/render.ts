import { SIZE, type FoodKind, type Game, type Point } from "./engine";

// Dibujo del tablero. La serpiente está inspirada en la culebra de cola larga
// chilena (franjas a lo largo del cuerpo) y la comida, en frutos del matorral.

const GROUND = "#24301c";
const GROUND_ALT = "#2a3821";
const FENCE = "#c98a3c";
const SKIN = "#f4d35e";
const BAND = "#6d3b1a";
export const FRUIT_COLOR: Record<FoodKind, string> = {
  normal: "#ff6452",
  gold: "#ffd23f",
  slow: "#8ee3c8",
  shield: "#d9b8ff",
};

const TAU = Math.PI * 2;

/** Dibuja un fruto centrado en (x, y). Cada tipo tiene color y forma propios. */
export function drawFruit(
  ctx: CanvasRenderingContext2D,
  kind: FoodKind,
  x: number,
  y: number,
  cell: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(cell, cell);
  ctx.fillStyle = FRUIT_COLOR[kind];
  if (kind === "normal") {
    // Murta: fruto redondo con su corona.
    ctx.beginPath();
    ctx.arc(0, 0.05, 0.32, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#7c1d1d";
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * 0.15, -0.16 + Math.sin(a) * 0.12);
      ctx.lineTo(
        Math.cos(a + TAU / 10) * 0.06,
        -0.16 + Math.sin(a + TAU / 10) * 0.05,
      );
    }
    ctx.fill();
  } else if (kind === "gold") {
    // Flor de espino: un pompón de estambres.
    ctx.strokeStyle = FRUIT_COLOR.gold;
    ctx.lineWidth = 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      ctx.moveTo(Math.cos(a) * 0.15, Math.sin(a) * 0.15);
      ctx.lineTo(Math.cos(a) * 0.42, Math.sin(a) * 0.42);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.23, 0, TAU);
    ctx.fill();
  } else if (kind === "slow") {
    // Hoja de boldo.
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -0.45);
    ctx.quadraticCurveTo(0.42, -0.05, 0, 0.4);
    ctx.quadraticCurveTo(-0.42, -0.05, 0, -0.45);
    ctx.fill();
    ctx.strokeStyle = "#1d5b4a";
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0, -0.28);
    ctx.lineTo(0, 0.45);
    ctx.stroke();
  } else {
    // Piñón: cáscara dura en punta.
    ctx.beginPath();
    ctx.moveTo(0, -0.42);
    ctx.quadraticCurveTo(0.46, 0.12, 0.2, 0.38);
    ctx.quadraticCurveTo(0, 0.46, -0.2, 0.38);
    ctx.quadraticCurveTo(-0.46, 0.12, 0, -0.42);
    ctx.fill();
    ctx.strokeStyle = "#5b3a86";
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(-0.17, 0.14);
    ctx.quadraticCurveTo(0, 0.24, 0.17, 0.14);
    ctx.stroke();
  }
  ctx.restore();
}

function ground(size: number, walls: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cell = size / SIZE;
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = GROUND_ALT;
  for (let y = 0; y < SIZE; y++)
    for (let x = y % 2; x < SIZE; x += 2)
      ctx.fillRect(x * cell, y * cell, cell, cell);
  // Cerco continuo si los bordes matan; marcas abiertas si se atraviesan.
  ctx.strokeStyle = FENCE;
  ctx.lineWidth = cell * 0.22;
  if (!walls) {
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([cell * 0.3, cell * 0.7]);
    ctx.lineDashOffset = -cell * 0.35;
  }
  ctx.strokeRect(0, 0, size, size);
  return canvas;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const adjacent = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1;

/** Punto intermedio entre dos celdas; si cruza el borde, sale por él. */
function between(from: Point, to: Point, t: number): Point {
  if (adjacent(from, to))
    return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) };
  const dx = Math.sign(from.x - to.x);
  const dy = Math.sign(from.y - to.y);
  return { x: to.x - dx * (1 - t), y: to.y - dy * (1 - t) };
}

export type Pop = { x: number; y: number; kind: FoodKind; at: number };

export function createRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const grounds = new Map<string, HTMLCanvasElement>();

  return function draw(
    previous: Game,
    game: Game,
    progress: number,
    pop: Pop | null,
    now: number,
  ) {
    const size = canvas.width;
    if (!size) return;
    const cell = size / SIZE;
    const walls = game.mode !== "wrap";
    const key = `${size}${walls}`;
    if (!grounds.has(key)) {
      if (grounds.size > 3) grounds.clear();
      grounds.set(key, ground(size, walls));
    }
    ctx.drawImage(grounds.get(key)!, 0, 0);

    const at = (n: number) => (n + 0.5) * cell;
    if (!game.won)
      drawFruit(ctx, game.food.kind, at(game.food.x), at(game.food.y), cell);
    if (pop && now - pop.at < 320) {
      const t = (now - pop.at) / 320;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = FRUIT_COLOR[pop.kind];
      ctx.lineWidth = cell * 0.12;
      ctx.beginPath();
      ctx.arc(at(pop.x), at(pop.y), cell * (0.4 + t * 0.9), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const moved = previous.snake[0] !== game.snake[0] && progress < 1;
    const head = moved
      ? between(previous.snake[0], game.snake[0], progress)
      : game.snake[0];
    const lastOld = previous.snake[previous.snake.length - 1];
    const lastNew = game.snake[game.snake.length - 1];
    const grew = game.snake.length > previous.snake.length;
    // Cuerpo: desde la cabeza en movimiento, por los centros, hasta la cola.
    const body = game.snake.slice(1);
    const tail =
      moved && !grew && !(lastOld.x === lastNew.x && lastOld.y === lastNew.y)
        ? between(lastOld, lastNew, progress)
        : null;
    const points = [head, ...body, ...(tail ? [tail] : [])];

    const path = (from = 0) => {
      ctx.beginPath();
      points.forEach((p, i) => {
        const last = points[i - 1];
        if (i <= from) {
          if (i === from) ctx.moveTo(at(p.x), at(p.y));
          return;
        }
        if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) <= 1.5)
          ctx.lineTo(at(p.x), at(p.y));
        else {
          // Tramo que cruza el borde: sale por un lado y entra por el otro.
          const dx = Math.abs(p.x - last.x) > 1.5 ? Math.sign(last.x - p.x) : 0;
          const dy = Math.abs(p.y - last.y) > 1.5 ? Math.sign(last.y - p.y) : 0;
          ctx.lineTo(at(last.x + dx), at(last.y + dy));
          ctx.moveTo(at(p.x - dx), at(p.y - dy));
          ctx.lineTo(at(p.x), at(p.y));
        }
      });
    };
    const stroke = (color: string, width: number, from = 0) => {
      path(from);
      ctx.strokeStyle = color;
      ctx.lineWidth = cell * width;
      ctx.stroke();
    };
    ctx.lineCap = ctx.lineJoin = "round";
    if (game.shield || game.grace) {
      ctx.globalAlpha = game.shield ? 0.9 : 0.45;
      stroke(FRUIT_COLOR.shield, 0.98);
      ctx.globalAlpha = 1;
    }
    stroke(game.slow ? FRUIT_COLOR.slow : SKIN, 0.78);
    stroke(BAND, 0.46);
    stroke(game.slow ? FRUIT_COLOR.slow : SKIN, 0.13);

    // Cabeza orientada, con ojos y lengua.
    const angle = { right: 0, down: 1, left: 2, up: 3 }[game.direction];
    ctx.save();
    ctx.translate(at(head.x), at(head.y));
    ctx.rotate((angle * Math.PI) / 2);
    ctx.scale(cell, cell);
    if (!game.over && now % 1400 < 260) {
      ctx.strokeStyle = FRUIT_COLOR.normal;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(0.4, 0);
      ctx.lineTo(0.68, 0);
      ctx.lineTo(0.82, -0.12);
      ctx.moveTo(0.68, 0);
      ctx.lineTo(0.82, 0.12);
      ctx.stroke();
    }
    ctx.fillStyle = game.slow ? FRUIT_COLOR.slow : SKIN;
    ctx.beginPath();
    ctx.ellipse(0.04, 0, 0.5, 0.43, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1c130a";
    for (const side of [-1, 1]) {
      if (game.over && !game.won && !game.timeUp) {
        ctx.strokeStyle = "#1c130a";
        ctx.lineWidth = 0.08;
        ctx.beginPath();
        ctx.moveTo(0.06, side * 0.2 - 0.09);
        ctx.lineTo(0.24, side * 0.2 + 0.09);
        ctx.moveTo(0.24, side * 0.2 - 0.09);
        ctx.lineTo(0.06, side * 0.2 + 0.09);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0.16, side * 0.2, 0.09, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  };
}
