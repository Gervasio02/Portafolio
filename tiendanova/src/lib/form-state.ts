import type { ZodError } from "zod";

export type FormState = {
  error?: string;
  success?: string;
  /** Mensaje por campo; la clave es el atributo `name` del control. */
  fields?: Record<string, string>;
};

/** Convierte los errores de Zod en un mensaje junto a cada campo. */
export function problems(error: ZodError): FormState {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const name = String(issue.path[0] ?? "");
    if (name && !fields[name]) fields[name] = issue.message;
  }
  const count = Object.keys(fields).length;
  return {
    error:
      count === 1
        ? "Hay un campo por corregir."
        : count
          ? `Hay ${count} campos por corregir.`
          : "Revisa los datos e inténtalo otra vez.",
    fields,
  };
}

const returnPaths = {
  carrito: "/carrito",
  cuenta: "/cuenta",
  panel: "/admin",
} as const;
/** Solo destinos conocidos: nunca una URL que venga del navegador. */
export const returnPath = (value: unknown) =>
  typeof value === "string" && Object.hasOwn(returnPaths, value)
    ? returnPaths[value as keyof typeof returnPaths]
    : "/";
