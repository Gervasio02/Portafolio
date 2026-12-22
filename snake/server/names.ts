const reserved = new Set([
  "admin",
  "administrador",
  "administradora",
  "moderador",
  "moderadora",
  "moderacion",
  "soporte",
  "sistema",
  "snake",
  "gervasio",
  "gervasiotorres",
  "invitado",
  "visita",
  "demo",
]);
// Se buscan en cualquier parte del nombre.
const anywhere = [
  "conchetumare",
  "conchatumadre",
  "culiao",
  "culiado",
  "maricon",
  "mierda",
  "hitler",
  "nigger",
  "fuck",
];
// Solo como palabra completa: «puta» también está dentro de «computador».
const wholeWord = new Set(["puta", "puto", "ctm", "nazi", "pene", "perkin"]);

const leet: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
};

/** Motivo por el que un nombre no se acepta, o null si está bien. */
export function nameProblem(name: string): string | null {
  const lower = name.toLowerCase();
  const plain = lower.replace(/[013457]/g, (c) => leet[c]);
  const joined = plain.replace(/_/g, "");
  if (reserved.has(lower.replace(/_/g, "")) || reserved.has(joined))
    return "Ese nombre está reservado. Prueba con otro.";
  if (
    anywhere.some((word) => joined.includes(word)) ||
    [...plain.split("_"), ...lower.split(/[_\d]+/)].some((word) =>
      wholeWord.has(word),
    )
  )
    return "Ese nombre se vería mal en el ranking. Prueba con otro.";
  return null;
}
