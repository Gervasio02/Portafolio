import { Status, type Prisma } from "@prisma/client";
import { panelOrders, type Panel } from "./access";

export type OrderSearch = {
  estado?: string;
  q?: string;
  cliente?: string;
  p?: string;
};
const one = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 60) : "";

/** Filtros del listado y de la exportación: así el CSV trae lo mismo que se ve. */
export function orderFilters(panel: Panel, search: OrderSearch) {
  const status = Object.values(Status).find((name) => name === search.estado);
  const q = one(search.q);
  const customer = one(search.cliente);
  const base: Prisma.OrderWhereInput = {
    AND: [
      panelOrders(panel),
      customer ? { userId: customer } : {},
      q
        ? {
            OR: [
              { id: { endsWith: q.toLowerCase() } },
              { user: { name: { contains: q, mode: "insensitive" } } },
              { trackingCode: { contains: q, mode: "insensitive" } },
              {
                items: { some: { name: { contains: q, mode: "insensitive" } } },
              },
            ],
          }
        : {},
    ],
  };
  return { status, q, customer, base, where: { ...base, status } };
}
