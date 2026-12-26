import type { CSSProperties } from "react";
import { artSizes, cm, type Art, type Size } from "@/lib/pieces";
import { Piece } from "./piece";

const letter = { width: 21.6, depth: 27.9 };

/** Vista de arriba y de frente en la misma escala, con cotas si hay medidas. */
export function Plans({
  art,
  size,
  name,
}: {
  art: Art;
  size: Size | null;
  name: string;
}) {
  const drawn = artSizes[art];
  // Las dos vistas usan un campo cuadrado igual: así se pueden comparar.
  const field =
    Math.max(drawn.width, drawn.depth, drawn.height, letter.depth) + 12;
  const view = (label: string, side: "top" | "front") => {
    const tall = side === "top" ? drawn.depth : drawn.height;
    return (
      <figure>
        <div
          className={`plan ${side}`}
          style={
            {
              "--campo": field,
              "--w": drawn.width,
              "--d": tall,
            } as CSSProperties
          }
        >
          {side === "top" && (
            <span
              className="letter"
              style={
                { "--w": letter.width, "--d": letter.depth } as CSSProperties
              }
              aria-hidden
            />
          )}
          <span className="plan-piece">
            <Piece
              art={art}
              view={side}
              title={`${name} ${side === "top" ? "desde arriba" : "de frente"}`}
            />
            {size && (
              <>
                <b className="across" aria-hidden>
                  {cm(size.width)}
                </b>
                <b className="along" aria-hidden>
                  {cm(side === "top" ? size.depth : size.height)}
                </b>
              </>
            )}
          </span>
        </div>
        <figcaption>{label}</figcaption>
      </figure>
    );
  };
  return (
    <div className="plans">
      {view("Desde arriba. La línea punteada es una hoja tamaño carta.", "top")}
      {view("De frente, en la misma escala.", "front")}
    </div>
  );
}
