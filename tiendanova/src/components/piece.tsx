import type { ReactNode } from "react";
import { artSizes, type Art } from "@/lib/pieces";

/*
 * Dibujos propios del catálogo, en milímetros: cada pieza se ve desde arriba y
 * de frente con sus medidas reales, para compararlas en la misma escala.
 */
const ink = "#12201b";

const keyRows = [
  Array(15).fill(1),
  [1.5, ...Array(12).fill(1), 1.5],
  [1.75, ...Array(11).fill(1), 2.25],
  [2.25, ...Array(10).fill(1), 1.75, 1],
  [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
] as number[][];

function Keys({
  x,
  y,
  unit,
  row,
  fill,
}: {
  x: number;
  y: number;
  unit: number;
  row: number;
  fill: string;
}) {
  return (
    <>
      {keyRows.map((widths, line) => {
        let left = x;
        return widths.map((width, index) => {
          const at = left;
          left += width * unit;
          return (
            <rect
              key={`${line}-${index}`}
              x={at + 1}
              y={y + line * row + 1}
              width={width * unit - 2}
              height={row - 2}
              rx="2.5"
              fill={
                (line === 0 && index === 0) ||
                (line === 2 && index === widths.length - 1)
                  ? "#f0653a"
                  : fill
              }
              stroke="none"
            />
          );
        });
      })}
    </>
  );
}

const top: Record<Art, ReactNode> = {
  lamp: (
    <>
      <circle cx="90" cy="60" r="58" fill="#38434b" />
      <circle cx="90" cy="60" r="44" fill="none" stroke="#6d7b85" />
      <rect x="81" y="50" width="18" height="150" rx="9" fill="#6d7b85" />
      <circle cx="90" cy="210" r="88" fill="#e8552d" />
      <circle cx="90" cy="210" r="62" fill="#f47a56" stroke="none" />
      <circle cx="90" cy="210" r="15" fill="#38434b" />
    </>
  ),
  "reading-lamp": (
    <>
      <rect x="8" y="2" width="124" height="104" rx="12" fill="#a9c8dc" />
      <path
        d="M70 54 34 170 70 280"
        fill="none"
        stroke={ink}
        strokeWidth="15"
        strokeLinejoin="round"
        className="real"
      />
      <path
        d="M70 54 34 170 70 280"
        fill="none"
        stroke="#f4f7f8"
        strokeWidth="9"
        strokeLinejoin="round"
        className="real"
      />
      <circle cx="70" cy="54" r="14" fill="#5d7f96" />
      <circle cx="34" cy="170" r="12" fill="#5d7f96" />
      <circle cx="70" cy="284" r="54" fill="#a9c8dc" />
      <circle cx="70" cy="284" r="22" fill="#5d7f96" />
    </>
  ),
  keyboard: (
    <>
      <rect x="1" y="1" width="308" height="118" rx="11" fill="#33424d" />
      <Keys x={10} y={10} unit={19.33} row={20} fill="#f2f4f1" />
    </>
  ),
  mouse: (
    <>
      <path
        d="M32.5 1C55 1 64 16 64 44v26c0 28-12 44-31.5 44S1 98 1 70V44C1 16 10 1 32.5 1Z"
        fill="#f2f4f1"
      />
      <path d="M1.5 50h62M32.5 1v49" fill="none" />
      <rect x="27" y="16" width="11" height="24" rx="5.5" fill="#f0653a" />
    </>
  ),
  headphones: (
    <>
      <path
        d="M22 118V82C22 38 48 10 85 10s63 28 63 72v36"
        fill="none"
        stroke={ink}
        strokeWidth="21"
        className="real"
      />
      <path
        d="M22 118V82C22 38 48 10 85 10s63 28 63 72v36"
        fill="none"
        stroke="#4c5a8f"
        strokeWidth="16"
        className="real"
      />
      <rect x="1" y="98" width="48" height="90" rx="22" fill="#2c3563" />
      <rect x="121" y="98" width="48" height="90" rx="22" fill="#2c3563" />
      <rect x="37" y="104" width="20" height="78" rx="10" fill="#f0c9a8" />
      <rect x="113" y="104" width="20" height="78" rx="10" fill="#f0c9a8" />
    </>
  ),
  notebook: (
    <>
      <rect x="1" y="1" width="143" height="208" rx="5" fill="#24508f" />
      <g fill="none" stroke="#a9c5ea">
        <path d="M42 150c-8-26 14-32 12-54s18-38 36-28 18 26 12 44 4 34-16 46-37 14-44-8Z" />
        <path d="M54 142c-5-18 10-24 10-42s12-24 22-18 12 18 7 32 1 26-11 34-24 8-28-6Z" />
        <path d="M67 132c-3-10 6-14 7-26s7-12 12-8 5 12 2 21-1 16-8 20-11 0-13-7Z" />
        <path d="M22 170c20 16 60 24 100 2M24 44c20-24 60-34 96-16" />
      </g>
      <path d="M15 1v208" />
      <rect x="126" y="1" width="6" height="208" fill="#ffd21f" stroke="none" />
    </>
  ),
  laptop: (
    <>
      <rect x="1" y="1" width="308" height="16" rx="4" fill="#5c6870" />
      <rect x="1" y="14" width="308" height="215" rx="9" fill="#cfd6d8" />
      <rect x="16" y="28" width="278" height="112" rx="5" fill="#3a454c" />
      <Keys x={19} y={31} unit={18.13} row={21} fill="#5c6870" />
      <rect x="103" y="152" width="104" height="66" rx="5" fill="#bcc5c8" />
    </>
  ),
  organizer: (
    <>
      <rect x="1" y="1" width="358" height="138" rx="8" fill="#d9a865" />
      <rect x="13" y="13" width="92" height="114" rx="5" fill="#9b6c35" />
      <rect x="117" y="13" width="146" height="51" rx="5" fill="#9b6c35" />
      <rect x="117" y="76" width="146" height="51" rx="5" fill="#9b6c35" />
      <rect x="275" y="13" width="72" height="114" rx="5" fill="#9b6c35" />
      <circle cx="40" cy="44" r="9" fill="#ffd21f" />
      <circle cx="70" cy="58" r="9" fill="#f0653a" />
      <circle cx="46" cy="88" r="9" fill="#a9c8dc" />
      <rect x="126" y="22" width="128" height="13" fill="#fff" />
      <rect x="126" y="41" width="128" height="13" fill="#dfe9f3" />
      <rect x="130" y="91" width="54" height="20" rx="3" fill="#f0653a" />
      <circle
        cx="311"
        cy="52"
        r="24"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        className="real"
      />
      <circle
        cx="311"
        cy="52"
        r="14"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        className="real"
      />
    </>
  ),
  box: (
    <>
      <rect x="1" y="1" width="298" height="198" rx="3" fill="#cf9f63" />
      <path d="M1 100h298" />
      <rect x="1" y="84" width="298" height="32" fill="#e9cd9f" stroke="none" />
      <rect x="196" y="132" width="78" height="46" fill="#fff" />
    </>
  ),
};

const front: Record<Art, ReactNode> = {
  lamp: (
    <>
      <rect x="82" y="60" width="16" height="342" fill="#38434b" />
      <rect x="32" y="398" width="116" height="21" rx="7" fill="#38434b" />
      <path d="M2 122C2 52 42 14 90 14s88 38 88 108Z" fill="#e8552d" />
      <rect x="78" y="1" width="24" height="16" rx="4" fill="#38434b" />
      <path d="M54 122a36 20 0 0 0 72 0Z" fill="#ffe89a" />
    </>
  ),
  "reading-lamp": (
    <>
      <path
        d="M70 360 28 212 78 62"
        fill="none"
        stroke={ink}
        strokeWidth="15"
        strokeLinejoin="round"
        className="real"
      />
      <path
        d="M70 360 28 212 78 62"
        fill="none"
        stroke="#f4f7f8"
        strokeWidth="9"
        strokeLinejoin="round"
        className="real"
      />
      <circle cx="28" cy="212" r="12" fill="#5d7f96" />
      <rect x="8" y="360" width="124" height="19" rx="6" fill="#a9c8dc" />
      <path d="M56 24h44l34 76H22Z" fill="#a9c8dc" />
      <rect x="62" y="2" width="32" height="24" rx="5" fill="#5d7f96" />
      <path d="M52 100a26 15 0 0 0 52 0Z" fill="#ffe89a" />
    </>
  ),
  keyboard: (
    <>
      <path d="M4 12h302l3 17H1Z" fill="#33424d" />
      {Array.from({ length: 15 }, (_, index) => (
        <rect
          key={index}
          x={11 + index * 19.33}
          y="1"
          width="17"
          height="12"
          rx="2.5"
          fill={index ? "#f2f4f1" : "#f0653a"}
        />
      ))}
    </>
  ),
  mouse: (
    <>
      <path d="M1 39C1 14 12 1 32.5 1S64 14 64 39Z" fill="#f2f4f1" />
      <rect x="28" y="1" width="9" height="13" rx="4" fill="#f0653a" />
    </>
  ),
  headphones: (
    <>
      <path d="M40 34h90v16H40Z" fill="#4c5a8f" />
      <rect x="1" y="1" width="50" height="78" rx="16" fill="#2c3563" />
      <rect x="119" y="1" width="50" height="78" rx="16" fill="#2c3563" />
      <rect x="1" y="28" width="50" height="22" fill="#f0c9a8" />
      <rect x="119" y="28" width="50" height="22" fill="#f0c9a8" />
    </>
  ),
  notebook: (
    <>
      <rect x="4" y="3" width="137" height="9" fill="#fff" />
      <rect x="1" y="0.5" width="143" height="3.5" fill="#24508f" />
      <rect x="1" y="11" width="143" height="3.5" fill="#24508f" />
      <rect x="126" y="0" width="6" height="15" fill="#ffd21f" stroke="none" />
    </>
  ),
  laptop: (
    <>
      <rect x="6" y="1" width="298" height="194" rx="9" fill="#38434b" />
      <rect x="17" y="12" width="276" height="170" fill="#0b6a4a" />
      <g stroke="#7fc4a6" fill="none">
        <path d="M17 97h276M86 12v170M155 12v170M224 12v170" />
      </g>
      <path d="M1 195h308l-5 14H6Z" fill="#cfd6d8" />
    </>
  ),
  organizer: (
    <>
      <path d="M30 60V12l7-11 7 11v48Z" fill="#ffd21f" />
      <path d="M54 60V26l7-11 7 11v34Z" fill="#f0653a" />
      <path d="M78 60V18l7-11 7 11v42Z" fill="#a9c8dc" />
      <rect x="124" y="30" width="130" height="34" fill="#fff" />
      <rect x="1" y="58" width="358" height="91" rx="7" fill="#d9a865" />
      <path d="M111 58v91M269 58v91" />
    </>
  ),
  box: (
    <>
      <rect x="1" y="1" width="298" height="198" rx="3" fill="#cf9f63" />
      <rect x="134" y="1" width="32" height="70" fill="#e9cd9f" stroke="none" />
      <rect x="28" y="126" width="84" height="50" fill="#fff" />
    </>
  ),
};

export function Piece({
  art,
  view = "top",
  title,
}: {
  art: Art;
  view?: "top" | "front";
  /** Sin título el dibujo es decorativo. */
  title?: string;
}) {
  const { width, depth, height } = artSizes[art];
  return (
    <svg
      className="piece"
      viewBox={`0 0 ${width * 10} ${(view === "top" ? depth : height) * 10}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      stroke={ink}
      strokeWidth="1.25"
      focusable="false"
    >
      {view === "top" ? top[art] : front[art]}
    </svg>
  );
}
