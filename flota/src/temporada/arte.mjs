// Figuras vectoriales de las temporadas. Se dibujan una vez y se suben como textura.
const svg = (vb, cuerpo, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><defs>${defs}</defs>${cuerpo}</svg>`;

// ---------- Navidad: trineo con cuatro renos ----------
function reno(x, cuadro, nariz) {
  const patas = cuadro
    ? `M${x + 8} 44 l5 9 M${x + 5} 45 l2 10 M${x - 9} 44 l-5 9 M${x - 6} 45 l-1 10`
    : `M${x + 8} 44 l9 5 M${x + 5} 45 l7 7 M${x - 9} 44 l-10 4 M${x - 6} 45 l-8 7`;
  return `<ellipse cx="${x}" cy="40" rx="13" ry="6.5"/>
    <path d="M${x + 7} 37 L${x + 14} 27 L${x + 21} 25 L${x + 24} 28.5 L${x + 18} 30.5 L${x + 13} 40 Z"/>
    <path d="M${x - 12} 38 l-4 -3 l1 4 Z"/>
    <path d="${patas}" fill="none" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M${x + 15} 26 l-3 -8 l-4 -2 M${x + 13} 21 l4 -4 M${x + 18} 25 l0 -8 l4 -3 M${x + 18} 20 l-3 -3" fill="none" stroke-width="1.5" stroke-linecap="round"/>
    ${nariz ? `<circle cx="${x + 24.6}" cy="28.6" r="2.2" fill="#ff5b4f" stroke="none"/>` : ''}`;
}
export function trineo(cuadro, silueta = false) {
  const relleno = silueta ? '#06140f' : 'url(#oro)', trazo = silueta ? '#06140f' : '#f0cf86';
  const defs = `<linearGradient id="oro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4d2"/><stop offset="1" stop-color="#ddb05a"/></linearGradient>
    <filter id="brillo" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="${silueta ? 0.6 : 2.2}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  return svg('0 0 252 70', `<g filter="url(#brillo)" fill="${relleno}" stroke="${trazo}" stroke-width="1">
    <path d="M6 60 Q2 60 3 56 M5 60 H64 Q74 60 76 50" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="25" cy="31" r="9.5"/>
    <path d="M16 56 Q12 42 18 34 H31 Q35 45 52 45 H66 Q70 46 67 56 Z"/>
    <circle cx="44" cy="36" r="9"/><circle cx="48" cy="25" r="5.2"/>
    <path d="M43.5 22 L52.5 20.5 L57 11 Z"/><circle cx="57" cy="11" r="2.2"/>
    <path d="M50 26 q5 6 -2 10 q-3 -4 2 -10 Z"/>
    <path d="M50 33 Q86 26 114 35" fill="none" stroke-width="1"/>
    ${reno(120, cuadro)}${reno(154, !cuadro)}${reno(188, cuadro)}${reno(222, !cuadro, !silueta)}
  </g>`, defs);
}

// ---------- Enamorados: cupido, flecha y globo ----------
export function cupido(alaArriba) {
  const defs = `<radialGradient id="piel" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#ffece1"/><stop offset="1" stop-color="#f1b39e"/></radialGradient>
    <linearGradient id="ala" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f7c3cf"/></linearGradient>
    <filter id="aura"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  const ala = alaArriba
    ? 'M42 46 C34 22 18 6 4 9 C12 15 13 21 10 26 C19 26 23 30 20 36 C28 36 32 40 30 46 Z'
    : 'M42 48 C32 60 16 76 3 75 C10 68 11 62 8 57 C17 57 21 53 19 48 C27 48 31 45 30 41 Z';
  const plumas = alaArriba ? 'M14 16 Q26 24 30 40 M12 27 Q24 30 30 42 M20 36 Q27 38 32 44' : 'M12 70 Q24 60 30 50 M10 58 Q22 54 30 48 M19 49 Q26 47 31 45';
  return svg('0 0 112 96', `<g filter="url(#aura)">
    <path d="${ala}" fill="url(#ala)" stroke="#e9a7b6" stroke-width="1"/>
    <path d="${plumas}" fill="none" stroke="#efb3c2" stroke-width="1"/>
    <path d="M44 68 q-7 10 -15 12 q2 -6 7 -9 M57 69 q2 10 -4 17 q-2 -5 0 -9" fill="url(#piel)" stroke="#eeb19c" stroke-width="2.5" stroke-linecap="round"/>
    <ellipse cx="51" cy="57" rx="15" ry="16" fill="url(#piel)"/>
    <path d="M37 58 Q51 67 66 54 L66 62 Q53 73 39 66 Z" fill="#f6a9b4"/>
    <circle cx="57" cy="35" r="12" fill="url(#piel)"/>
    <path d="M46 31 q2 -13 14 -13 q11 1 10 11 q-3 -5 -7 -4 q-1 -4 -6 -3 q-4 1 -5 5 q-3 -1 -6 4 Z" fill="#e7bd62"/>
    <circle cx="63.5" cy="39" r="2.8" fill="#f58f98" opacity=".55"/><circle cx="63" cy="34" r="1.4" fill="#3b2a2a"/>
    <path d="M61 52 L80 47" stroke="#f1b9a5" stroke-width="5" stroke-linecap="round"/>
    <path d="M84 20 Q101 47 84 74" fill="none" stroke="#e0ad57" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M84 20 L73 47 L84 74" fill="none" stroke="#fff3cf" stroke-width="1"/>
    <path d="M73 47 H103" stroke="#e0ad57" stroke-width="2"/>
    <path d="M106 47 C96 41 99 34 104 38 C109 34 112 41 106 47 Z" fill="#e0435f"/>
  </g>`, defs);
}
export function flecha() {
  return svg('0 0 100 26', `<g>
    <path d="M8 13 H84" stroke="#f0c46e" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M10 13 L1 5 L15 13 L1 21 Z M17 13 L9 6 L21 13 L9 20 Z" fill="#f7a8b8"/>
    <path d="M90 22 C70 10 78 -1 90 7 C102 -1 110 10 90 22 Z" fill="#ff4d6d" stroke="#ffd0da" stroke-width="1.2"/>
  </g>`);
}
export function globo(cuadro) {
  const hilo = cuadro ? 'M28 64 C22 82 34 98 28 114 C24 126 30 134 27 142' : 'M28 64 C34 82 22 98 28 114 C32 126 26 134 29 142';
  return svg('0 0 56 144', `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a97"/><stop offset="1" stop-color="#b8173f"/></linearGradient></defs>
    <path d="${hilo}" fill="none" stroke="#f6d0d8" stroke-width="1.3"/>
    <path d="M28 58 C2 40 0 16 14 8 C22 4 28 10 28 16 C28 10 34 4 42 8 C56 16 54 40 28 58 Z" fill="url(#g)"/>
    <ellipse cx="17" cy="19" rx="5" ry="8" fill="#fff" opacity=".45" transform="rotate(-25 17 19)"/>
    <path d="M28 57 L24.5 64 L31.5 64 Z" fill="#b8173f"/>`);
}

// ---------- Halloween: murciélago, bruja y araña ----------
export function murcielago(arriba) {
  const ala = arriba
    ? 'M46 20 C54 8 66 2 80 4 C74 9 74 14 78 18 C70 16 64 18 60 24 C56 20 50 22 46 25 Z'
    : 'M46 21 C56 22 68 26 81 36 C73 34 68 34 64 37 C60 31 54 30 50 33 C49 28 47 26 46 25 Z';
  return svg('0 0 84 42', `<g fill="#120a07" stroke="#ffb765" stroke-opacity=".55" stroke-width=".9">
    <path d="${ala}"/><path d="${ala}" transform="matrix(-1 0 0 1 84 0)"/>
    <ellipse cx="42" cy="23" rx="5.5" ry="8.5"/>
    <path d="M37.5 15 L38 8 L40.5 12 L43.5 12 L46 8 L46.5 15 C46 19 38 19 37.5 15 Z"/>
    <circle cx="40.2" cy="14.6" r=".9" fill="#ffcf5a" stroke="none"/><circle cx="43.8" cy="14.6" r=".9" fill="#ffcf5a" stroke="none"/>
  </g>`);
}
export function bruja(cuadro) {
  const capa = cuadro ? 'M90 40 C72 44 54 52 40 48 C50 58 68 62 86 62 Z' : 'M90 40 C72 40 56 40 42 34 C50 50 68 58 86 62 Z';
  return svg('0 0 172 96', `<g fill="#0c0705" stroke="#ff9a3c" stroke-opacity=".5" stroke-width="1">
    <path d="M14 71 L162 52" stroke="#2a1a10" stroke-opacity="1" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M22 70 L2 58 L5 64 L0 68 L5 72 L0 78 L7 78 L3 85 L24 74 Z"/>
    <path d="${capa}"/>
    <path d="M86 38 C90 30 101 30 105 40 L107 63 L84 63 Z"/>
    <circle cx="101" cy="28" r="6.2"/><path d="M106.5 27.5 l6.5 2.2 l-6.5 1.2 Z"/>
    <path d="M86 22 L117 19.5 L115 23 L88 25.5 Z"/><path d="M93 22 L106 21 Q100 9 86 3 Q96 12 93 22 Z"/>
    <path d="M96 30 q-7 6 -9 15 q4 -4 6 -6 q-1 6 0 10 q2 -6 4 -10 Z"/>
    <path d="M101 60 L116 67 L120 65 L109 58 Z"/>
    <path d="M101 44 L116 55" stroke-opacity="1" stroke="#0c0705" stroke-width="4.5" stroke-linecap="round"/>
    <ellipse cx="44" cy="62" rx="8" ry="5"/><circle cx="36.5" cy="57" r="4.2"/>
    <path d="M33.5 54.5 l0.5 -5 l2.5 3 Z M38 54 l1.5 -4.6 l1.6 4 Z"/>
    <path d="M51 61 q8 -2 6 -12 q-1 6 -7 8" fill="none" stroke-width="2"/>
  </g>`);
}
export function arana() {
  return svg('0 0 48 48', `<g fill="#140c08" stroke="#140c08" stroke-width="1.6" stroke-linecap="round">
    <path d="M18 22 L6 14 L2 20 M18 25 L4 24 L1 31 M19 28 L7 34 L5 42 M21 30 L13 40 L13 46 M30 22 L42 14 L46 20 M30 25 L44 24 L47 31 M29 28 L41 34 L43 42 M27 30 L35 40 L35 46" fill="none"/>
    <ellipse cx="24" cy="27" rx="7" ry="8.5"/><circle cx="24" cy="17" r="4.5"/>
    <circle cx="22.4" cy="16.4" r=".9" fill="#ffb765" stroke="none"/><circle cx="25.6" cy="16.4" r=".9" fill="#ffb765" stroke="none"/>
  </g>`);
}

// ---------- Fiestas Patrias: volantín ----------
export function volantin(colores, cuadro) {
  const [a, b, c] = colores;
  const cola = cuadro ? 'M35 86 C29 96 41 104 35 114 C30 122 39 128 35 134' : 'M35 86 C41 96 29 104 35 114 C40 122 31 128 35 134';
  const lazos = [[35, 98], [35, 112], [35, 126]].map(([x, y], i) =>
    `<path d="M${x - 6} ${y - 3} L${x} ${y} L${x - 6} ${y + 3} Z M${x + 6} ${y - 3} L${x} ${y} L${x + 6} ${y + 3} Z" fill="${i % 2 ? a : b}"/>`).join('');
  return svg('0 0 70 136', `<path d="M35 4 L64 44 L35 86 Z" fill="${a}"/><path d="M35 4 L6 44 L35 86 Z" fill="${b}"/>
    ${c ? `<path d="M35 30 l3.4 7.2 7.9 .9 -5.9 5.3 1.6 7.8 -7 -4 -7 4 1.6 -7.8 -5.9 -5.3 7.9 -.9 Z" fill="${c}"/>` : ''}
    <path d="M35 4 V86 M6 44 Q35 36 64 44" stroke="#5a3b22" stroke-width="1.4" fill="none"/>
    <path d="${cola}" stroke="#e9e2d0" stroke-width="1.2" fill="none"/>${lazos}`);
}
