import type { Metadata } from "next";
import Link from "next/link";
import { Status } from "@prisma/client";
import { shortId } from "@/lib/commerce";
import { shortDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { orderFilters, type OrderSearch } from "@/lib/order-filters";
import { requirePanel } from "@/lib/session";
import { statusNames } from "@/lib/validation";

export const metadata: Metadata = { title: "Pedidos" };
const pageSize = 25;

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrderSearch>;
}) {
  const [panel, search] = await Promise.all([requirePanel(), searchParams]);
  const { status, q, customer, base, where } = orderFilters(panel, search);
  const [groups, client] = await Promise.all([
    db.order.groupBy({ by: ["status"], where: base, _count: true }),
    customer
      ? db.order.findFirst({
          where: base,
          select: { user: { select: { name: true } } },
        })
      : null,
  ]);
  const counts = new Map(groups.map((row) => [row.status, row._count]));
  const all = groups.reduce((sum, row) => sum + row._count, 0);
  const total = status ? (counts.get(status) ?? 0) : all;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(Number(search.p)) || 1), pages);
  const orders = await db.order.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: pageSize,
    skip: (page - 1) * pageSize,
    include: {
      user: { select: { id: true, name: true, sample: true } },
      items: { select: { quantity: true } },
    },
  });
  const link = (change: { estado?: string; p?: number }, path = "") => {
    const params = new URLSearchParams();
    const next = "estado" in change ? change.estado : status;
    if (next) params.set("estado", next);
    if (q) params.set("q", q);
    if (customer) params.set("cliente", customer);
    if (change.p && change.p > 1) params.set("p", String(change.p));
    return `/admin/pedidos${path}?${params}`;
  };
  return (
    <>
      <div className="heading">
        <h1>Pedidos</h1>
        {total > 0 && (
          <a className="button" href={link({}, "/exportar")} download>
            Descargar CSV
          </a>
        )}
      </div>
      <form className="filters" action="/admin/pedidos" role="search">
        {status && <input type="hidden" name="estado" value={status} />}
        <div className="field grow">
          <label htmlFor="q">
            Buscar por código, cliente, producto o seguimiento
          </label>
          <input
            id="q"
            name="q"
            type="search"
            maxLength={60}
            defaultValue={q}
          />
        </div>
        <button className="button">Buscar</button>
        {(q || customer) && (
          <Link className="button quiet" href="/admin/pedidos">
            Quitar filtros
          </Link>
        )}
      </form>
      {customer && client && (
        <p>
          Solo los pedidos de <strong>{client.user.name}</strong>
        </p>
      )}
      <nav className="tabs" aria-label="Filtrar pedidos por estado">
        <Link
          href={link({ estado: undefined })}
          aria-current={!status ? "page" : undefined}
        >
          Todos ({all})
        </Link>
        {Object.values(Status).map((name) => (
          <Link
            key={name}
            href={link({ estado: name })}
            aria-current={status === name ? "page" : undefined}
          >
            {statusNames[name]} ({counts.get(name) ?? 0})
          </Link>
        ))}
      </nav>
      {orders.length ? (
        <table className="cards">
          <thead>
            <tr>
              <th scope="col">Pedido</th>
              <th scope="col">Cliente</th>
              <th scope="col">Fecha</th>
              <th scope="col" className="num">
                Unidades
              </th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <th scope="row">
                  <Link
                    href={`/admin/pedidos/${order.id}`}
                    data-guia={
                      panel.demo && order.user.id === panel.userId
                        ? "pedido-propio"
                        : undefined
                    }
                  >
                    {shortId(order.id)}
                  </Link>
                </th>
                <td data-label="Cliente">
                  {order.user.name}
                  {order.user.sample && <span className="mark">Ejemplo</span>}
                </td>
                <td data-label="Fecha">{shortDate(order.createdAt)}</td>
                <td data-label="Unidades" className="num">
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)}
                </td>
                <td data-label="Total" className="num">
                  {money(order.total)}
                </td>
                <td data-label="Estado">
                  <span className={`status ${order.status}`}>
                    {statusNames[order.status]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <p>
            {q
              ? `Ningún pedido coincide con «${q}».`
              : status
                ? `No hay pedidos en estado «${statusNames[status]}».`
                : "Todavía no hay pedidos."}
          </p>
        </div>
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label="Paginación de pedidos">
          {page > 1 && (
            <Link className="button" href={link({ p: page - 1 })}>
              Anterior
            </Link>
          )}
          <span>
            Página {page} de {pages}
          </span>
          {page < pages && (
            <Link className="button" href={link({ p: page + 1 })}>
              Siguiente
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
