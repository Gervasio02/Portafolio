import { useEffect, useRef } from "react";
import type { FoodKind } from "./engine";
import { drawFruit } from "./render";

/** El mismo dibujo del tablero, para la leyenda. */
export function Fruit({ kind }: { kind: FoodKind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 72, 72);
    drawFruit(ctx, kind, 36, 36, 62);
  }, [kind]);
  return (
    <canvas
      ref={canvas}
      className="fruit"
      width="72"
      height="72"
      aria-hidden="true"
    />
  );
}
