export const PREFIJO = "muestra-sereno:";

export function leerDe(llave) {
  try {
    return JSON.parse(localStorage.getItem(PREFIJO + llave));
  } catch {
    return null;
  }
}
export function guardarEn(llave, valor) {
  try {
    localStorage.setItem(PREFIJO + llave, JSON.stringify(valor));
  } catch {}
}
export function olvidar(...llaves) {
  try {
    for (const llave of llaves) localStorage.removeItem(PREFIJO + llave);
  } catch {}
}
