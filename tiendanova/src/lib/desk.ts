import { z } from "zod";
import { measuredSlugs, pieceOf, type Size } from "./pieces";

/** Mesas que se venden de verdad: el fondo casi siempre es de 60 cm. */
export const deskWidths = [100, 120, 140] as const;
export const deskDepth = 60;
export const deskTops = { pino: "Pino", blanca: "Blanca", nogal: "Nogal" };
export type DeskTop = keyof typeof deskTops;
export const maxPieces = 20;

const placedSchema = z.object({
  id: z.number().int().min(1),
  slug: z.string().refine((slug) => measuredSlugs.includes(slug)),
  x: z.number().int().min(0).max(140),
  y: z.number().int().min(0).max(deskDepth),
  turned: z.boolean(),
});
const deskSchema = z.object({
  width: z.union([z.literal(100), z.literal(120), z.literal(140)]),
  top: z.enum(["pino", "blanca", "nogal"]),
  items: z.array(placedSchema).max(maxPieces),
});
export type Placed = z.infer<typeof placedSchema>;
export type Desk = z.infer<typeof deskSchema>;

/** Punto de partida: se puede trabajar, pero falta luz. */
export const firstDesk: Desk = {
  width: 120,
  top: "pino",
  items: [
    { id: 1, slug: "teclado-forma", x: 42, y: 40, turned: false },
    { id: 2, slug: "mouse-trazo", x: 80, y: 41, turned: false },
    { id: 3, slug: "cuaderno-mapa", x: 15, y: 34, turned: false },
  ],
};

export const sizeOf = (slug: string): Size =>
  pieceOf({ slug, images: [] }).size ?? { width: 1, depth: 1, height: 1 };

export function boxOf(piece: Pick<Placed, "slug" | "x" | "y" | "turned">) {
  const { width, depth } = sizeOf(piece.slug);
  return piece.turned
    ? { x: piece.x, y: piece.y, width: depth, depth: width }
    : { x: piece.x, y: piece.y, width, depth };
}
type Box = ReturnType<typeof boxOf>;
const touch = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.depth &&
  b.y < a.y + a.depth;

/** Deja la pieza dentro de la mesa, en centímetros enteros. */
export function keepInside(piece: Placed, width: number): Placed {
  const box = boxOf(piece);
  const limit = (value: number, max: number) =>
    Math.max(0, Math.min(Math.round(value), Math.floor(max)));
  return {
    ...piece,
    x: limit(piece.x, width - box.width),
    y: limit(piece.y, deskDepth - box.depth),
  };
}

/** Piezas que se montan una sobre otra. */
export function clashes(items: Placed[]) {
  const pairs: [Placed, Placed][] = [];
  items.forEach((one, index) =>
    items.slice(index + 1).forEach((other) => {
      if (touch(boxOf(one), boxOf(other))) pairs.push([one, other]);
    }),
  );
  return pairs;
}

/** Primer hueco libre para una pieza, desde el fondo; si no cabe, la gira. */
export function findSpot(desk: Desk, slug: string) {
  const taken = desk.items.map(boxOf);
  for (const turned of [false, true]) {
    const { width, depth } = boxOf({ slug, x: 0, y: 0, turned });
    for (let y = 0; y + depth <= deskDepth; y += 2)
      for (let x = 2; x + width <= desk.width; x += 2)
        if (!taken.some((box) => touch(box, { x, y, width, depth })))
          return { x, y, turned };
  }
  return null;
}

/** Tramos ocupados del borde de la mesa, vistos desde donde te sientas. */
export function occupiedSpans(items: Placed[]) {
  const spans: { from: number; to: number }[] = [];
  for (const box of items.map(boxOf).sort((a, b) => a.x - b.x)) {
    const last = spans.at(-1);
    const to = box.x + box.width;
    if (last && box.x <= last.to) last.to = Math.max(last.to, to);
    else spans.push({ from: box.x, to });
  }
  return spans;
}

export function measureDesk(desk: Desk) {
  let edge = 0;
  let gap = 0;
  for (const { from, to } of occupiedSpans(desk.items)) {
    gap = Math.max(gap, from - edge);
    edge = to;
  }
  const area = desk.items
    .map(boxOf)
    .reduce((sum, box) => sum + box.width * box.depth, 0);
  return {
    used: Math.round((area / (desk.width * deskDepth)) * 100),
    /** Tramo más ancho sin nada, de fondo a borde. */
    gap: Math.floor(Math.max(gap, desk.width - edge)),
  };
}

export function placePiece(desk: Desk, slug: string): Desk | null {
  const spot = findSpot(desk, slug);
  if (!spot || desk.items.length >= maxPieces) return null;
  const id = Math.max(0, ...desk.items.map((item) => item.id)) + 1;
  return { ...desk, items: [...desk.items, { id, slug, ...spot }] };
}

export function resizeDesk(desk: Desk, width: Desk["width"]): Desk {
  return {
    ...desk,
    width,
    items: desk.items.map((item) => keepInside(item, width)),
  };
}

/** Unidades por producto, para pasarlas al carrito. */
export function countPieces(items: Placed[]) {
  const counts = new Map<string, number>();
  for (const { slug } of items) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  return counts;
}

const KEY = "tiendanova.mesa.v1";
const first = JSON.stringify(firstDesk);
/** Copia en memoria: la mesa funciona aunque el navegador no deje guardar. */
let memory: string | null = null;

export function readDeskSnapshot() {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(KEY) ?? first;
  } catch {
    return first;
  }
}
export const readDeskServerSnapshot = () => first;
export function parseDesk(raw: string): Desk {
  try {
    const result = deskSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : firstDesk;
  } catch {
    return firstDesk;
  }
}
export function subscribeDesk(change: () => void) {
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    memory = null;
    change();
  };
  window.addEventListener("storage", fromOtherTab);
  window.addEventListener(KEY, change);
  return () => {
    window.removeEventListener("storage", fromOtherTab);
    window.removeEventListener(KEY, change);
  };
}
export function writeDesk(desk: Desk) {
  memory = JSON.stringify(desk);
  try {
    localStorage.setItem(KEY, memory);
  } catch {
    // Queda la copia en memoria mientras dure la visita.
  }
  window.dispatchEvent(new Event(KEY));
}
