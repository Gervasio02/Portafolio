import type { Mode } from "./engine";

// Suelo del matorral visto desde arriba. Es solo dibujo: se pinta una vez por
// tamaño en un lienzo aparte y el juego lo copia en cada cuadro.

/** Celdas que ocupa el borde (cerco o pasto) alrededor del terreno. */
export const MARGIN = 1;

/** Flores nativas: la de hoy crece en el terreno del desafío diario. */
export const FLOWERS = [
  { name: "añañuca", petal: "#cf8f9b", center: "#f3e3b0" },
  { name: "azulillo", petal: "#7f9ff0", center: "#f4e9b0" },
  { name: "huilli", petal: "#efe6f5", center: "#b58bd0" },
  { name: "flor del soldado", petal: "#c2703f", center: "#5e2413" },
  { name: "mariposita", petal: "#d58ad6", center: "#f6e08c" },
] as const;
export type Flower = (typeof FLOWERS)[number];
export const flowerOf = (seed: number): Flower =>
  FLOWERS[seed % FLOWERS.length];

export type Look = { mode: Mode; flower: Flower | null };
export type Patch = {
  look: Look;
  cols: number;
  rows: number;
  /** Lado de una celda en píxeles. */
  cell: number;
};

const SOIL: Record<Mode, { base: string; light: string; dark: string }> = {
  classic: { base: "#46311f", light: "#5a4229", dark: "#362416" },
  wrap: { base: "#373a1c", light: "#484c26", dark: "#282c14" },
  timed: { base: "#512d1e", light: "#663c28", dark: "#3a2016" },
};
const TAU = Math.PI * 2;

/** Azar repetible: el mismo terreno se ve igual en cada tamaño. */
function dice(seed: number) {
  let state = seed >>> 0;
  return (from = 0, to = 1) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return from + (((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * (to - from);
  };
}
type Dice = ReturnType<typeof dice>;

function sheet(patch: Patch) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((patch.cols + MARGIN * 2) * patch.cell);
  canvas.height = Math.round((patch.rows + MARGIN * 2) * patch.cell);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(patch.cell, patch.cell);
  ctx.translate(MARGIN, MARGIN);
  return { canvas, ctx };
}

function blob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  turn: number,
) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
  ctx.fill();
}

function drawFlower(
  ctx: CanvasRenderingContext2D,
  flower: Flower,
  x: number,
  y: number,
  size: number,
  turn: number,
) {
  ctx.fillStyle = flower.petal;
  for (let i = 0; i < 6; i++) {
    const a = turn + (i / 6) * TAU;
    blob(ctx, x + Math.cos(a) * size, y + Math.sin(a) * size, size, size * 0.42, a);
  }
  ctx.fillStyle = flower.center;
  blob(ctx, x, y, size * 0.45, size * 0.45, 0);
}

/** Sombra de una rama de litre: hojas ovaladas agrupadas, sin tapar nada. */
function shade(
  ctx: CanvasRenderingContext2D,
  roll: Dice,
  x: number,
  y: number,
  radius: number,
) {
  ctx.fillStyle = "rgb(14 22 10 / 26%)";
  const leaves = Math.round(radius * radius * 7);
  for (let i = 0; i < leaves; i++) {
    const a = roll(0, TAU);
    const d = Math.sqrt(roll()) * radius;
    const size = roll(0.28, 0.5);
    blob(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, size, size * 0.5, roll(0, 3));
  }
}

export function paintGround(patch: Patch): HTMLCanvasElement {
  const { canvas, ctx } = sheet(patch);
  const { cols, rows, look } = patch;
  const soil = SOIL[look.mode];
  const roll = dice({ classic: 71, wrap: 142, timed: 213 }[look.mode]);
  const area = cols * rows;
  const anywhere = () => [roll(-1, cols + 1), roll(-1, rows + 1)] as const;

  ctx.fillStyle = soil.base;
  ctx.fillRect(-MARGIN, -MARGIN, cols + 2, rows + 2);
  for (let i = 0; i < area / 3; i++) {
    const [x, y] = anywhere();
    ctx.globalAlpha = roll(0.12, 0.3);
    ctx.fillStyle = roll() < 0.5 ? soil.light : soil.dark;
    blob(ctx, x, y, roll(0.6, 2.2), roll(0.4, 1.3), roll(0, 3));
  }
  // Las celdas apenas se notan: sirven para calcular distancias.
  ctx.globalAlpha = 0.035;
  ctx.fillStyle = "#ffe9b8";
  for (let y = 0; y < rows; y++)
    for (let x = y % 2; x < cols; x += 2) ctx.fillRect(x, y, 1, 1);

  // Arenilla, piedras chicas y palitos secos.
  for (let i = 0; i < area * 3; i++) {
    const [x, y] = anywhere();
    ctx.globalAlpha = roll(0.08, 0.3);
    ctx.fillStyle = roll() < 0.6 ? "#b08d5e" : "#120c06";
    const r = roll(0.02, 0.05);
    blob(ctx, x, y, r, r, 0);
  }
  for (let i = 0; i < area / 9; i++) {
    const [x, y] = anywhere();
    const r = roll(0.09, 0.22);
    const turn = roll(0, 3);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = "#130d07";
    blob(ctx, x + 0.04, y + 0.06, r, r * 0.7, turn);
    ctx.fillStyle = "#75644c";
    blob(ctx, x, y, r, r * 0.7, turn);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = "#b9a37f";
    blob(ctx, x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.3, turn);
  }
  // Hojas caídas, del mismo tono que la tierra.
  for (let i = 0; i < area / 5; i++) {
    const [x, y] = anywhere();
    const size = roll(0.1, 0.2);
    ctx.globalAlpha = roll(0.2, 0.42);
    ctx.fillStyle = ["#8a6334", "#6d4a26", "#7c6d35"][Math.floor(roll(0, 3))];
    blob(ctx, x, y, size, size * 0.42, roll(0, 3));
  }
  ctx.lineCap = "round";
  for (let i = 0; i < area / 7; i++) {
    const [x, y] = anywhere();
    const a = roll(0, TAU);
    const length = roll(0.25, 0.8);
    ctx.globalAlpha = roll(0.18, 0.36);
    ctx.strokeStyle = look.mode === "wrap" ? "#9a9a50" : "#94714a";
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a + 0.4) * length * 0.5,
      y + Math.sin(a + 0.4) * length * 0.5,
      x + Math.cos(a) * length,
      y + Math.sin(a) * length,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const reach = Math.min(cols, rows) * 0.26;
  shade(ctx, roll, cols * 0.06, rows * 0.1, reach);
  shade(ctx, roll, cols * 0.97, rows * 0.82, reach * 1.1);

  if (look.flower) {
    // Chicas y sin sombra: no se confunden con lo que se come.
    ctx.globalAlpha = 0.72;
    for (let i = 0; i < Math.max(9, area / 11); i++)
      drawFlower(
        ctx,
        look.flower,
        roll(0, cols),
        roll(0, rows),
        roll(0.09, 0.14),
        roll(0, TAU),
      );
    ctx.globalAlpha = 1;
  }
  return canvas;
}

/** Recorre los cuatro lados: `at(avance, afuera)` da un punto del borde. */
function sides(
  cols: number,
  rows: number,
  each: (length: number, at: (along: number, out: number) => [number, number]) => void,
) {
  each(cols, (a, o) => [a, -o]);
  each(rows, (a, o) => [cols + o, a]);
  each(cols, (a, o) => [cols - a, rows + o]);
  each(rows, (a, o) => [-o, rows - a]);
}

/** Lo que va encima: el cerco de ramas, o el pasto por donde se pasa. */
export function paintEdge(patch: Patch): HTMLCanvasElement {
  const { canvas, ctx } = sheet(patch);
  const { cols, rows, look } = patch;
  const roll = dice(97);
  const line = (points: [number, number][], color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = "round";

  if (look.mode === "wrap") {
    ctx.fillStyle = "#4d5423";
    ctx.beginPath();
    ctx.rect(-1, -1, cols + 2, rows + 2);
    ctx.rect(0, rows, cols, -rows);
    ctx.fill("evenodd");
    sides(cols, rows, (length, at) => {
      for (let i = 0; i < length * 13; i++) {
        const a = roll(-0.9, length + 0.9);
        const root = roll(0.25, 1);
        const lean = roll(-0.25, 0.25);
        line(
          [at(a, root), at(a + lean, root - roll(0.35, 0.62))].map(
            ([x, y]) => [x, y] as [number, number],
          ),
          ["#767c35", "#a3a04c", "#5d6529", "#c5b962"][Math.floor(roll(0, 4))],
          roll(0.05, 0.09),
        );
      }
    });
    return canvas;
  }

  ctx.fillStyle = "rgb(15 10 5 / 62%)";
  ctx.beginPath();
  ctx.rect(-1, -1, cols + 2, rows + 2);
  ctx.rect(0, rows, cols, -rows);
  ctx.fill("evenodd");
  const wood = ["#8a5526", "#b27434", "#6d4220", "#d09347", "#9d632c"];
  sides(cols, rows, (length, at) => {
    // Varas largas trenzadas entre estacas, como un cerco de ramas.
    wood.forEach((color, n) => {
      const base = 0.2 + n * 0.15;
      const phase = roll(0, TAU);
      const points: [number, number][] = [];
      for (let a = -0.85; a <= length + 0.85; a += 0.25)
        points.push(at(a, base + Math.sin(a * 1.9 + phase) * 0.09));
      line(points, "#1d1209", 0.19);
      line(points, color, 0.13);
    });
    for (let a = 0.5; a < length; a += 2.1) {
      const lean = roll(-0.12, 0.12);
      line([at(a, 0.12), at(a + lean, 0.95)], "#1d1209", 0.3);
      line([at(a, 0.12), at(a + lean, 0.95)], "#c08240", 0.2);
    }
    // Espinas hacia adentro: avisan que tocarlo termina la partida.
    for (let a = 0.2; a < length; a += roll(0.7, 1.3))
      line([at(a, 0.24), at(a + roll(-0.15, 0.15), 0.03)], "#efd9a7", 0.055);
  });
  return canvas;
}
