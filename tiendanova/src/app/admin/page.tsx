import Link from "next/link";
import { SalesChart } from "@/components/sales-chart";
import { Thumb } from "@/components/thumb";
import {
  editableOrders,
  editableProducts,
  panelOrders,
  panelProducts,
} from "@/lib/access";
import { shortId } from "@/lib/commerce";
import { longDate, shortDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { parsePeriod, periods, summarizeSales } from "@/lib/sales";
import { requirePanel } from "@/lib/session";
import { addressSchema } from "@/lib/validation";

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
    status: {
      notIn: ["CANCELLED", "RETURNED"] as ("CANCELLED" | "RETURNED")[],
    },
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
        slug: true,
        name: true,
        images: true,
        ownerId: true,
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
      take: 6,
      include: {
        user: { select: { name: true } },
        items: {
          include: { product: { select: { slug: true, images: true } } },
        },
      },
    }),
    db.returnRequest.findMany({
      where: { status: "REQUESTED", order: editableOrders(panel) },
      orderBy: { requestedAt: "asc" },
      take: 4,
      include: {
        user: { select: { name: true } },
        order: { select: { id: true } },
      },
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
          slug: product.slug,
          image: product.images[0],
          own: panel.demo && product.ownerId === panel.userId,
          name: place.name ? `${product.name}, ${place.name}` : product.name,
          stock: place.stock,
          minStock: product.minStock,
        }));
    })
    .sort((a, b) => Number(b.own) - Number(a.own) || a.stock - b.stock);
  const editable = await db.product.count({ where: editableProducts(panel) });
  const top = best[0]?._sum.quantity ?? 1;
  return (
    <>
      <div className="heading">
        <h1>Trastienda</h1>
        <p>{longDate(now)}. Primero lo que alguien está esperando.</p>
      </div>
      <div className="today">
        <section aria-labelledby="ship-title" className="to-ship">
          <h2 id="ship-title">Por despachar hoy</h2>
          {toShip.length ? (
            <ul className="slips">
              {toShip.map((order) => {
                const address = addressSchema.safeParse(order.address);
                return (
                  <li key={order.id}>
                    <p className="slip-to">
                      <strong>{order.user.name}</strong>
                      {address.success &&
                        ` ${address.data.street}, ${address.data.city}`}
                    </p>
                    <ul>
                      {order.items.map((item) => (
                        <li key={item.id}>
                          <Thumb
                            slug={item.product.slug}
                            image={item.product.images[0]}
                          />
                          {item.quantity} × {item.name}
                        </li>
                      ))}
                    </ul>
                    <p className="slip-foot">
                      <span>
                        {shortId(order.id)}, {shortDate(order.createdAt)}
                      </span>
                      <Link
                        href={`/admin/pedidos/${order.id}`}
                        className="button main"
                        data-guia="por-despachar"
                      >
                        Preparar despacho
                        <span className="sr-only"> de {shortId(order.id)}</span>
                      </Link>
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="done-note">
              Nada por despachar.{" "}
              {panel.demo && (
                <>
                  <Link href="/#mesa">Compra algo en la tienda</Link> y
                  aparecerá aquí.
                </>
              )}
            </p>
          )}
        </section>
        <section aria-labelledby="low-title">
          <h2 id="low-title">Se está acabando</h2>
          {low.length ? (
            <ul className="shelf">
              {low.slice(0, 6).map((item) => (
                <li key={item.key}>
                  <Link href={`/admin/productos/${item.id}`}>
                    <Thumb slug={item.slug} image={item.image} />
                    <span>
                      <strong>{item.name}</strong>
                      <span className={item.stock ? "" : "bad-text"}>
                        {item.stock
                          ? `${item.stock === 1 ? "Queda" : "Quedan"} ${item.stock}, el aviso está en ${item.minStock}`
                          : "Agotado"}
                      </span>
                    </span>
                    {item.own && <span className="mark own">Tuyo</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="done-note">Todo está sobre su nivel de aviso.</p>
          )}
          {low.length > 6 && (
            <Link href="/admin/productos?ver=bajo">
              Ver los {low.length} artículos
            </Link>
          )}
        </section>
        <section aria-labelledby="back-title">
          <h2 id="back-title">Devoluciones por responder</h2>
          {returns.length ? (
            <ul className="claims">
              {returns.map((request) => (
                <li key={request.id}>
                  <blockquote>{request.reason}</blockquote>
                  <p>
                    {request.user.name}, pedido {shortId(request.order.id)}
                  </p>
                  <Link href="/admin/devoluciones" className="button">
                    Responder
                    <span className="sr-only">
                      {" "}
                      la devolución de {shortId(request.order.id)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="done-note">Nadie espera respuesta.</p>
          )}
        </section>
      </div>
      <section
        aria-labelledby="sales-title"
        className="block sales"
        id="ventas"
        data-guia="ventas"
      >
        <div className="heading">
          <h2 id="sales-title">
            Ventas simuladas de los últimos {period} días
          </h2>
          <nav className="tabs" aria-label="Período">
            {periods.map((option) => (
              <Link
                key={option}
                href={`/admin?dias=${option}#ventas`}
                aria-current={option === period ? "page" : undefined}
              >
                {option} días
              </Link>
            ))}
          </nav>
        </div>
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
