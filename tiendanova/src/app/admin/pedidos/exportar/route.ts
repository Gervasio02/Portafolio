import { shortId } from "@/lib/commerce";
import { dayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { orderFilters } from "@/lib/order-filters";
import { csvCell } from "@/lib/sales";
import { requirePanel } from "@/lib/session";
import { statusNames } from "@/lib/validation";

const maxRows = 5000;

export async function GET(request: Request) {
  const panel = await requirePanel();
  const search = Object.fromEntries(new URL(request.url).searchParams);
  const orders = await db.order.findMany({
    where: orderFilters(panel, search).where,
    orderBy: { createdAt: "desc" },
    take: maxRows,
    include: { user: { select: { name: true } }, items: true },
  });
  const rows: (string | number)[][] = [
    ["Pedido", "Fecha", "Cliente", "Estado", "Productos", "Descuento", "Total"],
    ...orders.map((order) => [
      shortId(order.id),
      dayKey(order.createdAt),
      order.user.name,
      statusNames[order.status],
      order.items
        .map(
          (item) =>
            `${item.quantity} x ${item.name}${item.variantName ? ` (${item.variantName})` : ""}`,
        )
        .join("; "),
      order.discount,
      order.total,
    ]),
  ];
  // BOM y punto y coma: Excel en español lo abre con tildes y columnas correctas.
  const body = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pedidos-${dayKey(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
