import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ReturnDecisionForm,
  ShipmentForm,
  StoreCancel,
} from "@/components/admin-forms";
import { OrderItems } from "@/components/order-items";
import { OrderTimeline } from "@/components/order-timeline";
import { panelOrders } from "@/lib/access";
import { shortId } from "@/lib/commerce";
import { dateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { requirePanel } from "@/lib/session";
import { statusNames } from "@/lib/validation";

export const metadata: Metadata = { title: "Pedido" };

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [panel, { id }] = await Promise.all([requirePanel(), params]);
  const order = await db.order.findFirst({
    where: { AND: [{ id }, panelOrders(panel)] },
    include: {
      user: { select: { id: true, name: true, email: true, temporary: true } },
      items: {
        include: { product: { select: { slug: true, images: true } } },
      },
      returnRequest: true,
      events: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) notFound();
  const editable = !panel.demo || order.userId === panel.userId;
  const request = order.returnRequest;
  const mark =
    order.userId === panel.userId || !panel.demo
      ? {
          SHIPPED: "pedido-enviado",
          DELIVERED: "pedido-enviado pedido-entregado",
        }[order.status as string]
      : undefined;
  return (
    <>
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/admin/pedidos">Pedidos</Link>
      </nav>
      <div className="heading">
        <div>
          <h1>Pedido {shortId(order.id)}</h1>
          <p className="muted">
            {dateTime(order.createdAt)}, de{" "}
            <Link href={`/admin/pedidos?cliente=${order.user.id}`}>
              {order.user.name}
            </Link>{" "}
            ({order.user.temporary ? "cuenta temporal" : order.user.email})
          </p>
        </div>
        <span className={`status ${order.status}`}>
          {statusNames[order.status]}
        </span>
      </div>
      <div className="split torn">
        <div className="stack loose">
          {!editable ? (
            <p className="notice info">
              Es un pedido de ejemplo: puedes mirarlo, pero no cambiarlo. Para
              despachar uno, <Link href="/#catalogo">compra en la tienda</Link>{" "}
              y vuelve aquí.
            </p>
          ) : (
            <>
              {(order.status === "PAID" || order.status === "SHIPPED") && (
                <section className="block" aria-labelledby="next-title">
                  <h2 id="next-title">
                    {order.status === "PAID"
                      ? "Despachar"
                      : "Confirmar entrega"}
                  </h2>
                  <ShipmentForm
                    key={order.status}
                    id={order.id}
                    status={order.status}
                  />
                </section>
              )}
              {request?.status === "REQUESTED" && (
                <section className="block" aria-labelledby="return-title">
                  <h2 id="return-title">Devolución solicitada</h2>
                  <blockquote>{request.reason}</blockquote>
                  <ReturnDecisionForm requestId={request.id} />
                </section>
              )}
            </>
          )}
          <OrderTimeline status={order.status} events={order.events} />
          {(order.carrier || order.trackingCode) && (
            <p>
              Transporte: {order.carrier ?? "sin indicar"}. Seguimiento:{" "}
              {order.trackingCode ?? "sin código"}.
            </p>
          )}
          {request && request.status !== "REQUESTED" && (
            <section className="block" aria-labelledby="answer-title">
              <h2 id="answer-title">
                Devolución{" "}
                {request.status === "APPROVED" ? "aprobada" : "rechazada"}
              </h2>
              <p className="muted">Motivo del cliente: {request.reason}</p>
              {request.adminNote && <p>Respuesta: {request.adminNote}</p>}
            </section>
          )}
          {editable && order.status === "PAID" && <StoreCancel id={order.id} />}
        </div>
        <OrderItems order={order} />
      </div>
      <span hidden data-hecho={mark} />
    </>
  );
}
