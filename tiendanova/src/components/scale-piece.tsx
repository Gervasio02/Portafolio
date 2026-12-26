import type { CSSProperties } from "react";
import { artSizes, type Art } from "@/lib/pieces";
import { Piece } from "./piece";

/** La pieza desde arriba sobre un trozo de plancha de 45 cm de ancho. */
export function ScalePiece({ art }: { art: Art }) {
  const { width, depth } = artSizes[art];
  return (
    <span className="swatch" aria-hidden>
      <span style={{ "--w": width, "--d": depth } as CSSProperties}>
        <Piece art={art} />
      </span>
    </span>
  );
}
