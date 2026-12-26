import { z } from "zod";
import { maxUnitPrice } from "./validation";

const item = z.object({
  productId: z.string().min(1).max(40),
  variantId: z.string().min(1).max(40).default("base"),
  variantName: z.string().max(60).optional(),
  slug: z.string().max(80),
  name: z.string().max(80),
  // Clave del dibujo, no un archivo: ver src/lib/pieces.ts.
  image: z.string().regex(/^\/products\/[\w.-]+\.(?:png|jpe?g|webp)$/i),
  price: z.number().int().min(1).max(maxUnitPrice),
  stock: z.number().int().min(0),
  quantity: z.number().int().min(1).max(25),
});
const list = z
  .array(item)
  .max(20)
  .refine(
    (items) =>
      new Set(items.map((line) => `${line.productId}:${line.variantId}`))
        .size === items.length,
  );
export type LocalItem = z.infer<typeof item>;
const KEY = "tiendanova.cart.v1";
const EMPTY = "[]";

export function readCartSnapshot() {
  try {
    return localStorage.getItem(KEY) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}
export const readServerSnapshot = () => EMPTY;
export function parseCart(raw: string): LocalItem[] {
  try {
    const result = list.safeParse(JSON.parse(raw));
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}
export function subscribeCart(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener(KEY, change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener(KEY, change);
  };
}
export function writeLocalCart(lines: LocalItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
    window.dispatchEvent(new Event(KEY));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lleva líneas al carrito de este navegador y devuelve el problema, si hay.
 * «completar» solo agrega lo que falte para llegar a cada cantidad.
 */
export function addLocalLines(
  added: LocalItem[],
  mode: "sumar" | "completar" = "sumar",
): string | null {
  const lines = parseCart(readCartSnapshot());
  for (const line of added) {
    const index = lines.findIndex(
      (item) =>
        item.productId === line.productId && item.variantId === line.variantId,
    );
    const previous = lines[index]?.quantity ?? 0;
    const available = Math.min(25, line.stock);
    const quantity =
      mode === "sumar"
        ? previous + line.quantity
        : Math.max(previous, line.quantity);
    if (quantity > available)
      return previous
        ? `Puedes llevar hasta ${available} de ${line.name} y ya tienes ${previous} en tu carrito.`
        : `Puedes llevar hasta ${available} de ${line.name}.`;
    if (index >= 0) lines[index] = { ...line, quantity };
    else lines.push(line);
  }
  if (lines.length > 20)
    return "Tu carrito puede tener hasta 20 productos distintos.";
  return writeLocalCart(lines)
    ? null
    : "Este navegador no permite guardar el carrito. Crea una cuenta para usarlo.";
}
