import { useEffect, type RefObject } from "react";

/** El lienzo sigue el tamaño real en píxeles para verse nítido. */
export function useSharpCanvas(
  canvas: RefObject<HTMLCanvasElement | null>,
  paint: () => void,
) {
  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(([entry]) => {
      const size = Math.round(
        entry.contentRect.width * Math.min(devicePixelRatio || 1, 2),
      );
      if (!size || element.width === size) return;
      element.width = element.height = size;
      paint();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [canvas, paint]);
}
