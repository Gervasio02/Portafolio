import Link from "next/link";
import { SalesChart } from "@/components/sales-chart";
import {
  editableOrders,
  editableProducts,
  panelOrders,
  panelProducts,
} from "@/lib/access";
import { shortId } from "@/lib/commerce";
import { shortDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { parsePeriod, periods, summarizeSales } from "@/lib/sales";
import { requirePanel } from "@/lib/session";

const day = 86_400_000;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>;
}) {
  const [panel, { dias }] = await Promise.all([requirePanel(), searchParams]);
  const period = parsePeriod(dias);
  const now = new Date();
  const since = new Date(now.getTime() - (2 * period + 1) * day);
  const sold = {
    AND: [panelOrders(panel)],
    status: { notIn: ["CANCELLED", "RETURNED"] as ("CANCELLED" | "RETURNED")[] },
  };
  const [orders, products, toShip, returns] = await Promise.all([
    db.order.findMany({
      where: { ...sold, createdAt: { gte: since } },
      select: { createdAt: true, total: true },
    }),
    db.product.findMany({
      where: { active: true, ...panelProducts(panel) },
      select: {
        id: true,
        name: true,
        stock: true,
        minStock: true,
        variants: {
          where: { active: true },
          select: { id: true, name: true, stock: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    db.order.findMany({
      where: { status: "PAID", ...editableOrders(panel) },
      orderBy: { createdAt: "asc" },
      take: 5,
      include: { user: { select: { name: true } } },
    }),
    db.returnRequest.count({
      where: { status: "REQUESTED", order: editableOrders(panel) },
    }),
  ]);
  const sales = summarizeSales(orders, period, now);
  const firstDay = new Date(`${sales.days[0].key}T04:00:00Z`);
  const best = await db.orderItem.groupBy({
    by: ["productId", "name"],
    where: { order: { ...sold, createdAt: { gte: firstDay } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: 5,
  });
  const low = products
    .flatMap((product) => {
      const places = product.variants.length
        ? product.variants
        : [{ id: "base", name: "", stock: product.stock }];
      return places
        .filter((place) => place.stock <= product.minStock)
        .map((place) => ({
          key: place.id + product.id,
          id: product.id,
          name: place.name ? `${product.name}, ${place.name}` : product.name,
          stock: place.stock,
        }));
    })
    .sort((a, b) => a.stock - b.stock);
  const editable = await db.product.count({ where: editableProducts(panel) });
  const top = best[0]?._sum.quantity ?? 1;
  return (
    <>
      <div className="heading">
        <h1>Resumen</h1>
        <nav className="tabs" aria-label="Período">
          {periods.map((option) => (
            <Link
              key={option}
              href={`/admin?dias=${option}`}
              aria-current={option === period ? "page" : undefined}
            >
              {option} días
            </Link>
          ))}
        </nav>
      </div>
      <section aria-labelledby="sales-title" className="block">
        <h2 id="sales-title">Ventas simuladas de los últimos {period} días</h2>
        <dl className="figures">
          <div className="lead-figure">
            <dt>Vendido</dt>
            <dd>{money(sales.total)}</dd>
            <dd className="small muted">
              {sales.change === null
                ? "Sin ventas en el período anterior"
                : sales.change === 0
                  ? "Igual que el período anterior"
                  : `${Math.abs(sales.change)} % ${sales.change > 0 ? "más" : "menos"} que los ${period} días anteriores`}
            </dd>
          </div>
          <div>
            <dt>Pedidos</dt>
            <dd>{sales.count}</dd>
          </div>
          <div>
            <dt>Promedio por pedido</dt>
            <dd>{money(sales.average)}</dd>
          </div>
        </dl>
        <SalesChart
          days={sales.days.map(({ key, sales }) => ({
            key,
            sales,
            label: shortDate(new Date(`${key}T12:00:00Z`)),
          }))}
        />
        <p className="small muted">
          No incluye pedidos cancelados ni devueltos.
        </p>
      </section>
      <div className="columns">
        <section aria-labelledby="ship-title" className="block">
          <h2 id="ship-title">Por despachar</h2>
          {toShip.length ? (
            <ul className="rows">
              {toShip.map((order) => (
                <li key={order.id}>
                  <Link href={`/admin/pedidos/${order.id}`} className="line">
                    <span>
                      <strong>{shortId(order.id)}</strong> {order.user.name}
                    </span>
                    <span>{money(order.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              No tienes pedidos esperando despacho.{" "}
              {panel.demo && (
                <>
                  <Link href="/#catalogo">Compra algo en la tienda</Link> y
                  aparecerá aquí.
                </>
              )}
            </p>
          )}
          {returns > 0 && (
            <p>
              <Link href="/admin/devoluciones">
                {returns === 1
                  ? "Hay 1 devolución por revisar"
                  : `Hay ${returns} devoluciones por revisar`}
              </Link>
            </p>
          )}
        </section>
        <section aria-labelledby="low-title" className="block">
          <h2 id="low-title">Stock bajo</h2>
          {low.length ? (
            <ul className="rows">
              {low.slice(0, 6).map((item) => (
                <li key={item.key}>
                  <Link href={`/admin/productos/${item.id}`} className="line">
                    <span>{item.name}</span>
                    <strong className={item.stock ? "" : "bad-text"}>
                      {item.stock
                        ? `${item.stock} ${item.stock === 1 ? "unidad" : "unidades"}`
                        : "Agotado"}
                    </strong>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Ningún producto está bajo su nivel de aviso.
            </p>
          )}
          {low.length > 6 && (
            <Link href="/admin/productos?ver=bajo">
              Ver los {low.length} artículos
            </Link>
          )}
        </section>
        <section aria-labelledby="best-title" className="block">
          <h2 id="best-title">Más vendidos</h2>
          {best.length ? (
            <ol className="ranking">
              {best.map((item) => (
                <li key={item.productId + item.name}>
                  <span>{item.name}</span>
                  <strong>{item._sum.quantity}</strong>
                  <i
                    aria-hidden
                    style={{
                      width: `${((item._sum.quantity ?? 0) / top) * 100}%`,
                    }}
                  />
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">Sin ventas en este período.</p>
          )}
        </section>
      </div>
      {!editable && (
        <p>
          <Link href="/admin/productos/nuevo" className="button main">
            Crear tu primer producto
          </Link>
        </p>
      )}
    </>
  );
}
