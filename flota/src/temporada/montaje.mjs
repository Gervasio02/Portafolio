// Monta la temporada activa sobre la portada 3D (.market-hero).
// La temporada la decide temporadas.js (data-temporada en <html>); aquí solo se escucha ese cambio.
// El lienzo de efectos va encima de la escena 3D pero con una máscara (temporadas.css) que lo apaga
// antes de los autos y del personalizador, y nunca recibe clics (pointer-events: none).
// Al terminar avisa con el evento 'temporada:lista' para que la pantalla de carga se retire.
import { Escena } from './motor.mjs';
import { ESTUDIO } from './estudio.mjs';

const raiz = document.documentElement;
const hero = document.querySelector('.market-hero');
const titulo = document.getElementById('heroTitle');
const header = document.querySelector('.market-header');
const quieto = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
const angosto = matchMedia('(max-width: 800px)');
// En celular .market-hero puede usar display: contents (sin caja): entonces se monta en su contenedor.
const marco = () => getComputedStyle(hero).display === 'contents' ? hero.parentElement : hero;
// Intensidad elegida en Apariencia (data-intensidad en <html>, la pone temporadas.js).
const nivel = () => ['suave', 'sin'].includes(raiz.dataset.intensidad) ? raiz.dataset.intensidad : 'completa';

let activa = null, esc = null, reloj = null, extras = [], clases = [], turno = 0;

const avisar = (id) => document.dispatchEvent(new CustomEvent('temporada:lista', { detail: { id } }));

function crear(tag, clase, padre, hijos = 0, estilo) {
  const el = document.createElement(tag);
  el.className = clase; el.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < hijos; i++) { const s = document.createElement('span'); estilo?.(s, i); el.append(s); }
  padre.append(el); extras.push(el);
  return el;
}

// Detalles hechos con CSS (sin WebGL). Las variables se fijan por CSSOM: la CSP no permite estilos inline en el HTML.
const DETALLES = {
  'luces-guirnalda': () => header && crear('div', 'temporada-luces', header, 30, (s, i) => {
    s.style.setProperty('--i', i); s.style.setProperty('--c', ['#f1d9ae', '#fff4dc', '#c9a25e', '#d8554a'][i % 4]);
  }),
  'banderines': () => crear('div', 'temporada-banderines', marco(), 26, (s, i) => {
    s.style.setProperty('--i', i); s.style.setProperty('--c', ['#c8281d', '#f5f2ea', '#24489a'][i % 3]);
  })
};

// Sello de la temporada: nombre de la fecha en Playfair y, en Año Nuevo, la cuenta regresiva.
// En escritorio flota en la esquina alta izquierda (fuera de los autos); en celular va en el flujo, sobre el título.
// Se ve aunque no haya animación.
function sello(id) {
  const tema = globalThis.TEMPORADAS?.[id];
  if (!tema) return;
  const caja = marco(), el = crear('p', 'temporada-sello', caja);
  caja.prepend(el); // primero en el flujo: en celular ocupa su propia línea sobre el título
  el.removeAttribute('aria-hidden');
  const nombre = document.createElement('b'), detalle = document.createElement('span');
  nombre.textContent = tema.fiesta; el.append(nombre, detalle);
  if (!ESTUDIO[id]?.cuenta) { detalle.textContent = ESTUDIO[id]?.nombre || ''; return; }
  const tic = () => {
    const ahora = new Date();
    if (ahora.getMonth() === 0) { detalle.textContent = `¡Feliz ${ahora.getFullYear()}!`; return; }
    const meta = new Date(ahora.getFullYear() + 1, 0, 1), ms = meta - ahora;
    if (ms < 864e5) {
      const s = Math.floor(ms / 1000), d2 = (n) => String(n).padStart(2, '0');
      detalle.textContent = `Faltan ${d2(Math.floor(s / 3600))}:${d2(Math.floor(s / 60) % 60)}:${d2(s % 60)} para ${meta.getFullYear()}`;
    } else { const d = Math.ceil(ms / 864e5); detalle.textContent = `Faltan ${d} ${d === 1 ? 'día' : 'días'} para ${meta.getFullYear()}`; }
  };
  tic(); reloj = setInterval(tic, 1000);
}

function desmontar() {
  esc?.destruir(); esc = null;
  clearInterval(reloj); reloj = null;
  extras.forEach(el => el.remove()); extras = [];
  clases.forEach(c => raiz.classList.remove(c)); clases = [];
  titulo?.querySelector('em')?.classList.remove('latido');
  activa = null;
}

async function montar(id) {
  const yo = ++turno;
  desmontar();
  const def = ESTUDIO[id];
  if (!def || !hero) { avisar(null); return; }
  activa = id;
  await document.fonts?.ready;
  if (yo !== turno) return;
  clases = def.css.map(c => 'con-' + c); // clases en <html>; no chocan con los contenedores .temporada-*
  clases.forEach(c => raiz.classList.add(c));
  def.css.forEach(c => DETALLES[c]?.());
  sello(id);
  if (quieto.matches || nivel() === 'sin') { avisar(id); return; } // Sin animación: solo colores, friso y sello

  try {
    esc = new Escena(marco(), { suave: nivel() === 'suave' });
    def.montar({ esc, em: titulo?.querySelector('em') || null });
  } catch (e) {
    desmontar(); // un efecto que falla no debe dejar la portada a medias
    console.error('Efectos de temporada desactivados:', e);
  }
  avisar(id);
}

if (hero) {
  const revisar = () => { const id = raiz.dataset.temporada || null; if (id !== activa) id ? montar(id) : (turno++, desmontar(), avisar(null)); };
  new MutationObserver(revisar).observe(raiz, { attributes: true, attributeFilter: ['data-temporada'] });
  let intensidad = nivel();
  const rehacer = () => { const id = activa; if (id) { activa = null; montar(id); } };
  quieto.addEventListener?.('change', rehacer);
  angosto.addEventListener?.('change', rehacer);
  new MutationObserver(() => { if (nivel() !== intensidad) { intensidad = nivel(); rehacer(); } }).observe(raiz, { attributes: true, attributeFilter: ['data-intensidad'] });
  revisar();
}
