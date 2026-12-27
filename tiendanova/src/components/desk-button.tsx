"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { countPieces, findSpot, placePiece, writeDesk } from "@/lib/desk";
import { footprint, type Size } from "@/lib/pieces";
import { useDesk } from "./use-desk";

/** Responde si un producto cabe en la mesa guardada y permite ponerlo. */
export function DeskButton({
  slug,
  name,
  size,
  stock,
}: {
  slug: string;
  name: string;
  size: Size;
  stock: number;
}) {
  const desk = useDesk();
  const [placed, setPlaced] = useState(false);
  const fits = useMemo(() => findSpot(desk, slug) !== null, [desk, slug]);
  const already = countPieces(desk.items).get(slug) ?? 0;
  return (
    <div className="fits">
      <p aria-live="polite" className={fits || placed ? "" : "no"}>
        {placed && already ? (
          <>
            Quedó en tu mesa. <Link href="/#mesa">Verla</Link>
          </>
        ) : !fits ? (
          `En tu mesa de ${desk.width} cm no queda un hueco de ${footprint(size)}.`
        ) : already ? (
          `Ya hay ${already} en tu mesa. Cabe otro.`
        ) : (
          `Cabe en tu mesa de ${desk.width} cm.`
        )}
      </p>
      <button
        type="button"
        className="button"
        disabled={!fits || already >= stock}
        onClick={() => {
          const next = placePiece(desk, slug);
          if (!next) return;
          writeDesk(next);
          setPlaced(true);
        }}
      >
        Poner en mi mesa<span className="sr-only">: {name}</span>
      </button>
    </div>
  );
}
