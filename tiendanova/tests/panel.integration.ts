import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { editableOrders, panelOrders, visibleTo } from "../src/lib/access";
import {
  advanceOrder,
  cancelOrder,
  maxOrdersPerHour,
  moveStock,
  placeOrder,
  requestReturn,
  resolveReturn,
} from "../src/lib/commerce";
import {
  createPractice,
  createTemporary,
  deleteUser,
  ensureSamples,
  purgeTemporary,
  restockDemo,
} from "../src/lib/samples";

const hasTestDatabase =
  process.env.DATABASE_URL &&
  new URL(process.env.DATABASE_URL).pathname.endsWith("_test");

describe.skipIf(!hasTestDatabase)("panel y demo en PostgreSQL", () => {
  const db = new PrismaClient();
  const users: string[] = [];
  const products: string[] = [];
  const address = {
    label: "Casa",
    street: "Demo 123",
    city: "Rengo",
    region: "O’Higgins",
  };

  async function person(data: { temporary?: boolean; createdAt?: Date } = {}) {
    const user = await db.user.create({
      data: {
        email: `panel-${randomUUID()}@example.test`,
        name: "Prueba",
        passwordHash: "sin-acceso",
        role: "DEMO",
        addresses: { create: address },
        ...data,
      },
      include: { addresses: true },
    });
    users.push(user.id);
    return { id: user.id, addressId: user.addresses[0].id };
  }
  async function item(stock: number, extra = {}) {
    const product = await db.product.create({
      data: {
        name: "Artículo",
        slug: `articulo-${randomUUID()}`,
        description: "Producto de prueba",
        category: "DESK",
        price: 5000,
        stock,
        images: [],
        ...extra,
      },
    });
    products.push(product.id);
    return product;
  }
  async function buy(
    user: { id: string; addressId: string },
    productId: string,
    extra = {},
  ) {
    await db.cartItem.create({
      data: { userId: user.id, productId, quantity: 1 },
    });
    return placeOrder(db, user.id, {
      key: randomUUID(),
      addressId: user.addressId,
      payment: "approve",
      ...extra,
    });
  }
  const stockOf = async (id: string) =>
    (await db.product.findUniqueOrThrow({ where: { id } })).stock;

  beforeAll(async () => {
    await item(50);
    await ensureSamples(db);
  });
  afterAll(async () => {
    for (const id of users) await deleteUser(db, id);
    // Los pedidos de ejemplo pueden usar estos productos: se archivan.
    await db.product.updateMany({
      where: { id: { in: products } },
      data: { active: false },
    });
    await db.$disconnect();
  });

  it("un visitante no puede despachar, cancelar ni resolver pedidos ajenos", async () => {
    const [ana, luis] = [await person(), await person()];
    const product = await item(5);
    const order = await buy(ana, product.id);
    const intruder = editableOrders({ userId: luis.id, demo: true });
    await expect(
      advanceOrder(db, intruder, { id: order.id, expected: "PAID" }),
    ).rejects.toThrow("no puedes modificarlo");
    await expect(cancelOrder(db, intruder, order.id, "STORE")).rejects.toThrow(
      "no encontrado",
    );
    expect(
      await db.order.count({
        where: {
          AND: [{ id: order.id }, panelOrders({ userId: luis.id, demo: true })],
        },
      }),
    ).toBe(0);

    const own = editableOrders({ userId: ana.id, demo: true });
    await advanceOrder(db, own, {
      id: order.id,
      expected: "PAID",
      carrier: "Bus",
      trackingCode: "X-1",
    });
    await expect(cancelOrder(db, own, order.id)).rejects.toThrow(
      "antes del despacho",
    );
    await advanceOrder(db, own, { id: order.id, expected: "SHIPPED" });
    const request = await requestReturn(
      db,
      ana.id,
      order.id,
      "No era el color esperado.",
    );
    await expect(
      resolveReturn(db, intruder, request.id, "APPROVED", ""),
    ).rejects.toThrow("no encontrada");
    await resolveReturn(db, own, request.id, "REJECTED", "Está usado");
    expect(await stockOf(product.id)).toBe(4);
    const saved = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    expect(saved).toMatchObject({
      status: "DELIVERED",
      carrier: "Bus",
      trackingCode: "X-1",
    });
    expect(saved.events.map((event) => event.status)).toEqual([
      "PAID",
      "SHIPPED",
      "DELIVERED",
      "RETURN_REQUESTED",
      "DELIVERED",
    ]);
  });

  it("los pedidos de ejemplo se ven, pero un visitante no los modifica", async () => {
    const visitor = await person();
    const panel = { userId: visitor.id, demo: true };
    const sample = await db.order.findFirstOrThrow({
      where: { status: "PAID", user: { sample: true } },
    });
    expect(
      await db.order.count({
        where: { AND: [{ id: sample.id }, panelOrders(panel)] },
      }),
    ).toBe(1);
    await expect(
      advanceOrder(db, editableOrders(panel), {
        id: sample.id,
        expected: "PAID",
      }),
    ).rejects.toThrow("no puedes modificarlo");
  });

  it("un producto privado no se ve ni se compra desde otra cuenta", async () => {
    const [ana, luis] = [await person(), await person()];
    const product = await item(5, { ownerId: ana.id });
    const seen = (id: string | null) =>
      db.product.count({ where: { id: product.id, ...visibleTo(id) } });
    expect(await seen(ana.id)).toBe(1);
    expect(await seen(luis.id)).toBe(0);
    expect(await seen(null)).toBe(0);
    await expect(buy(luis, product.id)).rejects.toThrow("no está a la venta");
    expect((await buy(ana, product.id)).total).toBe(5000);
  });

  it("dos despachos simultáneos avanzan el pedido una sola vez", async () => {
    const ana = await person();
    const order = await buy(ana, (await item(3)).id);
    const step = { id: order.id, expected: "PAID" as const };
    const results = await Promise.allSettled([
      advanceOrder(db, {}, step),
      advanceOrder(db, {}, step),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    expect(
      (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
    ).toBe("SHIPPED");
  });

  it("una venta y un ajuste simultáneos no se pisan y quedan registrados", async () => {
    const ana = await person();
    const product = await item(10);
    const adjust = (delta: number) =>
      db.$transaction((tx) =>
        moveStock(tx, {
          productId: product.id,
          variantId: null,
          delta,
          reason: "ADJUSTMENT",
        }),
      );
    await Promise.all([buy(ana, product.id), adjust(7), adjust(-4)]);
    expect(await stockOf(product.id)).toBe(12);
    expect(await adjust(-13)).toBe(false);
    expect(await stockOf(product.id)).toBe(12);
    const movements = await db.stockMovement.findMany({
      where: { productId: product.id },
    });
    expect(movements.reduce((sum, { delta }) => sum + delta, 10)).toBe(12);
  });

  it("rechaza la compra si el precio cambió y no toca el stock", async () => {
    const ana = await person();
    const product = await item(4);
    await expect(buy(ana, product.id, { seen: 4000 })).rejects.toThrow(
      "Los precios cambiaron",
    );
    expect(await stockOf(product.id)).toBe(4);
    expect(await db.cartItem.count({ where: { userId: ana.id } })).toBe(1);
  });

  it("revierte todo si a un producto del carrito le falta stock", async () => {
    const ana = await person();
    const [first, second] = [await item(5), await item(0)];
    await db.cartItem.create({
      data: { userId: ana.id, productId: second.id, quantity: 1 },
    });
    await expect(buy(ana, first.id)).rejects.toThrow("Ya no quedan");
    expect(await stockOf(first.id)).toBe(5);
    expect(await db.order.count({ where: { userId: ana.id } })).toBe(0);
  });

  it("limita las compras por hora", async () => {
    const ana = await person();
    await db.order.createMany({
      data: Array.from({ length: maxOrdersPerHour }, () => ({
        userId: ana.id,
        checkoutKey: randomUUID(),
        total: 1,
        address,
      })),
    });
    await expect(buy(ana, (await item(3)).id)).rejects.toThrow("por hora");
  });

  it("crea los ejemplos una vez y los mantiene recientes", async () => {
    const where = { user: { sample: true } };
    const before = await db.order.count({ where });
    expect(before).toBeGreaterThan(30);
    await Promise.all([ensureSamples(db), ensureSamples(db)]);
    expect(await db.order.count({ where })).toBe(before);
    const latest = () =>
      db.order.findFirstOrThrow({ where, orderBy: { createdAt: "desc" } });
    const old = await latest();
    const later = new Date(old.createdAt.getTime() + 10.5 * 86_400_000);
    await ensureSamples(db, later);
    const moved = await latest();
    expect(moved.createdAt.getTime() - old.createdAt.getTime()).toBe(
      10 * 86_400_000,
    );
    // Deja las fechas como estaban para no afectar otras pruebas.
    await db.$executeRaw`UPDATE "Order" o SET "createdAt" = o."createdAt" - interval '10 days' FROM "User" u WHERE u.id = o."userId" AND u.sample`;
    await db.$executeRaw`UPDATE "OrderEvent" e SET "createdAt" = e."createdAt" - interval '10 days' FROM "Order" o JOIN "User" u ON u.id = o."userId" WHERE e."orderId" = o.id AND u.sample`;
    await db.$executeRaw`UPDATE "ReturnRequest" r SET "requestedAt" = r."requestedAt" - interval '10 days' FROM "User" u WHERE u.id = r."userId" AND u.sample`;
  });

  it("una compra de demostración no gasta el stock de la tienda ni lo repone de más", async () => {
    const [demo, real, late] = [
      await person({ temporary: true }),
      await person(),
      await person(),
    ];
    const last = await item(1);
    const order = await buy(demo, last.id);
    const returned = await buy(demo, last.id);
    expect(order.status).toBe("PAID");
    expect(await stockOf(last.id)).toBe(1);

    await cancelOrder(db, { userId: demo.id }, order.id);
    await advanceOrder(db, {}, { id: returned.id, expected: "PAID" });
    await advanceOrder(db, {}, { id: returned.id, expected: "SHIPPED" });
    const request = await requestReturn(
      db,
      demo.id,
      returned.id,
      "No era lo que esperaba.",
    );
    await resolveReturn(db, {}, request.id, "APPROVED", "");
    expect(await stockOf(last.id)).toBe(1);
    expect(
      await db.stockMovement.count({ where: { productId: last.id } }),
    ).toBe(0);

    // La última unidad sigue siendo una sola para las cuentas reales.
    const results = await Promise.allSettled([
      buy(real, last.id),
      buy(late, last.id),
      buy(demo, last.id),
    ]);
    expect(
      results.slice(0, 2).filter(({ status }) => status === "fulfilled"),
    ).toHaveLength(1);
    expect(await stockOf(last.id)).toBe(0);
    await db.cartItem.deleteMany({ where: { userId: demo.id } });
    await expect(buy(demo, last.id)).rejects.toThrow("Ya no quedan 1 unidades");
  });

  it("una compra de demostración respeta el stock de cada variante", async () => {
    const demo = await person({ temporary: true });
    const product = await item(0);
    const variant = await db.productVariant.create({
      data: {
        productId: product.id,
        name: "Roja",
        sku: randomUUID(),
        stock: 1,
      },
    });
    const line = { userId: demo.id, productId: product.id };
    const pay = (quantity: number) =>
      db.cartItem
        .create({ data: { ...line, variantId: variant.id, quantity } })
        .then(() =>
          placeOrder(db, demo.id, {
            key: randomUUID(),
            addressId: demo.addressId,
            payment: "approve",
          }),
        );
    await expect(pay(2)).rejects.toThrow("Ya no quedan 2");
    await db.cartItem.deleteMany({ where: line });
    await pay(1);
    expect(
      (await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
        .stock,
    ).toBe(1);
  });

  it("los productos privados de la demostración sí descuentan y reponen", async () => {
    const demo = await person({ temporary: true });
    const own = await item(3, { ownerId: demo.id });
    const order = await buy(demo, own.id);
    expect(await stockOf(own.id)).toBe(2);
    await cancelOrder(db, { userId: demo.id }, order.id);
    expect(await stockOf(own.id)).toBe(3);
  });

  it("cancelar un pedido de ejemplo no inventa stock", async () => {
    const items = await db.orderItem.findMany({
      where: { order: { user: { sample: true } } },
      select: { tookStock: true },
    });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every(({ tookStock }) => !tookStock)).toBe(true);
  });

  it("no pasa el tope de cuentas temporales ni con ingresos simultáneos", async () => {
    const active = await db.user.count({
      where: {
        temporary: true,
        createdAt: { gte: new Date(Date.now() - 2 * 86_400_000) },
      },
    });
    const enter = () =>
      createTemporary(
        db,
        { email: `tope-${randomUUID()}@demo.invalid`, passwordHash: "x" },
        active + 1,
      );
    const made = await Promise.all([enter(), enter(), enter()]);
    const created = made.filter((user) => user !== null);
    users.push(...created.map(({ id }) => id));
    expect(created).toHaveLength(1);
    // Al vencer, una cuenta deja libre su cupo aunque todavía no se borre.
    await db.user.update({
      where: { id: created[0].id },
      data: { createdAt: new Date(Date.now() - 3 * 86_400_000) },
    });
    const next = await enter();
    expect(next).not.toBeNull();
    users.push(next!.id);
  });

  it("borra las cuentas temporales vencidas y solo esas", async () => {
    const old = await person({
      temporary: true,
      createdAt: new Date(Date.now() - 2.1 * 86_400_000),
    });
    const recent = await person({ temporary: true });
    await createPractice(db, old.id);
    await createPractice(db, recent.id);
    await createPractice(db, recent.id);
    expect(await db.product.count({ where: { ownerId: recent.id } })).toBe(1);
    // La práctica trae las tres tareas del día: despachar, responder y reponer.
    const orders = await db.order.findMany({
      where: { userId: recent.id },
      orderBy: { createdAt: "asc" },
      include: { returnRequest: true, events: true },
    });
    expect(orders.map(({ status }) => status)).toEqual([
      "RETURN_REQUESTED",
      "PAID",
    ]);
    expect(orders[0].returnRequest?.status).toBe("REQUESTED");
    expect(orders[0].events).toHaveLength(4);
    const lamp = await db.product.findFirstOrThrow({
      where: { ownerId: recent.id },
    });
    // Aun si vuelve la unidad devuelta, queda por reponer.
    expect(lamp.stock + 1).toBeLessThanOrEqual(lamp.minStock);
    await purgeTemporary(db);
    expect(await db.user.count({ where: { id: old.id } })).toBe(0);
    expect(await db.product.count({ where: { ownerId: old.id } })).toBe(0);
    expect(await db.user.count({ where: { id: recent.id } })).toBe(1);
  });

  it("nunca borra a la administradora ni sus pedidos", async () => {
    const admin = await person();
    await buy(admin, (await item(2)).id);
    await db.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    await deleteUser(db, admin.id);
    expect(await db.order.count({ where: { userId: admin.id } })).toBe(1);
    await db.user.update({ where: { id: admin.id }, data: { role: "DEMO" } });
  });

  it("repone una vez al día lo configurado, sin tocar lo demás", async () => {
    const [low, high, manual] = [
      await item(1, { restockTo: 8 }),
      await item(9, { restockTo: 8 }),
      await item(0),
    ];
    await restockDemo(db);
    expect(await stockOf(low.id)).toBe(8);
    expect(await stockOf(high.id)).toBe(9);
    expect(await stockOf(manual.id)).toBe(0);
    await db.product.update({ where: { id: low.id }, data: { stock: 2 } });
    await restockDemo(db, Date.now() + 2 * 3_600_000);
    expect(await stockOf(low.id)).toBe(2);
  });
});
