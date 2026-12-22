"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import {
  parseCart,
  readCartSnapshot,
  readServerSnapshot,
  subscribeCart,
} from "@/lib/cart-storage";

export function CartLink({ saved }: { saved: number }) {
  const snapshot = useSyncExternalStore(
    subscribeCart,
    readCartSnapshot,
    readServerSnapshot,
  );
  const count = useMemo(
    () => parseCart(snapshot).reduce((sum, line) => sum + line.quantity, saved),
    [snapshot, saved],
  );
  return (
    <Link href="/carrito" className="cart-link">
      Carrito
      {count > 0 && (
        <span className="count">
          {count}
          <span className="sr-only">
            {count === 1 ? " producto" : " productos"}
          </span>
        </span>
      )}
    </Link>
  );
}
