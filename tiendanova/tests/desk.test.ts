import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  boxOf,
  clashes,
  countPieces,
  findSpot,
  firstDesk,
  keepInside,
  measureDesk,
  occupiedSpans,
  parseDesk,
  placePiece,
  resizeDesk,
  type Desk,
} from "../src/lib/desk";
import { guides, parseGuide } from "../src/lib/guide";
import {
  artSizes,
  drawings,
  footprint,
  measuredSlugs,
  pieceOf,
} from "../src/lib/pieces";

const empty: Desk = { width: 100, top: "pino", items: [] };

describe("medidas del catálogo", () => {
  it("dibuja distinto cada producto de la tienda y conoce sus medidas", () => {
    const arts = measuredSlugs.map(
      (slug) => pieceOf({ slug, images: ["/products/lamp.jpg"] }).art,
    );
    expect(new Set(arts).size).toBe(measuredSlugs.length);
    expect(footprint(artSizes.mouse)).toBe("6,5\u00a0×\u00a011,5\u00a0cm");
  });

  it("los productos del dueño funcionan sin medidas", () => {
    expect(
      pieceOf({ slug: "repisa", images: ["/products/notebook.jpg"] }),
    ).toEqual({ art: "notebook", size: null });
    expect(pieceOf({ slug: "constructor", images: [] })).toEqual({
      art: "box",
      size: null,
    });
  });

  it("los dibujos conservan las claves que ya están en la base", () => {
    const seed = readFileSync("prisma/seed.ts", "utf8");
    const keys = [...seed.matchAll(/images: \[([^\]]+)\]/g)].flatMap((match) =>
      [...match[1].matchAll(/"(\w+)"/g)].map(([, name]) => name),
    );
    expect(keys.length).toBeGreaterThan(7);
    for (const key of keys)
      expect(drawings.map(({ src }) => src)).toContain(`/products/${key}.jpg`);
  });
});

describe("mesa", () => {
  it("parte sin choques y con las piezas dentro", () => {
    expect(clashes(firstDesk.items)).toEqual([]);
    for (const item of firstDesk.items)
      expect(keepInside(item, firstDesk.width)).toEqual(item);
  });

  it("detecta choques, pero no piezas que solo se tocan", () => {
    const [one, two] = [
      { id: 1, slug: "teclado-forma", x: 0, y: 0, turned: false },
      { id: 2, slug: "teclado-forma", x: 31, y: 0, turned: false },
    ];
    expect(clashes([one, two])).toHaveLength(0);
    expect(clashes([one, { ...two, x: 30 }])).toHaveLength(1);
  });

  it("no deja salir una pieza, tampoco girada", () => {
    const piece = keepInside(
      { id: 1, slug: "teclado-forma", x: 500, y: 500, turned: true },
      100,
    );
    const box = boxOf(piece);
    expect(box).toMatchObject({ width: 12, depth: 31 });
    expect([piece.x, piece.y]).toEqual([88, 29]);
  });

  it("busca hueco y avisa cuando ya no cabe", () => {
    let desk: Desk | null = empty;
    let placed = 0;
    while (desk && placed < 30) {
      const next: Desk | null = placePiece(desk, "portatil-studio");
      if (!next) break;
      desk = next;
      placed++;
    }
    expect(placed).toBeGreaterThanOrEqual(6);
    expect(placed).toBeLessThan(9);
    expect(clashes(desk!.items)).toEqual([]);
    expect(findSpot(desk!, "portatil-studio")).toBeNull();
    expect(findSpot(desk!, "mouse-trazo")).not.toBeNull();
  });

  it("al achicar la mesa las piezas quedan dentro", () => {
    const wide = { ...firstDesk, width: 140 as const };
    const far = {
      ...wide,
      items: [{ ...firstDesk.items[0], x: 109 }],
    };
    expect(resizeDesk(far, 100).items[0].x).toBe(69);
  });

  it("mide lo ocupado y el hueco más ancho", () => {
    expect(measureDesk(empty)).toEqual({ used: 0, gap: 100 });
    const desk = placePiece(empty, "teclado-forma")!;
    expect(occupiedSpans(desk.items)).toEqual([{ from: 2, to: 33 }]);
    expect(measureDesk(desk)).toEqual({ used: 6, gap: 67 });
  });

  it("ignora una mesa guardada que no se entiende", () => {
    for (const raw of [
      "",
      "{}",
      JSON.stringify({ ...empty, width: 999 }),
      JSON.stringify({
        ...empty,
        items: [{ id: 1, slug: "otro", x: 0, y: 0, turned: false }],
      }),
    ])
      expect(parseDesk(raw)).toEqual(firstDesk);
    expect(parseDesk(JSON.stringify(empty))).toEqual(empty);
  });

  it("cuenta repetidos para el carrito", () => {
    const twice = placePiece(
      placePiece(empty, "cuaderno-mapa")!,
      "cuaderno-mapa",
    )!;
    expect([...countPieces(twice.items)]).toEqual([["cuaderno-mapa", 2]]);
  });
});

describe("guía", () => {
  it("tiene de 4 a 7 pasos y cada control y marca existe en las páginas", () => {
    const files = [
      "src/components/desk-builder.tsx",
      "src/components/customer-forms.tsx",
      "src/components/admin-forms.tsx",
      "src/app/cuenta/page.tsx",
      "src/app/cuenta/pedidos/[id]/page.tsx",
      "src/app/admin/page.tsx",
      "src/app/admin/devoluciones/page.tsx",
      "src/app/admin/pedidos/page.tsx",
      "src/app/admin/pedidos/[id]/page.tsx",
      "src/app/admin/productos/page.tsx",
      "src/app/admin/productos/[id]/page.tsx",
    ];
    expect(files.every((file) => existsSync(file))).toBe(true);
    const source = files.map((file) => readFileSync(file, "utf8")).join("\n");
    for (const { steps } of Object.values(guides)) {
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(steps.length).toBeLessThanOrEqual(7);
      for (const { targets, done } of steps)
        for (const mark of [...targets, ...(done ? [done] : [])])
          expect(source, mark).toContain(mark);
    }
  });

  it("guarda el avance por cuenta y descarta el de otra", () => {
    const raw = JSON.stringify({
      account: "a",
      roles: { cliente: { step: 99, open: true }, otro: { step: 1 } },
    });
    expect(parseGuide(raw, "a")).toEqual({
      account: "a",
      roles: { cliente: { step: 5, open: true } },
    });
    expect(parseGuide(raw, "b")).toEqual({ account: "b", roles: {} });
    expect(parseGuide("no es json", "a")).toEqual({ account: "a", roles: {} });
  });
});
