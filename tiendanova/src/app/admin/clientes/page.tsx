import type { Metadata } from "next";
import Link from "next/link";
import { panelCustomers } from "@/lib/access";
import { shortDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requirePanel } from "@/lib/session";

export const metadata: Metadata = { title: "Clientes" };
const pageSize = 30;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; p?: string }>;
}) {
  const [panel, search] = await Promise.all([requirePanel(), searchParams]);
  const q = typeof search.q === "string" ? search.q.trim().slice(0, 60) : "";
  const contains = { contains: q, mode: "insensitive" as const };
  const where = {
    AND: [
      panelCustomers(panel),
      q ? { OR: [{ name: contains }, { email: contains }] } : {},
    ],
  };
  const count = await db.user.count({ where });
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(Number(search.p)) || 1), pages);
  const customers = await db.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: pageSize,
    skip: (page - 1) * pageSize,
    select: {
      id: true,
      name: true,
      email: true,
      sample: true,
      temporary: true,
    },
  });
  const totals = await db.order.groupBy({
    by: ["userId"],
    where: {
      userId: { in: customers.map(({ id }) => id) },
      status: { notIn: ["CANCELLED", "RETURNED"] },
    },
    _sum: { total: true },
    _count: true,
    _max: { createdAt: true },
  });
  const byUser = new Map(totals.map((row) => [row.userId, row]));
  const link = (p: number) =>
    `/admin/clientes?${new URLSearchParams({ ...(q && { q }), p: String(p) })}`;
  return (
    <>
      <h1>Clientes</h1>
      <form className="filters" action="/admin/clientes" role="search">
        <div className="field grow">
          <label htmlFor="q">Buscar por nombre o correo</label>
          <input id="q" name="q" type="search" maxLength={60} defaultValue={q} />
        </div>
        <button className="button">Buscar</button>
        {q && (
          <Link className="button quiet" href="/admin/clientes">
            Quitar filtros
          </Link>
        )}
      </form>
      {customers.length ? (
        <table className="cards">
          <thead>
            <tr>
              <th scope="col">Cliente</th>
              <th scope="col">Correo</th>
              <th scope="col" className="num">
                Pedidos
              </th>
              <th scope="col" className="num">
                Comprado
              </th>
              <th scope="col">Última compra</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((customer) => {
              const row = byUser.get(customer.id);
              return (
                <tr key={customer.id}>
                  <th scope="row">
                    <Link href={`/admin/pedidos?cliente=${customer.id}`}>
                      {customer.name}
                    </Link>
                    {customer.sample && <span className="mark">Ejemplo</span>}
                    {customer.id === panel.userId && (
                      <span className="mark own">Tú</span>
                    )}
                  </th>
                  <td data-label="Correo">
                    {customer.temporary ? "Cuenta temporal" : customer.email}
                  </td>
                  <td data-label="Pedidos" className="num">
                    {row?._count ?? 0}
                  </td>
                  <td data-label="Comprado" className="num">
                    {money(row?._sum.total ?? 0)}
                  </td>
                  <td data-label="Última compra">
                    {row?._max.createdAt
                      ? shortDate(row._max.createdAt)
                      : "Sin compras"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <p>
            {q
              ? `Ningún cliente coincide con «${q}».`
              : "Todavía no hay clientes registrados."}
          </p>
        </div>
      )}
      <p className="small muted">
        No se cuentan los pedidos cancelados ni devueltos.
      </p>
      {pages > 1 && (
        <nav className="pagination" aria-label="Paginación de clientes">
          {page > 1 && (
            <Link className="button" href={link(page - 1)}>
              Anterior
            </Link>
          )}
          <span>
            Página {page} de {pages}
          </span>
          {page < pages && (
            <Link className="button" href={link(page + 1)}>
              Siguiente
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
