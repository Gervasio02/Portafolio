import { useRef, type ReactNode } from "react";
import type { Direction } from "./engine";

export const KEYS: Record<string, Direction> = {
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
};

/** El terreno: gira apenas reconoce el gesto, sin esperar a levantar el dedo. */
export function SwipeBoard({
  active,
  className = "",
  onSteer,
  children,
}: {
  active: boolean;
  className?: string;
  onSteer: (direction: Direction) => void;
  children: ReactNode;
}) {
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  return (
    <div
      className={`board ${active ? "is-live" : ""} ${className}`}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" && active)
          swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const from = swipe.current;
        if (!from || from.id !== e.pointerId) return;
        const dx = e.clientX - from.x;
        const dy = e.clientY - from.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
        onSteer(
          Math.abs(dx) > Math.abs(dy)
            ? dx > 0
              ? "right"
              : "left"
            : dy > 0
              ? "down"
              : "up",
        );
        swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => (swipe.current = null)}
      onPointerCancel={() => (swipe.current = null)}
    >
      {children}
    </div>
  );
}

const PAD: { direction: Direction; label: string; turn: number }[] = [
  { direction: "up", label: "Arriba", turn: 0 },
  { direction: "left", label: "Izquierda", turn: 270 },
  { direction: "down", label: "Abajo", turn: 180 },
  { direction: "right", label: "Derecha", turn: 90 },
];

export function Pad({ onSteer }: { onSteer: (direction: Direction) => void }) {
  return (
    <div className="pad" role="group" aria-label="Controles de dirección">
      {PAD.map(({ direction, label, turn }) => (
        <button
          key={direction}
          type="button"
          className={`pad-${direction}`}
          aria-label={label}
          onPointerDown={(e) => {
            e.preventDefault();
            onSteer(direction);
          }}
          // Los toques ya se atendieron arriba; esto es para el teclado.
          onClick={(e) => e.detail === 0 && onSteer(direction)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M4 16 12 7l8 9"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              transform={`rotate(${turn} 12 12)`}
            />
          </svg>
        </button>
      ))}
    </div>
  );
}
