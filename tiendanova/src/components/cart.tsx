"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { importCart, quoteCart, updateCart } from "@/app/actions";
import type { FormState } from "@/lib/form-state";
import { money } from "@/lib/money";
import {
  parseCart,
  readCartSnapshot,
  readServerSnapshot,
  subscribeCart,
  writeLocalCart,
  type LocalItem,
} from "@/lib/cart-storage";
import { footprint, pieceOf } from "@/lib/pieces";
import { Feedback } from "./fields";
import { Thumb } from "./thumb";

type Item = LocalItem & { active?: boolean };
const offline = {
  error:
    "No hay conexión con la tienda. Revisa tu internet e inténtalo otra vez.",
};
const reference = ({ productId, variantId, quantity }: LocalItem) => ({
  productId,
  variantId,
  quantity,
});

export function Cart({
  signedIn,
  items,
  children,
}: {
  signedIn: boolean;
  items: Item[];
  children?: React.ReactNode;
}) {
  const snapshot = useSyncExternalStore(
    subscribeCart,
    readCartSnapshot,
    readServerSnapshot,
  );
  const local = useMemo(() => parseCart(snapshot), [snapshot]);
  const selected: Item[] = signedIn ? items : local;
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  const checked = useRef(false);
  const subtotal = selected.reduce(
    (total, line) => total + line.price * line.quantity,
    0,
  );

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const saved = parseCart(readCartSnapshot());
    if (!saved.length) return;
    start(async () => {
      if (signedIn) {
        // Se vacía antes de enviar: si el efecto se repite, no suma dos veces.
        writeLocalCart([]);
        try {
          const result = await importCart(saved.map(reference));
          if (result.error) writeLocalCart(saved);
          setState(result);
        } catch {
          writeLocalCart(saved);
          setState(offline);
        }
        return;
      }
      try {
        const quotes = await quoteCart(saved.map(reference));
        let changed = false;
        const next = parseCart(readCartSnapshot()).map((line) => {
          const quote = quotes.find(
            (candidate) =>
              candidate.productId === line.productId &&
              candidate.variantId === line.variantId,
          );
          if (!quote) return line;
          const price = quote.price ?? line.price;
          if (price !== line.price) changed = true;
          return { ...line, price, stock: quote.stock };
        });
        writeLocalCart(next);
        if (changed)
          setState({
            success: "Actualizamos los precios que cambiaron desde tu visita.",
          });
      } catch {
        // Sin conexión se muestra lo guardado; al comprar se comprueba todo.
      }
    });
  }, [signedIn]);

  function change(line: Item, quantity: number) {
    const removed = { success: `Quitaste ${line.name}.` };
    start(async () => {
      if (signedIn) {
        try {
          const result = await updateCart(
            line.productId,
            line.variantId,
            quantity,
          );
          setState(result.error ? result : quantity ? {} : removed);
        } catch {
          setState(offline);
        }
        return;
      }
      const saved = writeLocalCart(
        local.flatMap((item) =>
          item.productId === line.productId && item.variantId === line.variantId
            ? quantity
              ? [{ ...item, quantity }]
              : []
            : [item],
        ),
      );
      setState(
        !saved
          ? { error: "Este navegador no permite guardar el carrito." }
          : quantity
            ? {}
            : removed,
      );
    });
  }

  return (
    <>
      <Feedback state={state} />
      {!selected.length ? (
        <div className="sheet empty">
          <h2>La hoja está en blanco</h2>
          <p>
            Arma tu mesa y pásala completa, o elige algo suelto del catálogo.
          </p>
          <div className="row">
            <Link className="button main" href="/#mesa">
              Armar mi mesa
            </Link>
            <Link className="button" href="/#catalogo">
              Ver catálogo
            </Link>
          </div>
        </div>
      ) : (
        <div className="sheet cart-grid" aria-busy={pending}>
          <ul className="cart-list">
            {selected.map((line) => {
              const gone = line.active === false || line.stock === 0;
              const limit = Math.min(25, line.stock);
              const { size } = pieceOf({
                slug: line.slug,
                images: [line.image],
              });
              return (
                <li key={`${line.productId}:${line.variantId}`}>
                  <Thumb slug={line.slug} image={line.image} />
                  <div className="line-title">
                    <Link href={`/catalogo/${line.slug}`}>{line.name}</Link>
                    <p className="small muted">
                      {line.variantName && `${line.variantName}, `}
                      {size && `${footprint(size)}, `}
                      {money(line.price)} c/u
                    </p>
                    {gone ? (
                      <p className="field-error">
                        Ya no está disponible. Quítalo para continuar.
                      </p>
                    ) : (
                      line.quantity > line.stock && (
                        <p className="field-error">
                          Solo quedan {line.stock}. Baja la cantidad.
                        </p>
                      )
                    )}
                  </div>
                  <div
                    className="stepper"
                    role="group"
                    aria-label={`Cantidad de ${line.name}`}
                  >
                    <button
                      type="button"
                      aria-label={`Quitar una unidad de ${line.name}`}
                      disabled={pending || gone || line.quantity === 1}
                      onClick={() =>
                        // Si quedó sobre el stock, un toque basta para ajustarla.
                        change(line, Math.min(line.quantity - 1, limit))
                      }
                    >
                      <Minus size={16} aria-hidden />
                    </button>
                    <span>{line.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Agregar una unidad de ${line.name}`}
                      disabled={pending || gone || line.quantity >= limit}
                      onClick={() => change(line, line.quantity + 1)}
                    >
                      <Plus size={16} aria-hidden />
                    </button>
                  </div>
                  <strong className="line-price">
                    {money(line.price * line.quantity)}
                  </strong>
                  <button
                    type="button"
                    className="remove"
                    aria-label={`Eliminar ${line.name}`}
                    disabled={pending}
                    onClick={() => change(line, 0)}
                  >
                    <Trash2 size={18} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          <aside className="stub" aria-labelledby="summary-title">
            <h2 id="summary-title">Entrega y pago</h2>
            <p className="total">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </p>
            {signedIn ? (
              children
            ) : (
              <>
                <Link
                  href="/entrar?volver=carrito"
                  className="button main wide"
                >
                  Inicia sesión para comprar
                </Link>
                <p className="small muted">
                  Tu carrito te acompaña al entrar. El pago es simulado: no se
                  cobra nada.
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
