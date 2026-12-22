import { dayKey } from "./dates";

const day = 86_400_000;
export const periods = [7, 30, 90] as const;
export type Period = (typeof periods)[number];
export const parsePeriod = (value: unknown): Period =>
  periods.find((period) => String(period) === value) ?? 30;

type Sale = { createdAt: Date; total: number };

/**
 * Ventas por día calendario chileno, del más antiguo al de hoy, y el total del
 * período anterior de igual largo para comparar.
 */
export function summarizeSales(orders: Sale[], period: Period, now: Date) {
  // Desde el mediodía UTC de la fecha: los cambios de hora no repiten ni saltan días.
  const today = Date.parse(`${dayKey(now)}T12:00:00Z`);
  const keys = Array.from({ length: period }, (_, index) =>
    new Date(today - (period - 1 - index) * day).toISOString().slice(0, 10),
  );
  const first = keys[0];
  const beforeFirst = new Date(today - (2 * period - 1) * day)
    .toISOString()
    .slice(0, 10);
  const totals = new Map(keys.map((key) => [key, 0]));
  let total = 0;
  let count = 0;
  let previous = 0;
  for (const order of orders) {
    const key = dayKey(order.createdAt);
    if (totals.has(key)) {
      totals.set(key, totals.get(key)! + order.total);
      total += order.total;
      count++;
    } else if (key >= beforeFirst && key < first) previous += order.total;
  }
  return {
    days: keys.map((key) => ({ key, sales: totals.get(key)! })),
    total,
    count,
    average: count ? Math.round(total / count) : 0,
    change: previous ? Math.round(((total - previous) / previous) * 100) : null,
  };
}

/** Celda CSV segura: comillas dobladas y sin fórmulas al abrirla en Excel. */
export function csvCell(value: string | number) {
  const text = String(value);
  const safe =
    typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
