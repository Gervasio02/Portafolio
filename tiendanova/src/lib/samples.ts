import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, Status } from "@prisma/client";
import { calculateTotal, moveStock } from "./commerce";

const day = 86_400_000;
export const temporaryDays = 2;
/** Cuentas temporales vigentes a la vez, entre todos los visitantes. */
export const maxTemporary = 500;

const temporaryStart = (now: Date) =>
  new Date(now.getTime() - temporaryDays * day);
export const isExpired = (
  user: { temporary: boolean; createdAt: Date },
  now = new Date(),
) => user.temporary && user.createdAt < temporaryStart(now);

/** Dirección con la que parte cada cuenta temporal: puede comprar de inmediato. */
export const practiceAddress = {
  label: "Casa",
  street: "Calle de práctica 123",
  city: "Rengo",
  region: "O’Higgins",
};

const people = [
  ["Antonia Fuentes", "Rancagua", "O’Higgins"],
  ["Matías Sepúlveda", "Ñuñoa", "Metropolitana"],
  ["Isidora Vargas", "Viña del Mar", "Valparaíso"],
  ["Tomás Riquelme", "Concepción", "Biobío"],
  ["Catalina Muñoz", "Rengo", "O’Higgins"],
  ["Vicente Araya", "La Serena", "Coquimbo"],
  ["Florencia Soto", "Temuco", "La Araucanía"],
] as const;

/** Generador fijo: los datos de ejemplo salen iguales en cualquier equipo. */
function sequence(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

/** Historia plausible de un pedido hecho hace `age` días. */
function history(age: number, index: number): Status[] {
  if (index % 17 === 5) return ["PAID", "CANCELLED"];
  if (age < 2) return ["PAID"];
  if (age < 5) return ["PAID", "SHIPPED"];
  if (index % 19 === 7)
    return ["PAID", "SHIPPED", "DELIVERED", "RETURN_REQUESTED"];
  return ["PAID", "SHIPPED", "DELIVERED"];
}

/**
 * Crea una vez los clientes y pedidos ficticios que muestra el panel de
 * demostración, y los corre en el tiempo para que siempre haya ventas recientes.
 * Los pedidos de ejemplo no descuentan stock.
 */
export async function ensureSamples(db: PrismaClient, now = new Date()) {
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(410343)`;
      const latest = await tx.order.findFirst({
        where: { user: { sample: true } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (!latest) return createSamples(tx, now);
      const days = Math.floor(
        (now.getTime() - latest.createdAt.getTime()) / day,
      );
      if (days < 1) return;
      await tx.$executeRaw`UPDATE "OrderEvent" e SET "createdAt" = e."createdAt" + make_interval(days => ${days}::int) FROM "Order" o JOIN "User" u ON u.id = o."userId" WHERE e."orderId" = o.id AND u.sample`;
      await tx.$executeRaw`UPDATE "ReturnRequest" r SET "requestedAt" = r."requestedAt" + make_interval(days => ${days}::int) FROM "User" u WHERE u.id = r."userId" AND u.sample`;
      await tx.$executeRaw`UPDATE "Order" o SET "createdAt" = o."createdAt" + make_interval(days => ${days}::int) FROM "User" u WHERE u.id = o."userId" AND u.sample`;
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
}

async function createSamples(tx: Prisma.TransactionClient, now: Date) {
  const products = await tx.product.findMany({
    where: { ownerId: null, active: true },
    orderBy: { slug: "asc" },
    take: 12,
  });
  if (!products.length) return;
  const random = sequence(2026);
  const users = await Promise.all(
    people.map(([name], index) =>
      tx.user.create({
        data: {
          name,
          // Con una parte al azar: nadie puede ocuparlo antes con una cuenta normal.
          email: `cliente-ejemplo-${index + 1}.${randomUUID()}@example.test`,
          // No es un hash: ninguna contraseña puede coincidir con este valor.
          passwordHash: "sin-acceso",
          sample: true,
          createdAt: new Date(now.getTime() - (95 - index) * day),
        },
      }),
    ),
  );
  const orders: Prisma.OrderCreateManyInput[] = [];
  const items: Prisma.OrderItemCreateManyInput[] = [];
  const events: Prisma.OrderEventCreateManyInput[] = [];
  const returns: Prisma.ReturnRequestCreateManyInput[] = [];
  let index = 0;
  for (let age = 0; age < 90; age++) {
    // Más ventas cerca de hoy: la tienda de ejemplo va creciendo.
    const amount =
      random() < 0.85 - age / 160 ? 1 + Math.floor(random() * 2) : 0;
    for (let n = 0; n < amount; n++, index++) {
      const person = index % people.length;
      const id = crypto.randomUUID();
      const createdAt = new Date(
        now.getTime() - age * day - Math.floor(random() * 0.6 * day),
      );
      const lines = products
        .filter(() => random() < 0.24)
        .slice(0, 3)
        // El producto más caro aparece poco: si no, taparía a los demás.
        .filter((product) => product.price < 300_000 || random() < 0.2);
      if (!lines.length)
        lines.push(products[Math.floor(random() * products.length)]);
      const detail = lines.map((product) => ({
        orderId: id,
        productId: product.id,
        name: product.name,
        price: product.price,
        quantity: product.price < 50_000 && random() < 0.3 ? 2 : 1,
        tookStock: false,
      }));
      const steps = history(age, index);
      orders.push({
        id,
        userId: users[person].id,
        checkoutKey: crypto.randomUUID(),
        total: calculateTotal(detail),
        status: steps[steps.length - 1],
        createdAt,
        address: {
          label: "Casa",
          street: `Calle de ejemplo ${100 + index}`,
          city: people[person][1],
          region: people[person][2],
        },
        ...(steps.includes("SHIPPED") && {
          carrier: "Despacho de ejemplo",
          trackingCode: `DEMO-${1000 + index}`,
        }),
      });
      items.push(...detail);
      steps.forEach((status, step) =>
        events.push({
          orderId: id,
          status,
          actor:
            status === "SHIPPED" || status === "DELIVERED"
              ? "STORE"
              : "CUSTOMER",
          createdAt: new Date(createdAt.getTime() + step * 1.1 * day),
        }),
      );
      if (steps.includes("RETURN_REQUESTED"))
        returns.push({
          orderId: id,
          userId: users[person].id,
          reason:
            "El color no combina con mi escritorio. Está sin uso y en su caja.",
          requestedAt: new Date(createdAt.getTime() + 3.3 * day),
        });
    }
  }
  await tx.order.createMany({ data: orders });
  await tx.orderItem.createMany({ data: items });
  await tx.orderEvent.createMany({ data: events });
  await tx.returnRequest.createMany({ data: returns });
}

/**
 * Deja listo el panel de un visitante, todo solo suyo: una lámpara con poco
 * stock, un pedido por despachar y una devolución por responder.
 */
export async function createPractice(db: PrismaClient, userId: string) {
  const suffix = crypto.randomUUID().slice(0, 8);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if (await tx.product.count({ where: { ownerId: userId } })) return;
    const product = await tx.product.create({
      data: {
        ownerId: userId,
        slug: `lampara-de-practica-${suffix}`,
        name: "Lámpara de práctica",
        description:
          "Producto privado de tu panel. Cambia su precio, su dibujo o su stock: solo tú lo ves en la tienda.",
        category: "LIGHTING",
        price: 19990,
        stock: 5,
        // Sigue siendo «stock bajo» aunque vuelva la unidad de la devolución.
        minStock: 5,
        images: ["/products/lamp.jpg"],
        movements: { create: { delta: 5, balance: 5, reason: "INITIAL" } },
      },
    });
    const ago = (days: number) => new Date(Date.now() - days * day);
    const returned: { status: Status; age: number }[] = [
      { status: "PAID", age: 6 },
      { status: "SHIPPED", age: 5 },
      { status: "DELIVERED", age: 3 },
      { status: "RETURN_REQUESTED", age: 1 },
    ];
    for (const steps of [returned, [{ status: "PAID" as const, age: 0 }]]) {
      const { status } = steps[steps.length - 1];
      const order = await tx.order.create({
        data: {
          userId,
          checkoutKey: crypto.randomUUID(),
          total: product.price,
          address: practiceAddress,
          status,
          createdAt: ago(steps[0].age),
          items: {
            create: {
              productId: product.id,
              name: product.name,
              price: product.price,
              quantity: 1,
            },
          },
          events: {
            create: steps.map(({ status, age }) => ({
              status,
              actor:
                status === "SHIPPED" || status === "DELIVERED"
                  ? ("STORE" as const)
                  : ("CUSTOMER" as const),
              createdAt: ago(age),
            })),
          },
          ...(status === "RETURN_REQUESTED" && {
            returnRequest: {
              create: {
                userId,
                reason: "La base es más ancha que el hueco que me quedaba.",
                requestedAt: ago(1),
              },
            },
          }),
        },
      });
      await moveStock(tx, {
        productId: product.id,
        variantId: null,
        delta: -1,
        reason: "SALE",
        orderId: order.id,
      });
    }
  });
}

/** Borra una cuenta con todo lo que creó. Los productos de la tienda no cambian. */
export async function deleteUser(db: PrismaClient, userId: string) {
  await db.$transaction([
    db.order.deleteMany({
      where: { userId, user: { role: { not: "ADMIN" } } },
    }),
    db.user.deleteMany({ where: { id: userId, role: { not: "ADMIN" } } }),
  ]);
}

/**
 * Crea la cuenta temporal de un visitante, o devuelve null si ya están todos los
 * cupos ocupados. El bloqueo evita que dos ingresos simultáneos pasen el tope.
 */
export async function createTemporary(
  db: PrismaClient,
  data: { email: string; passwordHash: string },
  max = maxTemporary,
) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tiendanova-temporales'))`;
    const active = await tx.user.count({
      where: {
        temporary: true,
        createdAt: { gte: temporaryStart(new Date()) },
      },
    });
    if (active >= max) return null;
    return tx.user.create({
      data: {
        ...data,
        name: "Visitante",
        temporary: true,
        addresses: { create: practiceAddress },
      },
    });
  });
}

export async function purgeTemporary(db: PrismaClient, now = new Date()) {
  const old = await db.user.findMany({
    where: {
      temporary: true,
      createdAt: { lt: temporaryStart(now) },
    },
    select: { id: true },
    take: 25,
  });
  for (const { id } of old) await deleteUser(db, id);
  return old.length;
}

let nextRestock = 0;
/**
 * Una vez al día devuelve a su nivel los productos de la tienda que lo tengan
 * configurado, para que las compras de prueba no la dejen vacía.
 */
export async function restockDemo(db: PrismaClient, now = Date.now()) {
  if (now < nextRestock) return;
  nextRestock = now + 3_600_000;
  const due: Prisma.ProductWhereInput = {
    ownerId: null,
    active: true,
    restockTo: { not: null },
    OR: [{ restockedAt: null }, { restockedAt: { lt: new Date(now - day) } }],
  };
  try {
    const products = await db.product.findMany({
      where: due,
      select: { id: true },
      orderBy: { id: "asc" },
    });
    for (const { id } of products)
      await db.$transaction(async (tx) => {
        const claimed = await tx.product.updateMany({
          where: { AND: [{ id }, due] },
          data: { restockedAt: new Date(now) },
        });
        if (!claimed.count) return;
        const product = await tx.product.findUniqueOrThrow({
          where: { id },
          include: { variants: { where: { active: true } } },
        });
        const target = product.restockTo ?? 0;
        // Con variantes, el stock base en 0 es una decisión de la tienda.
        const places = product.variants.length
          ? product.variants.map((v) => ({ variantId: v.id, stock: v.stock }))
          : [{ variantId: null, stock: product.stock }];
        for (const place of places)
          if (place.stock < target)
            await moveStock(tx, {
              productId: id,
              variantId: place.variantId,
              delta: target - place.stock,
              reason: "RESTOCK",
              note: "Reposición diaria automática",
            });
      });
  } catch (error) {
    // La reposición nunca debe impedir que se vea el catálogo.
    console.error("restock.error", {
      code: error instanceof Error ? error.name : "unknown",
    });
  }
}
