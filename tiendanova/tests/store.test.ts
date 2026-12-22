import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  editableOrders,
  editableProducts,
  panelOrders,
  panelProducts,
  visibleTo,
} from "../src/lib/access";
import { offer, returnDeadline } from "../src/lib/commerce";
import { problems, returnPath } from "../src/lib/form-state";
import { allow, clientIp, forget, limited } from "../src/lib/limits";
import { csvCell, parsePeriod, summarizeSales } from "../src/lib/sales";
import {
  email,
  initialStock,
  registerSchema,
  returnDecisionSchema,
  slugify,
} from "../src/lib/validation";

describe("permisos", () => {
  it("nunca deja una condición de dueño indefinida", () => {
    // En Prisma, `undefined` significa «sin filtro»: mostraría productos ajenos.
    expect(visibleTo(null).OR).toEqual([{ ownerId: null }]);
    expect(visibleTo("ana").OR).toEqual([
      { ownerId: null },
      { ownerId: "ana" },
    ]);
  });
  it("limita la demo a lo propio y da a la tienda todo menos lo privado", () => {
    const demo = { userId: "ana", demo: true };
    const admin = { userId: "dueño", demo: false };
    expect(editableProducts(demo)).toEqual({ ownerId: "ana" });
    expect(editableOrders(demo)).toEqual({ userId: "ana" });
    expect(panelOrders(demo)).toEqual({
      OR: [{ userId: "ana" }, { user: { sample: true } }],
    });
    expect(editableProducts(admin)).toEqual({ ownerId: null });
    expect(panelProducts(admin)).toEqual({ ownerId: null });
    expect(editableOrders(admin)).toEqual({});
  });
  it("cada acción del panel comprueba el acceso antes que nada", () => {
    const source = readFileSync("src/app/admin/actions.ts", "utf8");
    const actions = source.split(/^export async function /m).slice(1);
    expect(actions.length).toBeGreaterThanOrEqual(7);
    for (const action of actions)
      expect(
        action.slice(action.indexOf("Promise<FormState> {")),
        action.slice(0, 30),
      ).toMatch(
        /^Promise<FormState> \{\s+const panel = await requirePanel\(\);/,
      );
  });
  it("cada página del panel también la comprueba", () => {
    for (const page of [
      "page.tsx",
      "pedidos/page.tsx",
      "pedidos/[id]/page.tsx",
      "pedidos/exportar/route.ts",
      "productos/page.tsx",
      "productos/[id]/page.tsx",
      "productos/nuevo/page.tsx",
      "clientes/page.tsx",
      "devoluciones/page.tsx",
    ])
      expect(readFileSync(`src/app/admin/${page}`, "utf8"), page).toContain(
        "requirePanel()",
      );
  });
});

describe("oferta del catálogo", () => {
  it("usa las variantes cuando la versión estándar no tiene unidades", () => {
    expect(
      offer({
        price: 10_000,
        stock: 0,
        variants: [
          { priceAdjustment: 2000, stock: 3 },
          { priceAdjustment: -1000, stock: 0 },
        ],
      }),
    ).toEqual({ from: 9000, varies: true, stock: 3 });
    expect(offer({ price: 10_000, stock: 0, variants: [] })).toEqual({
      from: 10_000,
      varies: false,
      stock: 0,
    });
  });
});

describe("límite de intentos", () => {
  afterEach(() => vi.useRealTimers());
  it("bloquea al llegar al máximo y se libera al vencer o al acertar", () => {
    vi.useFakeTimers();
    expect(allow("a", 2, 1000)).toBe(true);
    expect(allow("a", 2, 1000)).toBe(true);
    expect(allow("a", 2, 1000)).toBe(false);
    expect(allow("b", 2, 1000)).toBe(true);
    vi.advanceTimersByTime(1001);
    expect(allow("a", 1, 1000)).toBe(true);
    expect(limited("a", 1)).toBe(true);
    forget("a");
    expect(limited("a", 1)).toBe(false);
  });
  it("usa la última IP, que es la que escribe el proxy", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 200.1.2.3" })),
    ).toBe("200.1.2.3");
    expect(clientIp(new Headers())).toBe("sin-proxy");
  });
});

describe("ventas", () => {
  it("agrupa por día chileno y compara con el período anterior", () => {
    const now = new Date("2026-12-21T15:00:00Z");
    const result = summarizeSales(
      [
        // 23:30 del día 20 en Chile, aunque en UTC ya sea 21.
        { createdAt: new Date("2026-12-21T02:30:00Z"), total: 1000 },
        { createdAt: new Date("2026-12-21T14:00:00Z"), total: 3000 },
        { createdAt: new Date("2026-12-10T14:00:00Z"), total: 2000 },
        { createdAt: new Date("2026-11-01T14:00:00Z"), total: 9000 },
      ],
      7,
      now,
    );
    expect(result.days).toHaveLength(7);
    expect(result.days.at(-1)).toEqual({ key: "2026-12-21", sales: 3000 });
    expect(result.days.at(-2)).toEqual({ key: "2026-12-20", sales: 1000 });
    expect(result).toMatchObject({ total: 4000, count: 2, average: 2000 });
    expect(result.change).toBe(100);
  });
  it("no repite ni salta días con el cambio de hora", () => {
    const { days } = summarizeSales([], 30, new Date("2026-09-20T03:30:00Z"));
    expect(new Set(days.map(({ key }) => key)).size).toBe(30);
    expect(summarizeSales([], 7, new Date()).change).toBeNull();
  });
  it("acepta solo períodos conocidos", () => {
    expect(parsePeriod("90")).toBe(90);
    expect(parsePeriod("9999")).toBe(30);
  });
  it("neutraliza fórmulas y comillas en el CSV", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("Ana; Luis")).toBe('"Ana; Luis"');
    expect(csvCell(-990)).toBe('"-990"');
  });
});

describe("formularios", () => {
  it("entrega un mensaje por campo", () => {
    const parsed = registerSchema.safeParse({
      name: "A",
      email: "sin-arroba",
      password: "corta",
    });
    expect(parsed.success).toBe(false);
    const state = problems(parsed.error!);
    expect(state.error).toBe("Hay 3 campos por corregir.");
    expect(state.fields?.password).toBe("Usa al menos 10 caracteres.");
  });
  it("acepta correos con espacios alrededor", () => {
    expect(email.parse("  Ana@Example.test ")).toBe("ana@example.test");
  });
  it("no convierte un campo vacío en cero", () => {
    expect(initialStock.safeParse("").success).toBe(false);
    expect(initialStock.safeParse(null).success).toBe(false);
    expect(initialStock.parse("0")).toBe(0);
  });
  it("exige explicar un rechazo", () => {
    const base = { requestId: "x", adminNote: "" };
    expect(
      returnDecisionSchema.safeParse({ ...base, decision: "REJECTED" }).success,
    ).toBe(false);
    expect(
      returnDecisionSchema.safeParse({ ...base, decision: "APPROVED" }).success,
    ).toBe(true);
  });
  it("crea direcciones web legibles y solo vuelve a rutas conocidas", () => {
    expect(slugify(" Lámpara Ñandú 2.0! ")).toBe("lampara-nandu-2-0");
    expect(returnPath("panel")).toBe("/admin");
    expect(returnPath("https://malo.test")).toBe("/");
    expect(returnPath("constructor")).toBe("/");
  });
  it("cuenta el plazo de devolución desde la entrega", () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    const delivered = new Date("2026-01-10T00:00:00Z");
    expect(
      returnDeadline({
        createdAt,
        events: [{ status: "DELIVERED", createdAt: delivered }],
      }).toISOString(),
    ).toBe("2026-02-09T00:00:00.000Z");
    expect(returnDeadline({ createdAt, events: [] }).toISOString()).toBe(
      "2026-01-31T00:00:00.000Z",
    );
  });
});
