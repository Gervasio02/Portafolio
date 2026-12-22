import type { Prisma } from "@prisma/client";

/**
 * Reglas de quién ve y quién modifica. Están juntas para que ninguna página ni
 * acción invente la suya.
 *
 * - Un producto sin dueño es de la tienda; con dueño, solo existe para esa cuenta.
 * - ADMIN gestiona toda la tienda.
 * - DEMO mira la tienda y los clientes de ejemplo, pero solo modifica lo propio:
 *   sus productos privados y sus pedidos. Nunca ve datos de otros visitantes.
 */
export type Panel = { userId: string; demo: boolean };

/** Productos que esta persona puede ver y comprar en la tienda. */
export const visibleTo = (userId: string | null) =>
  ({
    active: true,
    // Con null no se agrega la segunda condición: un `undefined` en Prisma
    // significaría «cualquier dueño».
    OR: userId ? [{ ownerId: null }, { ownerId: userId }] : [{ ownerId: null }],
  }) satisfies Prisma.ProductWhereInput;

export const panelProducts = ({
  userId,
  demo,
}: Panel): Prisma.ProductWhereInput =>
  demo
    ? { OR: [{ ownerId: null }, { ownerId: userId }] }
    : { ownerId: null };
export const editableProducts = ({
  userId,
  demo,
}: Panel): Prisma.ProductWhereInput => ({ ownerId: demo ? userId : null });

export const panelOrders = ({ userId, demo }: Panel): Prisma.OrderWhereInput =>
  demo ? { OR: [{ userId }, { user: { sample: true } }] } : {};
export const editableOrders = ({
  userId,
  demo,
}: Panel): Prisma.OrderWhereInput => (demo ? { userId } : {});

export const panelCustomers = ({
  userId,
  demo,
}: Panel): Prisma.UserWhereInput =>
  demo ? { OR: [{ id: userId }, { sample: true }] } : { role: { not: "ADMIN" } };
