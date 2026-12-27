import {
  SIZE,
  TIME_LIMIT,
  type Direction,
  type FoodKind,
  type Game,
  type Point,
} from "./engine";
import { MARGIN, paintEdge, paintGround, type Flower } from "./terrain";

// Dibujo del tablero. La serpiente está inspirada en la culebra de cola larga
// chilena (franjas a lo largo del cuerpo) y la comida, en frutos del matorral.

const SKIN = "#f7d65f";
const BAND = "#4b2a12";
const INK = "#1c130a";
export const FRUIT_COLOR: Record<FoodKind, string> = {
  normal: "#ff5d5a",
  gold: "#ffd23f",
  slow: "#a9e2b4",
  shield: "#f0a35c",
};

const TAU = Math.PI * 2;

/** Dibuja un fruto centrado en (x, y). Cada tipo se reconoce por su forma. */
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
  // Un hueco oscuro separa el fruto de las piedras y las hojas del suelo.
  ctx.fillStyle = "rgb(12 9 5 / 50%)";
  ctx.beginPath();
  ctx.arc(0, 0.03, 0.56, 0, TAU);
  ctx.fill();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.fillStyle = FRUIT_COLOR[kind];
  if (kind === "normal") {
    // Murta: redonda, con su corona de cinco puntas.
    ctx.beginPath();
    ctx.arc(0, 0.06, 0.38, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#6b1020";
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * 0.2, -0.13 + Math.sin(a) * 0.17);
      ctx.lineTo(
        Math.cos(a + TAU / 10) * 0.08,
        -0.13 + Math.sin(a + TAU / 10) * 0.07,
      );
    }
    ctx.fill();
    ctx.fillStyle = "rgb(255 255 255 / 75%)";
    ctx.beginPath();
    ctx.ellipse(-0.2, 0.14, 0.06, 0.1, 0.4, 0, TAU);
    ctx.fill();
  } else if (kind === "gold") {
    // Flor de espino: un pompón de estambres con la punta clara.
    ctx.strokeStyle = FRUIT_COLOR.gold;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 0.42, Math.sin(a) * 0.42);
    }
    ctx.stroke();
    ctx.fillStyle = "#fff6cf";
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.05, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#e79f12";
    ctx.beginPath();
    ctx.arc(0, 0, 0.17, 0, TAU);
    ctx.fill();
  } else if (kind === "slow") {
    // Boldo: dos hojas opuestas en su ramita.
    ctx.strokeStyle = "#7fae7f";
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(0, 0.46);
    ctx.lineTo(0, 0.1);
    ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(0, 0.22);
      ctx.rotate(side * 0.62);
      ctx.beginPath();
      ctx.ellipse(0, -0.33, 0.18, 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#235c3c";
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -0.54);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Piñón: una cuña larga, con la base clara y la punta oscura.
    ctx.rotate(0.6);
    ctx.strokeStyle = "#ffe7c2";
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(0, -0.5);
    ctx.quadraticCurveTo(0.34, 0.1, 0.19, 0.44);
    ctx.quadraticCurveTo(0, 0.54, -0.19, 0.44);
    ctx.quadraticCurveTo(-0.34, 0.1, 0, -0.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffe7c2";
    ctx.beginPath();
    ctx.ellipse(0, 0.38, 0.19, 0.1, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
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

type Sample = { x: number; y: number };

/** Corta el recorrido donde cruza el borde: sale por un lado y entra por otro. */
function stretches(points: Point[]): Sample[][] {
  const runs: Sample[][] = [[points[0]]];
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const last = points[i - 1];
    const dx = Math.abs(p.x - last.x) > 1.5 ? Math.sign(last.x - p.x) : 0;
    const dy = Math.abs(p.y - last.y) > 1.5 ? Math.sign(last.y - p.y) : 0;
    if (dx || dy) {
      runs.at(-1)!.push({ x: last.x + dx, y: last.y + dy });
      runs.push([{ x: p.x - dx, y: p.y - dy }]);
    }
    runs.at(-1)!.push(p);
  }
  return runs;
}

/** Redondea las esquinas sin salir de las celdas que ocupa la serpiente. */
function soften(run: Sample[]): Sample[] {
  const out = [run[0]];
  for (let i = 1; i < run.length - 1; i++) {
    const [p, q, r] = [run[i - 1], run[i], run[i + 1]];
    if ((p.x === q.x && q.x === r.x) || (p.y === q.y && q.y === r.y)) {
      out.push(q);
      continue;
    }
    const a = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const b = { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 };
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const u = 1 - t;
      out.push({
        x: u * u * a.x + 2 * u * t * q.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * q.y + t * t * b.y,
      });
    }
  }
  if (run.length > 1) out.push(run.at(-1)!);
  return out;
}

export type Pose = {
  /** De la cabeza a la cola, en celdas. */
  points: Point[];
  direction: Direction;
  slow?: boolean;
  shield?: number;
  tongue?: boolean;
  hurt?: boolean;
};

/** Culebra de cola larga: ojos grandes, franja dorsal oscura y cola fina. */
export function drawSnake(ctx: CanvasRenderingContext2D, pose: Pose) {
  const skin = pose.slow ? FRUIT_COLOR.slow : SKIN;
  const runs = stretches(pose.points).map(soften);
  let total = 0;
  for (const run of runs)
    for (let i = 1; i < run.length; i++)
      total += Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y);
  const taper = Math.min(total * 0.6, 5);

  // El cuerpo va en un solo trazo; la cola, en tramos cada vez más finos.
  const body = new Path2D();
  const tail: { path: Path2D; width: number }[] = [];
  let left = total;
  for (const run of runs) {
    body.moveTo(run[0].x, run[0].y);
    for (let i = 1; i < run.length; i++) {
      const from = run[i - 1];
      const to = run[i];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const cut = Math.min(1, Math.max(0, (left - taper) / (length || 1)));
      if (cut > 0)
        body.lineTo(lerp(from.x, to.x, cut), lerp(from.y, to.y, cut));
      if (cut < 1) {
        const parts = Math.max(1, Math.ceil((length * (1 - cut)) / 0.25));
        for (let n = 0; n < parts; n++) {
          const a = cut + ((1 - cut) * n) / parts;
          const b = cut + ((1 - cut) * (n + 1)) / parts;
          const path = new Path2D();
          path.moveTo(lerp(from.x, to.x, a), lerp(from.y, to.y, a));
          path.lineTo(lerp(from.x, to.x, b), lerp(from.y, to.y, b));
          const rest = Math.max(0, left - length * b) / taper;
          tail.push({ path, width: 0.22 + 0.78 * Math.min(1, rest) ** 0.6 });
        }
      }
      left -= length;
    }
  }
  const layer = (color: string, width: number, extra = 0) => {
    ctx.strokeStyle = color;
    for (const part of tail) {
      ctx.lineWidth = width * part.width + extra;
      ctx.stroke(part.path);
    }
    ctx.lineWidth = width + extra;
    ctx.stroke(body);
  };

  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.save();
  ctx.translate(0.07, 0.11);
  layer("rgb(10 7 3)", 0.74);
  ctx.restore();
  if (pose.shield) {
    ctx.globalAlpha = pose.shield;
    layer("#ffe7c2", 0.74, 0.22);
    ctx.globalAlpha = 1;
  }
  layer(skin, 0.74);
  layer(BAND, 0.4);
  // Escamas del lomo.
  ctx.lineCap = "butt";
  ctx.setLineDash([0.07, 0.26]);
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = skin;
  ctx.lineWidth = 0.24;
  ctx.stroke(body);
  ctx.restore();

  const head = pose.points[0];
  const turn = { right: 0, down: 1, left: 2, up: 3 }[pose.direction];
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.lineCap = "round";
  if (pose.tongue) {
    ctx.strokeStyle = FRUIT_COLOR.normal;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(0.5, 0);
    ctx.lineTo(0.74, 0);
    ctx.lineTo(0.9, -0.13);
    ctx.moveTo(0.74, 0);
    ctx.lineTo(0.9, 0.13);
    ctx.stroke();
  }
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(-0.34, -0.3);
  ctx.bezierCurveTo(-0.05, -0.56, 0.3, -0.46, 0.55, -0.17);
  ctx.quadraticCurveTo(0.64, 0, 0.55, 0.17);
  ctx.bezierCurveTo(0.3, 0.46, -0.05, 0.56, -0.34, 0.3);
  ctx.closePath();
  ctx.fill();
  // La franja del lomo termina en punta sobre la cabeza.
  ctx.fillStyle = BAND;
  ctx.beginPath();
  ctx.moveTo(-0.44, -0.2);
  ctx.quadraticCurveTo(0.02, -0.16, 0.2, 0);
  ctx.quadraticCurveTo(0.02, 0.16, -0.44, 0.2);
  ctx.fill();
  for (const side of [-1, 1]) {
    if (pose.hurt) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(0.08, side * 0.27 - 0.1);
      ctx.lineTo(0.28, side * 0.27 + 0.1);
      ctx.moveTo(0.28, side * 0.27 - 0.1);
      ctx.lineTo(0.08, side * 0.27 + 0.1);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0.18, side * 0.27, 0.125, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0.22, side * 0.27 - 0.03, 0.04, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Contrarreloj: el sol cruza el cerco de arriba y al llegar se acaba. */
export function drawSun(
  ctx: CanvasRenderingContext2D,
  progress: number,
  cols = SIZE,
) {
  const end = cols - 0.3;
  const x = lerp(0.3, end, Math.min(1, progress));
  const y = -MARGIN / 2;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgb(20 12 6 / 80%)";
  ctx.lineWidth = 0.44;
  ctx.beginPath();
  ctx.moveTo(0.3, y);
  ctx.lineTo(end, y);
  ctx.stroke();
  ctx.strokeStyle = "#ffb52e";
  ctx.lineWidth = 0.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(end, y);
  ctx.stroke();
  ctx.fillStyle = "#20140a";
  ctx.beginPath();
  ctx.arc(x, y, 0.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffdf77";
  ctx.beginPath();
  ctx.arc(x, y, 0.38, 0, TAU);
  ctx.fill();
}

export type Pop = { x: number; y: number; kind: FoodKind; at: number };

export function createRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let key = "";
  let ground: HTMLCanvasElement;
  let edge: HTMLCanvasElement;

  return function draw(
    previous: Game,
    game: Game,
    progress: number,
    pop: Pop | null,
    now: number,
    flower: Flower | null = null,
  ) {
    const size = canvas.width;
    if (!size) return;
    const cell = size / (SIZE + MARGIN * 2);
    const wanted = `${size} ${game.mode} ${flower?.name}`;
    if (key !== wanted) {
      key = wanted;
      const patch = {
        look: { mode: game.mode, flower },
        cols: SIZE,
        rows: SIZE,
        cell,
      };
      ground = paintGround(patch);
      edge = paintEdge(patch);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ground, 0, 0);
    const offset = (MARGIN + 0.5) * cell;
    // Desde aquí se dibuja en celdas: (0, 0) es el centro de la primera.
    ctx.setTransform(cell, 0, 0, cell, offset, offset);

    if (!game.won) drawFruit(ctx, game.food.kind, game.food.x, game.food.y, 1);
    if (pop && now - pop.at < 320) {
      const t = (now - pop.at) / 320;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = FRUIT_COLOR[pop.kind];
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.arc(pop.x, pop.y, 0.4 + t * 0.9, 0, TAU);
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
    const tail =
      moved && !grew && !(lastOld.x === lastNew.x && lastOld.y === lastNew.y)
        ? between(lastOld, lastNew, progress)
        : null;
    drawSnake(ctx, {
      points: [head, ...game.snake.slice(1), ...(tail ? [tail] : [])],
      direction: game.direction,
      slow: game.slow > 0,
      shield: game.shield ? 1 : game.grace ? 0.5 : 0,
      tongue: !game.over && now % 1400 < 260,
      hurt: game.over && !game.won && !game.timeUp,
    });

    // El borde va encima: al cruzarlo, la serpiente se mete entre el pasto.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(edge, 0, 0);
    if (game.mode === "timed") {
      ctx.setTransform(cell, 0, 0, cell, MARGIN * cell, MARGIN * cell);
      drawSun(ctx, game.elapsed / TIME_LIMIT);
    }
  };
}
