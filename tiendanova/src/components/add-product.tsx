"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { addToCart } from "@/app/actions";
import type { FormState } from "@/lib/form-state";
import { money } from "@/lib/money";
import {
  parseCart,
  readCartSnapshot,
  writeLocalCart,
  type LocalItem,
} from "@/lib/cart-storage";

type Variant = {
  id: string;
  name: string;
  priceAdjustment: number;
  stock: number;
};

export function AddProduct({
  product,
  variants,
  isSignedIn,
}: {
  product: Omit<LocalItem, "quantity">;
  variants: Variant[];
  isSignedIn: boolean;
}) {
  const options: Variant[] = [
    ...(product.stock > 0 || !variants.length
      ? [
          {
            id: "base",
            name: "Estándar",
            priceAdjustment: 0,
            stock: product.stock,
          },
        ]
      : []),
    ...variants,
  ];
  const [quantity, setQuantity] = useState("1");
  const [chosen, setChosen] = useState(
    (options.find((option) => option.stock > 0) ?? options[0]).id,
  );
  const [live, setLive] = useState<Record<string, number>>({});
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  const option = options.find(({ id }) => id === chosen) ?? options[0];
  const variantId = option.id;
  const stock = live[variantId] ?? option.stock;
  const price = product.price + option.priceAdjustment;
  const available = Math.min(25, stock);

  useEffect(() => {
    const request = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(
          `/api/products/${product.productId}/availability?variant=${encodeURIComponent(variantId)}`,
          { signal: request.signal, cache: "no-store" },
        );
        const result = (await response.json()) as { stock?: unknown };
        if (response.ok && Number.isInteger(result.stock))
          setLive((all) => ({ ...all, [variantId]: Number(result.stock) }));
      } catch {
        // Se mantiene el último stock conocido: la compra lo vuelve a comprobar.
      }
    };
    const interval = window.setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [product.productId, variantId]);

  function add() {
    const units = Number(quantity);
    if (!Number.isInteger(units) || units < 1 || units > 25) {
      setState({ error: "Elige entre 1 y 25 unidades." });
      return;
    }
    start(async () => {
      if (isSignedIn) {
        try {
          setState(
            await addToCart({
              productId: product.productId,
              variantId,
              quantity: units,
            }),
          );
        } catch {
          setState({
            error: "No hay conexión con la tienda. Revisa tu internet.",
          });
        }
        return;
      }
      const local = parseCart(readCartSnapshot());
      const same = (line: LocalItem) =>
        line.productId === product.productId && line.variantId === variantId;
      const previous = local.find(same)?.quantity ?? 0;
      const total = previous + units;
      if (total > available) {
        setState({
          error: previous
            ? `Puedes llevar hasta ${available} y ya tienes ${previous} en tu carrito.`
            : `Puedes llevar hasta ${available}.`,
        });
        return;
      }
      if (!previous && local.length >= 20) {
        setState({
          error: "Tu carrito puede tener hasta 20 productos distintos.",
        });
        return;
      }
      const saved = writeLocalCart([
        ...local.filter((line) => !same(line)),
        {
          ...product,
          variantId,
          variantName: variantId === "base" ? undefined : option.name,
          price,
          stock,
          quantity: total,
        },
      ]);
      setState(
        saved
          ? { success: "Agregado al carrito." }
          : {
              error:
                "Este navegador no permite guardar el carrito. Crea una cuenta para usarlo.",
            },
      );
    });
  }

  return (
    <div className="stack">
      <p className="detail-price">{money(price)}</p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        {options.length > 1 && (
          <fieldset className="options">
            <legend>Versión</legend>
            {options.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="variant"
                  value={item.id}
                  checked={item.id === variantId}
                  onChange={() => {
                    setChosen(item.id);
                    setQuantity("1");
                    setState({});
                  }}
                />
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {(live[item.id] ?? item.stock)
                      ? money(product.price + item.priceAdjustment)
                      : "Agotado"}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <p className={stock ? "stock" : "stock out"} aria-live="polite">
          {stock === 0
            ? "Agotado"
            : stock === 1
              ? "Queda 1 unidad"
              : stock <= 5
                ? `Quedan ${stock} unidades`
                : `${stock} unidades disponibles`}
        </p>
        <div className="buy">
          <div className="field">
            <label htmlFor="quantity">Cantidad</label>
            <input
              id="quantity"
              type="number"
              inputMode="numeric"
              min="1"
              max={available || 1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              disabled={!available}
            />
          </div>
          <button className="button main" disabled={pending || !available}>
            {pending ? "Agregando…" : "Agregar al carrito"}
          </button>
        </div>
      </form>
      <div aria-live="polite">
        {state.error && <p className="notice bad">{state.error}</p>}
        {state.success && (
          <p className="notice good">
            {state.success} <Link href="/carrito">Ver carrito</Link>
          </p>
        )}
      </div>
    </div>
  );
}
