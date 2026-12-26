import type { Actor, Status } from "@prisma/client";
import { dateTime } from "@/lib/dates";

type Event = {
  id: string;
  status: Status;
  actor: Actor;
  note: string | null;
  createdAt: Date | null;
};
const titles: Record<Status, string> = {
  PAID: "Pago simulado aprobado",
  SHIPPED: "Pedido enviado",
  DELIVERED: "Pedido entregado",
  CANCELLED: "Pedido cancelado",
  RETURN_REQUESTED: "Devolución solicitada",
  RETURNED: "Devolución aprobada",
};
const next: Partial<Record<Status, Status[]>> = {
  PAID: ["SHIPPED", "DELIVERED"],
  SHIPPED: ["DELIVERED"],
};

/** Lo que ya pasó, con su fecha, y los pasos que faltan. */
export function OrderTimeline({
  status,
  events,
}: {
  status: Status;
  events: Event[];
}) {
  // Los pedidos anteriores al registro de eventos solo conocen algunas fechas.
  const done: Event[] = events.some((event) => event.status === status)
    ? events
    : [
        ...events,
        { id: "actual", status, note: null, actor: "STORE", createdAt: null },
      ];
  return (
    <section className="block follow" aria-labelledby="follow-title">
      <h2 id="follow-title">Seguimiento</h2>
      <ol className="timeline" data-estado={status}>
        {done.map((event, index) => {
          // Un rechazo devuelve el pedido a «entregado»; el hecho es el rechazo.
          const rejected = event.status === "DELIVERED" && event.note;
          return (
            <li
              key={event.id}
              className="done"
              aria-current={index === done.length - 1 ? "step" : undefined}
            >
              <strong>{rejected || titles[event.status]}</strong>
              <span>
                {event.createdAt
                  ? dateTime(event.createdAt)
                  : "Sin fecha registrada"}
              </span>
              {event.note && !rejected && (
                <p>
                  {event.actor === "STORE" && "Motivo de la tienda: "}
                  {event.note}
                </p>
              )}
            </li>
          );
        })}
        {(next[status] ?? []).map((step) => (
          <li key={step}>
            <strong>{titles[step]}</strong>
            <span>Pendiente</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
