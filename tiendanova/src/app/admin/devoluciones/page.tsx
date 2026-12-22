import type { Metadata } from "next";
import Link from "next/link";
import { ReturnDecisionForm } from "@/components/admin-forms";
import { panelOrders } from "@/lib/access";
import { shortId } from "@/lib/commerce";
import { longDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requirePanel } from "@/lib/session";

export const metadata: Metadata = { title: "Devoluciones" };

export default async function ReturnsPage() {
  const panel = await requirePanel();
  const include = {
    order: { select: { id: true, total: true, userId: true } },
    user: { select: { name: true, sample: true } },
  };
  const [open, closed] = await Promise.all([
    db.returnRequest.findMany({
      where: { status: "REQUESTED", order: panelOrders(panel) },
      orderBy: { requestedAt: "asc" },
      take: 50,
      include,
    }),
    db.returnRequest.findMany({
      where: { status: { not: "REQUESTED" }, order: panelOrders(panel) },
      orderBy: { resolvedAt: "desc" },
      take: 25,
      include,
    }),
  ]);
  return (
    <>
      <h1>Devoluciones</h1>
      <h2>Por revisar</h2>
      {open.length ? (
        <ul className="rows">
          {open.map((request) => (
            <li key={request.id} className="return">
              <div>
                <h3>
                  <Link href={`/admin/pedidos/${request.order.id}`}>
                    Pedido {shortId(request.order.id)}
                  </Link>
                </h3>
                <p className="muted small">
                  {request.user.name}
                  {request.user.sample && (
                    <span className="mark">Ejemplo</span>
                  )}
                  , {money(request.order.total)}, solicitada el{" "}
                  {longDate(request.requestedAt)}
                </p>
                <blockquote>{request.reason}</blockquote>
              </div>
              {!panel.demo || request.order.userId === panel.userId ? (
                <ReturnDecisionForm requestId={request.id} />
              ) : (
                <p className="muted small">
                  De ejemplo. Entrega un pedido tuyo y pide su devolución desde
                  «Mi cuenta» para responder una.
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No hay solicitudes por revisar.</p>
      )}
      {closed.length > 0 && (
        <>
          <h2>Resueltas</h2>
          <ul className="rows">
            {closed.map((request) => (
              <li key={request.id}>
                <Link
                  href={`/admin/pedidos/${request.order.id}`}
                  className="line"
                >
                  <span>
                    <strong>{shortId(request.order.id)}</strong>{" "}
                    {request.user.name}
                  </span>
                  <span>
                    {request.status === "APPROVED" ? "Aprobada" : "Rechazada"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
