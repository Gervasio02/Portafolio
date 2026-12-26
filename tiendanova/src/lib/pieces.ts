/**
 * Medidas y dibujo de cada producto. Viven en el código y no en la base: los
 * productos que crea el dueño funcionan sin medidas y se dibujan según el tipo
 * que eligió. Todo está en centímetros.
 */
export type Size = { width: number; depth: number; height: number };
export type Art =
  | "lamp"
  | "reading-lamp"
  | "keyboard"
  | "mouse"
  | "headphones"
  | "notebook"
  | "laptop"
  | "organizer"
  | "box";

/** Tamaño con que está dibujada cada pieza. */
export const artSizes: Record<Art, Size> = {
  lamp: { width: 18, depth: 30, height: 42 },
  "reading-lamp": { width: 14, depth: 34, height: 38 },
  keyboard: { width: 31, depth: 12, height: 3 },
  mouse: { width: 6.5, depth: 11.5, height: 4 },
  headphones: { width: 17, depth: 19, height: 8 },
  notebook: { width: 14.5, depth: 21, height: 1.5 },
  laptop: { width: 31, depth: 23, height: 21 },
  organizer: { width: 36, depth: 14, height: 15 },
  box: { width: 30, depth: 20, height: 20 },
};

const measured: Record<string, Art> = {
  "lampara-aura": "lamp",
  "lampara-bruma": "reading-lamp",
  "teclado-forma": "keyboard",
  "mouse-trazo": "mouse",
  "audifonos-modo": "headphones",
  "cuaderno-mapa": "notebook",
  "portatil-studio": "laptop",
  "set-escritorio-linea": "organizer",
};
export const measuredSlugs = Object.keys(measured);

/**
 * Dibujos que puede elegir el dueño. El valor guardado conserva la forma de
 * ruta que ya usan los productos existentes, así no hace falta migrarlos.
 */
export const drawings: { src: string; label: string; art: Art }[] = [
  { src: "/products/lamp.jpg", label: "Lámpara", art: "lamp" },
  { src: "/products/keyboard.jpg", label: "Teclado", art: "keyboard" },
  { src: "/products/mouse.jpg", label: "Mouse", art: "mouse" },
  { src: "/products/headphones.jpg", label: "Audífonos", art: "headphones" },
  { src: "/products/notebook.jpg", label: "Cuaderno", art: "notebook" },
  { src: "/products/laptop.jpg", label: "Portátil", art: "laptop" },
  { src: "/products/workspace.jpg", label: "Organizador", art: "organizer" },
  { src: "/products/box.jpg", label: "Caja (otro)", art: "box" },
];
export const defaultDrawing = "/products/box.jpg";

export function pieceOf(product: { slug: string; images: string[] }): {
  art: Art;
  size: Size | null;
} {
  const art = Object.hasOwn(measured, product.slug)
    ? measured[product.slug]
    : undefined;
  if (art) return { art, size: artSizes[art] };
  const chosen = drawings.find(({ src }) => src === product.images[0]);
  return { art: chosen?.art ?? "box", size: null };
}

export const cm = (value: number) => value.toLocaleString("es-CL");
export const footprint = ({ width, depth }: Size) =>
  `${cm(width)}\u00a0×\u00a0${cm(depth)}\u00a0cm`;
