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
  });

  it("borra las cuentas temporales vencidas y solo esas", async () => {
    const old = await person({
      temporary: true,
      createdAt: new Date(Date.now() - 8 * 86_400_000),
    });
    const recent = await person({ temporary: true });
    await createPractice(db, old.id);
    await createPractice(db, recent.id);
    await createPractice(db, recent.id);
    expect(await db.product.count({ where: { ownerId: recent.id } })).toBe(1);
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
