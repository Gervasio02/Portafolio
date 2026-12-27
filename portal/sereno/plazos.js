const ZONA = "America/Santiago";
const partes = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const PLANES = { semana: [7, "dias"], mes: [1, "meses"], ano: [12, "meses"], indefinida: null };
export const TOPES = { dias: 3650, meses: 120 };

function pared(t) {
  const p = Object.fromEntries(partes.formatToParts(new Date(t)).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function deChile(local) {
  const antes = local - (pared(local - 86_400_000) - (local - 86_400_000));
  const despues = local - (pared(local + 86_400_000) - (local + 86_400_000));
  return pared(antes) === local || pared(despues) !== local ? antes : despues;
}
export function sumar(desde, cantidad, unidad) {
  const base = Math.floor(desde / 1000) * 1000;
  const local = new Date(pared(base));
  if (unidad === "dias") local.setUTCDate(local.getUTCDate() + cantidad);
  else {
    const dia = local.getUTCDate();
    local.setUTCDate(1);
    local.setUTCMonth(local.getUTCMonth() + cantidad);
    const ultimo = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
    local.setUTCDate(Math.min(dia, ultimo));
  }
  return deChile(local.getTime());
}

export const seSuma = ({ tipo, vence }, ahora = Date.now()) => tipo === "suscripcion" && Boolean(vence) && Date.parse(vence) > ahora;

export function calcular(ficha, { plan, cantidad, unidad, reemplazar = false }, ahora = Date.now()) {
  const suma = seSuma(ficha, ahora) && !reemplazar;
  if (plan === "indefinida") return { vence: null, suma: false };
  const [n, u] = PLANES[plan] ?? [cantidad, unidad];
  if (!Object.hasOwn(TOPES, u ?? "") || !Number.isInteger(n) || n < 1 || n > TOPES[u]) return null;
  return { vence: sumar(suma ? Date.parse(ficha.vence) : ahora, n, u), suma };
}
