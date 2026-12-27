import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelOrder, ReturnRequestForm } from "@/components/customer-forms";
import { OrderItems } from "@/components/order-items";
import { OrderTimeline } from "@/components/order-timeline";
import { returnDays, returnDeadline, shortId } from "@/lib/commerce";
import { longDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { statusNames } from "@/lib/validation";

export const metadata: Metadata = {
  title: "Detalle del pedido",
  robots: { index: false },
};
const returnNames = {
  REQUESTED: "La tienda está revisando tu solicitud.",
  APPROVED:
    "La tienda aprobó la devolución. No hay reembolso: el pago era simulado.",
  REJECTED: "La tienda rechazó la devolución.",
};

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ confirmado?: string }>;
}) {
  const [{ id }, user, { confirmado }] = await Promise.all([
    params,
    requireUser("cuenta"),
    searchParams,
  ]);
  const order = await db.order.findFirst({
    where: { id, userId: user.id },
    include: {
      items: {
        include: { product: { select: { slug: true, images: true } } },
      },
      returnRequest: true,
      events: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) notFound();
  const deadline = returnDeadline(order);
  const request = order.returnRequest;
  return (
    <section className="wrap page sheet">
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/cuenta">Mi cuenta</Link>
      </nav>
      {confirmado === "1" && order.status === "PAID" && (
        <p role="status" className="notice good">
          Compra de prueba confirmada. No se cobró nada.
        </p>
      )}
      <div className="heading">
        <div>
          <h1>Pedido {shortId(order.id)}</h1>
          <p className="muted">Hecho el {longDate(order.createdAt)}</p>
        </div>
        <span className={`status ${order.status}`}>
          {statusNames[order.status]}
        </span>
      </div>
      <div className="split torn">
        <div className="stack loose">
          <OrderTimeline status={order.status} events={order.events} />
          {(order.carrier || order.trackingCode) && (
            <p className="notice info">
              {order.carrier && <>Lo lleva {order.carrier}. </>}
              {order.trackingCode && (
                <>
                  Código de seguimiento: <strong>{order.trackingCode}</strong>
                </>
              )}
            </p>
          )}
          {request && (
            <section className="block" aria-labelledby="return-title">
              <h2 id="return-title">Devolución</h2>
              <p>{returnNames[request.status]}</p>
              <p className="muted">Tu motivo: {request.reason}</p>
              {request.adminNote && (
                <p>Respuesta de la tienda: {request.adminNote}</p>
              )}
            </section>
          )}
          {order.status === "PAID" && (
            <div className="stack">
              <p className="muted">
                Puedes cancelar mientras la tienda no lo despache.
              </p>
              <CancelOrder id={order.id} />
            </div>
          )}
          {order.status === "DELIVERED" &&
            !request &&
            (deadline > new Date() ? (
              <ReturnRequestForm
                orderId={order.id}
                deadline={longDate(deadline)}
              />
            ) : (
              <p className="muted">
                El plazo de {returnDays} días para devolverlo terminó el{" "}
                {longDate(deadline)}.
              </p>
            ))}
        </div>
        <OrderItems order={order} />
      </div>
      <span
        hidden
        data-hecho={
          confirmado === "1" ? "pedido-pagado" : "pedido-pagado pedido-seguido"
        }
      />
    </section>
  );
}
