/** Dibujos del hotel. Son adorno: todo lo que muestran también está en el texto. */
import { ReactNode } from "react";
import type { Clue } from "./api";

export function Llavero({ children, suelto }: { children: ReactNode; suelto?: boolean }) {
  return <span className={suelto ? "llavero suelto" : "llavero"}>{children}</span>;
}

const PELO = "#12211d";
const CARA = "#f2d595";
const LATON = "#e0ad4a";
const PAPEL = "#d5e8d6";
const ROJO = "#a3271f";

// Solo busto: ni manos, ni zapatos, ni tarjetas que parezcan una pista.
const PERSONAS: Record<string, { ropa: string; detras?: ReactNode; delante: ReactNode }> =
  {
    "Elena Rojas": {
      ropa: "#2f6f8f",
      detras: <path d="M27 66V40a23 25 0 0 1 46 0v26z" fill={PELO} />,
      delante: (
        <>
          <path
            d="M32 42c2-16 14-21 22-20 10 1 15 9 14 20-6-2-13-7-17-13-4 7-11 12-19 13z"
            fill={PELO}
          />
          <path d="M38 80l12 16 12-16" fill="none" stroke={PAPEL} strokeWidth="4" />
          <circle cx="72" cy="92" r="4" fill={LATON} />
        </>
      ),
    },
    "Tomás Vidal": {
      ropa: "#26343f",
      delante: (
        <>
          <path
            d="M32 38c0-15 9-20 19-20s18 6 17 20c-4-7-9-9-17-9s-15 2-19 9z"
            fill={PELO}
          />
          <path d="M43 56q7-5 14 0" fill="none" stroke={PELO} strokeWidth="3" />
          <path d="M38 79l12 9 12-9-7 31h-10z" fill={PAPEL} />
          <path d="M47 86h6l3 24H44z" fill={ROJO} />
        </>
      ),
    },
    "Clara Fuentes": {
      ropa: "#7a3b52",
      detras: <path d="M30 60V40h40v20z" fill={PELO} />,
      delante: (
        <>
          <path d="M27 40c0-18 10-26 23-26s23 8 23 26c-8-5-38-5-46 0z" fill="#c9788f" />
          <path d="M27 40c8-5 38-5 46 0l1 5c-10-5-38-5-48 0z" fill={PELO} />
          <path d="M36 81l14 10 14-10" fill="none" stroke={PAPEL} strokeWidth="5" />
        </>
      ),
    },
    "Bruno Leiva": {
      ropa: "#fff",
      delante: (
        <>
          <path
            d="M33 32c-12-3-10-20 3-18 3-10 25-10 28 0 13-2 15 15 3 18z"
            fill="#fff"
          />
          <path d="M33 26h34v9H33z" fill="#fff" stroke="#8fb59a" />
          <path d="M42 57q8-4 16 0" fill="none" stroke={PELO} strokeWidth="4" />
          <path d="M50 80v30" stroke="#5c7269" />
          <g fill={PELO}>
            <circle cx="42" cy="92" r="2" />
            <circle cx="58" cy="92" r="2" />
            <circle cx="42" cy="102" r="2" />
            <circle cx="58" cy="102" r="2" />
          </g>
        </>
      ),
    },
    "Inés Silva": {
      ropa: "#b8772f",
      detras: <circle cx="50" cy="17" r="11" fill="#5a2f1c" />,
      delante: (
        <>
          <path
            d="M31 42c0-15 8-21 19-21s19 6 19 21c-5-8-10-11-19-11s-14 3-19 11z"
            fill="#5a2f1c"
          />
          <g fill="none" stroke={PELO} strokeWidth="2">
            <circle cx="42" cy="44" r="6" />
            <circle cx="58" cy="44" r="6" />
            <path d="M48 44h4" />
          </g>
          <path d="M34 82h32v28H34z" fill="#8fb59a" />
        </>
      ),
    },
    "Rafael Montt": {
      ropa: PELO,
      delante: (
        <>
          <path
            d="M31 46c-4-18 6-28 18-27 6-5 22 1 21 16 0 5 0 8-2 11-1-8-5-12-9-14-8 5-20 3-28 14z"
            fill="#6d4a2b"
          />
          <path d="M38 79l12 12 12-12-6 31H44z" fill={PAPEL} />
          <path d="M39 80l11 6 11-6v12l-11-5-11 5z" fill={ROJO} />
        </>
      ),
    },
    "Olga Krauss": {
      ropa: "#5b3f73",
      detras: (
        <path d="M26 46c-6-18 6-36 24-36s30 18 24 36c-4 8-44 8-48 0z" fill="#e8ece6" />
      ),
      delante: (
        <>
          <path
            d="M32 40c4-10 10-13 18-13s14 3 18 13c4-16-6-22-18-22s-22 6-18 22z"
            fill="#e8ece6"
          />
          <g fill="#fff">
            {[36, 41, 46, 50.5, 55, 60, 65].map((x, i) => (
              <circle key={x} cx={x} cy={80 + 5 * (1 - Math.abs(i - 3) / 3)} r="2.8" />
            ))}
          </g>
          <circle cx="33" cy="54" r="2.5" fill={LATON} />
          <circle cx="67" cy="54" r="2.5" fill={LATON} />
        </>
      ),
    },
    "Samuel Ibáñez": {
      ropa: ROJO,
      delante: (
        <>
          <path d="M34 34v-9c0-6 32-6 32 0v9z" fill={ROJO} />
          <path d="M34 28h32v6H34z" fill={LATON} />
          <path d="M34 42v6M66 42v6" stroke="#8a8f88" strokeWidth="4" />
          <path d="M42 57q8-3 16 0" fill="none" stroke="#8a8f88" strokeWidth="3" />
          <path d="M43 80v30M57 80v30" stroke={LATON} strokeWidth="2" />
          <path d="M14 96l12-12M86 96L74 84" stroke={LATON} strokeWidth="5" />
        </>
      ),
    },
  };

export function Retrato({ nombre }: { nombre: string }) {
  const p = PERSONAS[nombre] ?? {
    ropa: "#1c5147",
    delante: (
      <path
        d="M32 40c0-15 8-20 18-20s18 5 18 20c-5-7-10-9-18-9s-13 2-18 9z"
        fill={PELO}
      />
    ),
  };
  return (
    <svg className="retrato" viewBox="0 0 100 110" aria-hidden="true" focusable="false">
      {p.detras}
      <path d="M43 58h14v24H43z" fill="#d9b672" />
      <path d="M10 110c2-24 20-32 33-32 3 5 11 5 14 0 13 0 31 8 33 32z" fill={p.ropa} />
      <ellipse cx="50" cy="45" rx="18" ry="22" fill={CARA} />
      <path d="M50 23a18 22 0 0 1 0 44z" fill="#d9b672" />
      <path d="M39 45q3-3 6 0M55 45q3-3 6 0" fill="none" stroke={PELO} strokeWidth="2" />
      <path d="M50 45l-2 8h3" fill="none" stroke="#8a6525" strokeWidth="1.5" />
      <path d="M46 60h8" stroke={ROJO} strokeWidth="2.5" />
      {p.delante}
    </svg>
  );
}

const COLOR: Record<string, string> = {
  roja: "#c0392b",
  azul: "#2f6fb0",
  verde: "#2c8a57",
};

/** Cada prueba física es un objeto; los testimonios son un papel doblado. */
export function Objeto({ clue }: { clue: Pick<Clue, "trait" | "value"> | null }) {
  const color = COLOR[clue?.value ?? ""] ?? "#1c5147";
  return (
    <svg className="objeto" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {!clue ? (
        <rect
          x="10"
          y="10"
          width="44"
          height="44"
          rx="3"
          fill="none"
          stroke="#7fa598"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
      ) : clue.trait === "tarjeta" ? (
        <>
          <rect x="8" y="6" width="34" height="52" rx="3" fill="#26343f" />
          <circle cx="25" cy="17" r="4" fill={color} />
          <path d="M14 28h22" stroke="#0a2a25" strokeWidth="4" />
          <rect x="18" y="27" width="40" height="25" rx="3" fill={color} />
          <path d="M18 34h40" stroke="#12211d" strokeWidth="5" />
        </>
      ) : clue.trait === "mano" ? (
        <>
          <path d="M12 5h40v54l-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5 4z" fill="#f4f8f2" />
          <path d="M18 15h28M18 23h20" stroke="#5c7269" strokeWidth="2" />
          <path
            d="M17 38c6-9 8 5 13-2s6 5 17 0"
            fill="none"
            stroke="#1f4a86"
            strokeWidth="3"
          />
          <path d="M21 43c9-3 18 3 27-2" stroke="#1f4a86" strokeWidth="7" opacity=".35" />
        </>
      ) : clue.trait === "calzado" ? (
        <>
          <path d="M5 5h54v54H5z" fill="#c99a4b" />
          <path d="M5 23h54M5 41h54M23 5v18M41 23v18M23 41v18" stroke="#8a6525" />
          <path
            d="M32 9c10 0 11 13 7 25H25C21 22 22 9 32 9zM26 38h12c1 10 0 17-6 17s-7-7-6-17z"
            fill="#3a2a12"
          />
        </>
      ) : (
        <>
          <path d="M8 12h48v40H8z" fill="#f4f8f2" />
          <path d="M32 12v40" stroke="#8fb59a" strokeWidth="2" />
          <path
            d="M14 22h13M14 30h13M14 38h9M37 22h13M37 30h13"
            stroke="#5c7269"
            strokeWidth="2"
          />
        </>
      )}
    </svg>
  );
}
