import {
  Prisma,
  type Actor,
  type PrismaClient,
  type Status,
  type StockReason,
} from "@prisma/client";
import { checkoutSchema, type AddressInput } from "./validation";
import { visibleTo } from "./access";
import { money } from "./money";

export class CommerceError extends Error {}

type Tx = Prisma.TransactionClient;
export const maxOrdersPerHour = 12;
export const returnDays = 30;
const day = 86_400_000;

export const shortId = (id: string) => id.slice(-8).toUpperCase();

export function calculateTotal(lines: { price: number; quantity: number }[]) {
  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
}

export function variantPrice(basePrice: number, adjustment: number) {
  const price = basePrice + adjustment;
  if (!Number.isSafeInteger(price) || price < 1)
    throw new CommerceError("La variante no tiene un precio válido.");
  return price;
}

/** Lo que ve un cliente en el catálogo: precio más bajo y si queda algo. */
export function offer(product: {
  price: number;
  stock: number;
  variants: { priceAdjustment: number; stock: number }[];
}) {
  const options = [
    // Con variantes, la versión estándar solo se ofrece si tiene unidades.
    ...(product.stock > 0 || !product.variants.length
      ? [{ price: product.price, stock: product.stock }]
      : []),
    ...product.variants.map((variant) => ({
      price: product.price + variant.priceAdjustment,
      stock: variant.stock,
    })),
  ];
  const prices = options.map((option) => option.price);
  return {
    from: Math.min(...prices),
    varies: new Set(prices).size > 1,
    stock: options.reduce((sum, option) => sum + option.stock, 0),
  };
}

export function nextStatus(status: Status) {
  if (status === "PAID") return "SHIPPED";
  if (status === "SHIPPED") return "DELIVERED";
  return null;
}

export function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

type StockChange = {
  productId: string;
  variantId: string | null;
  delta: number;
  reason: StockReason;
  note?: string | null;
  orderId?: string;
};

/**
 * Único camino para mover stock. La condición viaja en el UPDATE, así que dos
 * operaciones simultáneas nunca dejan unidades negativas ni se pisan.
 * Devuelve false si no alcanza el stock o el artículo no existe.
 */
export async function moveStock(tx: Tx, change: StockChange) {
  const { productId, variantId, delta, reason, note, orderId } = change;
  const enough = delta < 0 ? { gte: -delta } : undefined;
  let balance: number;
  try {
    const updated = variantId
      ? await tx.productVariant.update({
          where: { id: variantId, productId, stock: enough },
          data: { stock: { increment: delta } },
          select: { stock: true },
        })
      : await tx.product.update({
          where: { id: productId, stock: enough },
          data: { stock: { increment: delta } },
          select: { stock: true },
        });
    balance = updated.stock;
  } catch (error) {
    if (isPrismaError(error, "P2025")) return false;
    throw error;
  }
  await tx.stockMovement.create({
    data: {
      productId,
      variantId,
      delta,
      balance,
      reason,
      note: note || null,
      orderId,
    },
  });
  return true;
}

const record = (
  tx: Tx,
  orderId: string,
  status: Status,
  actor: Actor,
  note?: string | null,
) =>
  tx.orderEvent.create({
    data: { orderId, status, actor, note: note || null },
  });

// Mismo orden de bloqueo en compras y reposiciones para no provocar interbloqueos.
const stockOrder = (
  a: { productId: string; variantId: string | null },
  b: { productId: string; variantId: string | null },
) =>
  a.productId < b.productId
    ? -1
    : a.productId > b.productId
      ? 1
      : (a.variantId ?? "") < (b.variantId ?? "")
        ? -1
        : 1;

async function returnUnits(
  tx: Tx,
  order: {
    id: string;
    items: {
      productId: string;
      variantId: string | null;
      quantity: number;
      tookStock: boolean;
    }[];
  },
  reason: "CANCELLATION" | "RETURN",
) {
  // Solo vuelve lo que salió: las compras de demostración no descuentan.
  const taken = order.items.filter((item) => item.tookStock);
  for (const item of taken.sort(stockOrder)) {
    const moved = await moveStock(tx, {
      productId: item.productId,
      variantId: item.variantId,
      delta: item.quantity,
      reason,
      orderId: order.id,
    });
    if (!moved)
      throw new CommerceError(
        "No pudimos reponer el inventario de este pedido.",
      );
  }
}

const soldOut = (quantity: number, name: string) =>
  `Ya no quedan ${quantity} unidades de ${name}. Ajusta la cantidad en tu carrito.`;

export async function placeOrder(
  db: PrismaClient,
  userId: string,
  raw: unknown,
) {
  const request = checkoutSchema.safeParse(raw);
  if (!request.success)
    throw new CommerceError(
      "Selecciona una dirección de entrega y un resultado para el pago de prueba.",
    );
  const { key, addressId, payment, seen } = request.data;
  const coupon = request.data.coupon.toUpperCase();
  const where = { userId_checkoutKey: { userId, checkoutKey: key } };
  const previous = await db.order.findUnique({ where });
  if (previous) return previous;
  if (coupon && coupon !== "DEMO10")
    throw new CommerceError(
      `El cupón «${coupon}» no existe. Prueba con DEMO10 o deja el campo vacío.`,
    );
  if (payment === "decline")
    throw new CommerceError(
      "El pago simulado fue rechazado, como lo pediste. No se creó el pedido y tu carrito sigue igual.",
    );

  try {
    return await db.$transaction(async (tx) => {
      // Bloquea al cliente: su carrito y sus compras pasan de a una.
      const [buyer] = await tx.$queryRaw<
        { temporary: boolean }[]
      >`SELECT temporary FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const existing = await tx.order.findUnique({ where });
      if (existing) return existing;

      const recent = await tx.order.count({
        where: { userId, createdAt: { gte: new Date(Date.now() - 3_600_000) } },
      });
      if (recent >= maxOrdersPerHour)
        throw new CommerceError(
          `Llegaste al máximo de ${maxOrdersPerHour} compras de prueba por hora. Inténtalo más tarde.`,
        );
      const saved = await tx.address.findFirst({
        where: { id: addressId, userId },
      });
      if (!saved)
        throw new CommerceError("Selecciona una dirección de tu cuenta.");
      const cart = await tx.cartItem.findMany({ where: { userId } });
      if (!cart.length) throw new CommerceError("El carrito está vacío.");
      if (
        cart.length > 20 ||
        cart.some(({ quantity }) => quantity < 1 || quantity > 25)
      ) {
        throw new CommerceError("Revisa las cantidades del carrito.");
      }
      const lines = cart
        .map(({ variantId, ...line }) => ({
          ...line,
          variantId: variantId === "base" ? null : variantId,
        }))
        .sort(stockOrder);

      const orderId = crypto.randomUUID();
      const items: {
        productId: string;
        name: string;
        price: number;
        quantity: number;
        variantId: string | null;
        variantName: string | null;
        tookStock: boolean;
      }[] = [];
      for (const line of lines) {
        const product = await tx.product.findFirst({
          where: { id: line.productId, ...visibleTo(userId) },
          select: { name: true, price: true, stock: true, ownerId: true },
        });
        const variant = line.variantId
          ? await tx.productVariant.findFirst({
              where: {
                id: line.variantId,
                productId: line.productId,
                active: true,
              },
              select: { name: true, priceAdjustment: true, stock: true },
            })
          : null;
        if (!product || (line.variantId && !variant))
          throw new CommerceError(
            "Un producto de tu carrito ya no está a la venta. Quítalo para continuar.",
          );
        // Una cuenta de demostración exige que haya unidades, como cualquier
        // compra, pero no gasta las de la tienda: son de todos los visitantes.
        const tookStock = !(buyer?.temporary && product.ownerId === null);
        if (!tookStock && (variant ?? product).stock < line.quantity)
          throw new CommerceError(soldOut(line.quantity, product.name));
        items.push({
          tookStock,
          productId: line.productId,
          variantId: line.variantId,
          variantName: variant?.name ?? null,
          name: product.name,
          price: variantPrice(product.price, variant?.priceAdjustment ?? 0),
          quantity: line.quantity,
        });
      }
      const subtotal = calculateTotal(items);
      if (seen !== undefined && seen !== subtotal)
        throw new CommerceError(
          `Los precios cambiaron mientras comprabas. El subtotal ahora es ${money(subtotal)}. Revísalo y vuelve a confirmar.`,
        );

      const address: AddressInput = {
        label: saved.label,
        street: saved.street,
        city: saved.city,
        region: saved.region,
      };
      const discount = coupon === "DEMO10" ? Math.floor(subtotal / 10) : 0;
      const order = await tx.order.create({
        data: {
          id: orderId,
          userId,
          checkoutKey: key,
          total: subtotal - discount,
          discount,
          coupon: coupon || null,
          address,
          items: { create: items },
        },
      });
      for (const item of items) {
        if (!item.tookStock) continue;
        const moved = await moveStock(tx, {
          productId: item.productId,
          variantId: item.variantId,
          delta: -item.quantity,
          reason: "SALE",
          orderId,
        });
        if (!moved) throw new CommerceError(soldOut(item.quantity, item.name));
      }
      await record(tx, orderId, "PAID", "CUSTOMER");
      await tx.cartItem.deleteMany({ where: { userId } });
      return order;
    });
  } catch (error) {
    if (isPrismaError(error, "P2002")) {
      const existing = await db.order.findUnique({ where });
      if (existing) return existing;
    }
    throw error;
  }
}

/**
 * Cancela una sola vez un pedido pagado y devuelve las unidades. `scope` limita
 * qué pedidos puede tocar quien llama (los suyos, o los de su panel).
 */
export async function cancelOrder(
  db: PrismaClient,
  scope: Prisma.OrderWhereInput,
  orderId: string,
  actor: Actor = "CUSTOMER",
  note?: string,
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { AND: [{ id: orderId }, scope] },
      include: { items: true },
    });
    if (!order) throw new CommerceError("Pedido no encontrado.");
    const changed = await tx.order.updateMany({
      where: { id: orderId, status: "PAID" },
      data: { status: "CANCELLED" },
    });
    if (!changed.count) {
      const current = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
      });
      if (current.status === "CANCELLED") return current;
      throw new CommerceError("Solo se puede cancelar antes del despacho.");
    }
    await returnUnits(tx, order, "CANCELLATION");
    await record(tx, orderId, "CANCELLED", actor, note);
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

/** Avanza un pedido un paso, solo si sigue en el estado que vio la tienda. */
export async function advanceOrder(
  db: PrismaClient,
  scope: Prisma.OrderWhereInput,
  input: {
    id: string;
    expected: Status;
    carrier?: string;
    trackingCode?: string;
  },
) {
  const status = nextStatus(input.expected);
  if (!status) throw new CommerceError("Este pedido ya no puede avanzar.");
  return db.$transaction(async (tx) => {
    const changed = await tx.order.updateMany({
      where: { AND: [{ id: input.id, status: input.expected }, scope] },
      data: {
        status,
        ...(status === "SHIPPED" && {
          carrier: input.carrier || null,
          trackingCode: input.trackingCode || null,
        }),
      },
    });
    if (!changed.count)
      throw new CommerceError(
        "El pedido cambió de estado o no puedes modificarlo. Actualiza la página para ver cómo quedó.",
      );
    await record(tx, input.id, status, "STORE");
    return status;
  });
}

/** Desde cuándo corre el plazo: la entrega, o la compra en pedidos antiguos. */
export function returnDeadline(order: {
  createdAt: Date;
  events: { status: Status; createdAt: Date }[];
}) {
  const delivered = order.events.find((event) => event.status === "DELIVERED");
  return new Date(
    (delivered?.createdAt ?? order.createdAt).getTime() + returnDays * day,
  );
}

/** Una devolución por pedido entregado, pedida por su titular. */
export async function requestReturn(
  db: PrismaClient,
  userId: string,
  orderId: string,
  reason: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findFirst({
      where: { id: orderId, userId },
      include: {
        returnRequest: true,
        events: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!order) throw new CommerceError("Pedido no encontrado.");
    if (order.returnRequest) return order.returnRequest;
    if (order.status !== "DELIVERED")
      throw new CommerceError(
        "La devolución se puede solicitar después de la entrega.",
      );
    if (returnDeadline(order) < new Date())
      throw new CommerceError(
        `El plazo de devolución de ${returnDays} días terminó.`,
      );
    const created = await tx.returnRequest.create({
      data: { orderId, userId, reason },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { status: "RETURN_REQUESTED" },
    });
    await record(tx, orderId, "RETURN_REQUESTED", "CUSTOMER");
    return created;
  });
}

/** Resuelve una devolución una sola vez; al aprobarla repone el stock exacto. */
export async function resolveReturn(
  db: PrismaClient,
  scope: Prisma.OrderWhereInput,
  requestId: string,
  decision: "APPROVED" | "REJECTED",
  adminNote: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ReturnRequest" WHERE id = ${requestId} FOR UPDATE`;
    const request = await tx.returnRequest.findFirst({
      where: { id: requestId, order: scope },
      include: { order: { include: { items: true } } },
    });
    if (!request) throw new CommerceError("Solicitud no encontrada.");
    if (request.status !== "REQUESTED") {
      if (request.status === decision) return request;
      throw new CommerceError("La solicitud ya fue resuelta.");
    }
    if (request.order.status !== "RETURN_REQUESTED")
      throw new CommerceError("El pedido ya no admite esta decisión.");

    const resolved = await tx.returnRequest.update({
      where: { id: requestId },
      data: {
        status: decision,
        adminNote: adminNote || null,
        resolvedAt: new Date(),
      },
    });
    if (decision === "APPROVED") await returnUnits(tx, request.order, "RETURN");
    const status = decision === "APPROVED" ? "RETURNED" : "DELIVERED";
    await tx.order.update({
      where: { id: request.orderId },
      data: { status },
    });
    await record(
      tx,
      request.orderId,
      status,
      "STORE",
      decision === "REJECTED" ? "Devolución rechazada" : null,
    );
    return resolved;
  });
}
