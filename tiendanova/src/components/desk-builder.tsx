"use client";

import Link from "next/link";
import {
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { addDeskToCart } from "@/app/actions";
import { addLocalLines, type LocalItem } from "@/lib/cart-storage";
import {
  boxOf,
  clashes,
  countPieces,
  deskDepth,
  deskTops,
  deskWidths,
  keepInside,
  measureDesk,
  occupiedSpans,
  placePiece,
  resizeDesk,
  sizeOf,
  writeDesk,
  type Desk,
  type DeskTop,
  type Placed,
} from "@/lib/desk";
import type { FormState } from "@/lib/form-state";
import { money } from "@/lib/money";
import { cm, footprint, pieceOf } from "@/lib/pieces";
import { Piece } from "./piece";
import { useDesk } from "./use-desk";

export type DeskProduct = Omit<LocalItem, "quantity"> & { light: boolean };

const vars = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--${key}`, value]),
  ) as CSSProperties;

export function DeskBuilder({
  products,
  signedIn,
}: {
  products: DeskProduct[];
  signedIn: boolean;
}) {
  const saved = useDesk();
  const [draft, setDraft] = useState<Placed | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  // Todo cambio se anuncia; a la vista queda solo lo que impide seguir.
  const [said, setSaid] = useState({ text: "", problem: false });
  const [sent, setSent] = useState<{ desk: Desk; state: FormState } | null>(
    null,
  );
  const [pending, start] = useTransition();
  const table = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    startX: number;
    startY: number;
    piece: Placed;
    moved: boolean;
  } | null>(null);

  // Mientras se arrastra manda el borrador; al soltar se guarda.
  const desk: Desk = draft
    ? {
        ...saved,
        items: saved.items.map((item) => (item.id === draft.id ? draft : item)),
      }
    : saved;
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const nameOf = (slug: string) => bySlug.get(slug)?.name ?? "Pieza retirada";
  const pairs = clashes(desk.items);
  const clashing = new Set(pairs.flat().map((item) => item.id));
  const selected = desk.items.find((item) => item.id === chosen);
  const { used, gap } = measureDesk(desk);
  const counts = countPieces(desk.items);
  const lines = [...counts].flatMap(([slug, quantity]) => {
    const product = bySlug.get(slug);
    return product ? [{ product, quantity }] : [];
  });
  const total = lines.reduce(
    (sum, { product, quantity }) => sum + product.price * quantity,
    0,
  );
  const lit = lines.some(({ product }) => product.light);
  const result = sent?.desk === saved ? sent.state : null;

  function describe(item: Placed) {
    const box = boxOf(item);
    return `a ${cm(item.x)} cm del lado izquierdo y a ${cm(deskDepth - item.y - box.depth)} cm del borde donde te sientas`;
  }
  function save(next: Desk, text: string, problem = false) {
    writeDesk(next);
    setSaid({ text, problem });
  }
  function change(piece: Placed) {
    const item = keepInside(piece, saved.width);
    const items = saved.items.map((old) => (old.id === item.id ? item : old));
    const hit = clashes(items).find((pair) =>
      pair.some(({ id }) => id === item.id),
    );
    const other = hit?.find(({ id }) => id !== item.id);
    save(
      { ...saved, items },
      `${nameOf(item.slug)}, ${describe(item)}.${other ? ` Choca con ${nameOf(other.slug)}.` : ""}`,
      Boolean(other),
    );
  }
  function turn(piece: Placed) {
    change({ ...piece, turned: !piece.turned });
  }
  function remove(piece: Placed) {
    setChosen(null);
    save(
      { ...saved, items: saved.items.filter(({ id }) => id !== piece.id) },
      `Quitaste ${nameOf(piece.slug)}.`,
    );
  }
  function add(product: DeskProduct) {
    const already = counts.get(product.slug) ?? 0;
    if (already >= product.stock) {
      setSaid({
        text: `Solo quedan ${product.stock} de ${product.name}.`,
        problem: true,
      });
      return;
    }
    const next = placePiece(saved, product.slug);
    if (!next) {
      setSaid({
        text: `${product.name} mide ${footprint(sizeOf(product.slug))} y no queda un hueco así. Mueve o quita algo, o prueba una mesa más ancha.`,
        problem: true,
      });
      return;
    }
    const item = next.items.at(-1)!;
    setChosen(item.id);
    save(next, `Pusiste ${product.name}, ${describe(item)}.`);
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>, item: Placed) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      piece: item,
      moved: false,
    };
    setChosen(item.id);
  }
  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || !table.current) return;
    const scale = table.current.clientWidth / saved.width;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 4) return;
    current.moved = true;
    setDraft(
      keepInside(
        {
          ...current.piece,
          x: current.piece.x + dx / scale,
          y: current.piece.y + dy / scale,
        },
        saved.width,
      ),
    );
  }
  function onPointerUp() {
    if (drag.current?.moved && draft) change(draft);
    drag.current = null;
    setDraft(null);
  }
  function onKeyDown(event: KeyboardEvent, item: Placed) {
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) change({ ...item, x: item.x + move[0], y: item.y + move[1] });
    else if (event.key.toLowerCase() === "g" && !event.ctrlKey) turn(item);
    else if (event.key === "Delete" || event.key === "Backspace") {
      remove(item);
      table.current?.focus();
    } else return;
    event.preventDefault();
  }

  function toCart() {
    start(async () => {
      let state: FormState;
      if (signedIn) {
        try {
          state = await addDeskToCart(
            lines.map(({ product, quantity }) => ({
              productId: product.productId,
              variantId: product.variantId,
              quantity,
            })),
          );
        } catch {
          state = {
            error: "No hay conexión con la tienda. Revisa tu internet.",
          };
        }
      } else {
        const problem = addLocalLines(
          lines.map(({ product, quantity }) => ({ ...product, quantity })),
          "completar",
        );
        state = problem
          ? { error: problem }
          : { success: "Tu mesa ya está en la hoja de pedido." };
      }
      setSent({ desk: saved, state });
    });
  }

  return (
    <section className="bench" id="mesa" aria-labelledby="desk-title">
      <div className="wrap">
        <div className="bench-head">
          <div>
            <h1 id="desk-title">¿Cabe en tu escritorio?</h1>
            <p>
              Elige cuánto mide tu mesa y pon encima lo que quieres comprar.
              Todo se ve desde arriba y a escala.
            </p>
          </div>
          <div className="bench-options">
            <fieldset className="cuts">
              <legend>Largo de tu mesa</legend>
              {deskWidths.map((width) => (
                <label key={width}>
                  <input
                    type="radio"
                    name="desk-width"
                    checked={saved.width === width}
                    onChange={() =>
                      save(
                        resizeDesk(saved, width),
                        `Tu mesa ahora mide ${width} por ${deskDepth} cm.`,
                      )
                    }
                  />
                  <span>{width} cm</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="cuts">
              <legend>Cubierta</legend>
              {(Object.keys(deskTops) as DeskTop[]).map((top) => (
                <label key={top}>
                  <input
                    type="radio"
                    name="desk-top"
                    checked={saved.top === top}
                    onChange={() =>
                      save({ ...saved, top }, `Cubierta ${deskTops[top]}.`)
                    }
                  />
                  <span>
                    <i className={`sample ${top}`} aria-hidden />
                    {deskTops[top]}
                  </span>
                </label>
              ))}
            </fieldset>
          </div>
        </div>
        <div className="bench-grid">
          <div className="bench-work">
            <div className="scale-frame">
              <div className="scale" style={vars({ largo: desk.width })}>
                <div
                  ref={table}
                  className={`desk ${desk.top}`}
                  role="group"
                  tabIndex={-1}
                  aria-label={`Mesa de ${desk.width} por ${deskDepth} cm con ${desk.items.length === 1 ? "1 pieza" : `${desk.items.length} piezas`}`}
                >
                  {desk.items.map((item) => {
                    const box = boxOf(item);
                    const size = sizeOf(item.slug);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`placed${item.turned ? " turned" : ""}${clashing.has(item.id) ? " clash" : ""}`}
                        style={vars({
                          x: box.x,
                          y: box.y,
                          w: box.width,
                          d: box.depth,
                          iw: size.width,
                          id: size.depth,
                        })}
                        aria-pressed={item.id === chosen}
                        aria-describedby="desk-help"
                        aria-label={`${nameOf(item.slug)}, ${footprint(size)}, ${describe(item)}${clashing.has(item.id) ? ", choca con otra pieza" : ""}`}
                        onPointerDown={(event) => onPointerDown(event, item)}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onClick={() => setChosen(item.id)}
                        onKeyDown={(event) => onKeyDown(event, item)}
                      >
                        <span>
                          <Piece
                            art={pieceOf({ slug: item.slug, images: [] }).art}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="ruler" aria-hidden>
                  {occupiedSpans(desk.items).map(({ from, to }) => (
                    <i
                      key={from}
                      style={vars({ x: from, w: to - from })}
                      className="taken"
                    />
                  ))}
                  {Array.from({ length: desk.width / 10 }, (_, index) => (
                    <b key={index} style={vars({ x: (index + 1) * 10 })}>
                      {(index + 1) * 10}
                    </b>
                  ))}
                </div>
              </div>
            </div>
            <div className="handle">
              {selected ? (
                <>
                  <p>
                    <strong>{nameOf(selected.slug)}</strong>{" "}
                    {describe(selected)}.
                  </p>
                  <div
                    className="handle-buttons"
                    role="group"
                    aria-label={`Mover ${nameOf(selected.slug)}`}
                  >
                    {(
                      [
                        ["izquierda", -2, 0, ArrowLeft],
                        ["derecha", 2, 0, ArrowRight],
                        ["el fondo", 0, -2, ArrowUp],
                        ["el borde", 0, 2, ArrowDown],
                      ] as const
                    ).map(([side, dx, dy, Icon]) => (
                      <button
                        key={side}
                        type="button"
                        className="button square"
                        aria-label={`Mover 2 cm hacia ${dx ? "la " : ""}${side}`}
                        onClick={() =>
                          change({
                            ...selected,
                            x: selected.x + dx,
                            y: selected.y + dy,
                          })
                        }
                      >
                        <Icon size={18} aria-hidden />
                      </button>
                    ))}
                    <button
                      type="button"
                      className="button"
                      onClick={() => turn(selected)}
                    >
                      Girar
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => remove(selected)}
                    >
                      Quitar
                    </button>
                  </div>
                </>
              ) : (
                <p>Arrastra una pieza, o tócala para moverla con botones.</p>
              )}
            </div>
            <p id="desk-help" className="sr-only">
              Con el teclado: flechas para mover 1 cm, con Mayúsculas 10 cm, G
              para girar y Suprimir para quitar.
            </p>
            <p role="status" className={said.problem ? "said" : "sr-only"}>
              {said.text}
            </p>
          </div>
          <section className="sheet cut-list" aria-labelledby="cut-title">
            <h2 id="cut-title">
              Mesa de {desk.width} × {deskDepth} cm
            </h2>
            {lines.length ? (
              <ul className="sheet-lines">
                {lines.map(({ product, quantity }) => (
                  <li key={product.slug}>
                    <span>
                      {quantity > 1 && `${quantity} × `}
                      {product.name}
                      <small>{footprint(sizeOf(product.slug))}</small>
                    </span>
                    <span>{money(product.price * quantity)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>La mesa está vacía. Elige algo del cajón de abajo.</p>
            )}
            <ul className="checks">
              {pairs.length > 0 ? (
                pairs.slice(0, 2).map(([one, other]) => (
                  <li key={`${one.id}-${other.id}`} className="bad">
                    {nameOf(one.slug)} choca con {nameOf(other.slug)}. Sepáralos
                    o quita uno.
                  </li>
                ))
              ) : lines.length ? (
                <li className="good">Todo cabe sin toparse.</li>
              ) : null}
              <li>
                Ocupas el {used} % de la mesa. El hueco más ancho es de {gap}{" "}
                cm.
              </li>
              {!lit && <li className="missing">Falta luz: no hay lámpara.</li>}
            </ul>
            <p className="total">
              <span>Total</span>
              <strong>{money(total)}</strong>
            </p>
            {result?.success ? (
              <Link
                href="/carrito"
                className="button main wide"
                data-hecho="mesa-en-pedido"
              >
                Ver hoja de pedido
              </Link>
            ) : (
              <button
                type="button"
                className="button main wide"
                disabled={!lines.length || pending}
                onClick={toCart}
                data-guia="mesa-al-pedido"
              >
                {pending ? "Pasando…" : "Pasar al carrito"}
              </button>
            )}
            <div aria-live="polite" className="feedback">
              {result?.error && <p className="notice bad">{result.error}</p>}
              {result?.success && (
                <p className="notice good">{result.success}</p>
              )}
            </div>
            {lit && <span hidden data-hecho="luz-en-mesa" />}
          </section>
          <section className="drawer" aria-labelledby="drawer-title">
            <h2 id="drawer-title">Pon algo en la mesa</h2>
            <ul>
              {products.map((product) => (
                <li key={product.slug}>
                  <button
                    type="button"
                    disabled={!product.stock}
                    onClick={() => add(product)}
                    data-guia={product.light ? "poner-lampara" : undefined}
                  >
                    <span className="drawer-piece">
                      <Piece
                        art={pieceOf({ slug: product.slug, images: [] }).art}
                      />
                    </span>
                    <span>
                      <strong>{product.name}</strong>
                      <small>
                        {product.stock
                          ? `${footprint(sizeOf(product.slug))}, ${money(product.price)}`
                          : "Agotado"}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </section>
  );
}
