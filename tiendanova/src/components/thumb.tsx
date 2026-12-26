import { pieceOf } from "@/lib/pieces";
import { Piece } from "./piece";

/** Dibujo chico para listas, encajado en un cuadrado de plancha. */
export function Thumb({ slug, image }: { slug: string; image?: string }) {
  const { art } = pieceOf({ slug, images: image ? [image] : [] });
  return (
    <span className="thumb" aria-hidden>
      <Piece art={art} />
    </span>
  );
}
