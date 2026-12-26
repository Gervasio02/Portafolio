// Temporadas sobre la portada 3D (estudio oscuro con piso reflectante y autos de alta gama).
// Todo ocurre en la franja alta de la portada: el lienzo lleva una máscara CSS (temporadas.css)
// que se desvanece antes de llegar a los autos y al personalizador. Tono sobrio: luz de estudio
// teñida con los colores de la fecha, partículas finas y un solo detalle protagonista por fecha.
import { Campo, Chispas, Volador, Trazo, Velo, FORMA as F } from './motor.mjs';
import * as arte from './arte.mjs';

const al = (a, b) => a + Math.random() * (b - a);
const uno = (l) => l[(Math.random() * l.length) | 0];
const f = (n) => Number(n).toFixed(3); // número GLSL (siempre con decimales)
const vec3 = (hex) => { const n = parseInt(hex.slice(1), 16); return `vec3(${f((n >> 16) / 255)},${f(((n >> 8) & 255) / 255)},${f((n & 255) / 255)})`; };

// Ejecuta fn cada "intervalo" segundos del reloj de la escena (se pausa junto con ella).
function programar(esc, intervalo, fn, primero) {
  let prox = primero ?? intervalo;
  esc.agregar({ update(t) { if (t >= prox) { fn(t); prox = t + (typeof intervalo === 'function' ? intervalo() : intervalo); } } });
}
// Franja libre de la portada (coordenadas 0–1, y hacia arriba): sobre los autos y bajo el encabezado.
const CIELO = [0, .5, 1, 1];

// Dígitos de un solo trazo (0 a 9) en una caja de 0 a 1, para escribir el año con bengala.
const GLIFOS = {
  0: Array.from({ length: 33 }, (_, i) => { const a = Math.PI / 2 + i / 32 * Math.PI * 2; return [.42 + Math.cos(a) * .36, .5 + Math.sin(a) * .5]; }),
  1: [[.18, .78], [.48, 1], [.48, 0]],
  2: null, 3: null, 4: [[.6, 0], [.6, 1], [.04, .3], [.84, .3]], 5: null, 6: null, 7: null, 8: null, 9: null
};
export const anioNuevo = (d = new Date()) => d.getFullYear() + (d.getMonth() === 0 ? 0 : 1);
// Suaviza una línea quebrada (para números y siluetas)
function chaikin(p, n = 2) {
  for (let k = 0; k < n; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1];
      q.push([ax * .75 + bx * .25, ay * .75 + by * .25], [ax * .25 + bx * .75, ay * .25 + by * .75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}
Object.assign(GLIFOS, {
  2: chaikin([[.06, .74], [.14, .92], [.36, 1], [.6, .95], [.74, .8], [.72, .62], [.56, .45], [.04, 0], [.82, 0]], 2),
  3: chaikin([[.08, .88], [.3, 1], [.6, .98], [.74, .8], [.6, .6], [.34, .54], [.62, .5], [.78, .3], [.64, .06], [.34, 0], [.06, .12]], 2),
  5: [[.78, 1], [.2, 1], [.14, .56], ...chaikin([[.14, .56], [.42, .64], [.68, .56], [.78, .32], [.66, .08], [.38, 0], [.08, .1]], 2)],
  6: chaikin([[.7, .96], [.44, 1], [.2, .82], [.08, .5], [.12, .18], [.36, 0], [.64, .04], [.78, .26], [.7, .48], [.44, .56], [.18, .44], [.1, .3]], 2),
  7: chaikin([[.02, 1], [.82, 1], [.55, .6], [.32, 0]], 1),
  8: chaikin([[.42, .54], [.18, .66], [.16, .88], [.42, 1], [.68, .88], [.66, .66], [.42, .54], [.12, .38], [.1, .12], [.42, 0], [.74, .12], [.72, .38], [.42, .54]], 2),
  9: chaikin([[.72, .6], [.5, .46], [.22, .52], [.12, .76], [.3, .98], [.58, .98], [.74, .78], [.72, .4], [.6, .1], [.36, 0], [.12, .08]], 2)
});

const enCaja = (lineas, [x0, y0, x1, y1]) => lineas.map(l => l.map(([x, y]) => [x0 + x * (x1 - x0), y0 + y * (y1 - y0)]));

// ---------- Luces de estudio reutilizables ----------
// Foco cenital teñido: un cono de luz que baja desde el techo del estudio y se apaga antes de los autos.
const foco = (esc, tono, x, { fuerza = .16, ancho = .2, inclinacion = 0 } = {}) => new Velo(esc, {
  capa: 0, brillo: true,
  frag: `void main(){ vec2 p=vUv; float asp=uRes.x/uRes.y, d=1.-p.y;
    float dx=(p.x-${f(x)}-d*${f(inclinacion)})*asp, w=${f(ancho)}*(.2+d*1.3);
    float a=exp(-pow(dx/w,2.))*smoothstep(0.,.12,d)*(1.-smoothstep(.25,.8,d));
    a*=.8+.2*noise(vec2(p.x*6.+uTime*.15,d*3.-uTime*.08));
    gl_FragColor=vec4(${vec3(tono)},a*${f(fuerza)}); }`
});
// Resplandor difuso en el techo, como un panel de luz suave sobre el estudio.
const techo = (esc, tono, fuerza = .14) => new Velo(esc, {
  capa: 0, brillo: true,
  frag: `void main(){ vec2 p=vUv; float n=fbm(vec2(p.x*2.2+uTime*.03,p.y*1.5));
    float a=smoothstep(.55,1.,p.y)*(.55+.45*n); gl_FragColor=vec4(${vec3(tono)},a*${f(fuerza)}); }`
});
// Polvo de luz que flota en el aire del estudio.
const polvo = (esc, colores, cantidad = 70, opacidad = .7) => new Campo(esc, {
  cantidad, formas: [F.punto, F.destello], tam: [2, 6], velocidad: [3, 9], sube: true, vaiven: 8, frecuencia: .4,
  titilar: .8, titilarPotencia: 3, brillo: true, opacidad, colores, area: CIELO
});
// Bokeh lejano: discos desenfocados muy tenues, como luces fuera de foco al fondo del estudio.
const bokeh = (esc, colores, cantidad = 14, opacidad = .16) => new Campo(esc, {
  cantidad, formas: [F.bokeh], tam: [18, 46], velocidad: [2, 5], sube: true, vaiven: 10, frecuencia: .2,
  titilar: .5, brillo: true, opacidad, colores, area: [0, .58, 1, 1]
});
// Fuegos finos en lo alto: un anillo de chispas y su destello, sin cohete que cruce la escena.
function fuego(esc, ch, colores, { x = al(.08, .92), y = al(.78, .92), tam = 1, n = 46 } = {}) {
  const px = x * esc.w, py = y * esc.h, v = (esc.movil ? 95 : 140) * tam;
  ch.emitir(px, py, { vida: .3, tam: 110 * tam, forma: F.bokeh, color: colores[0] });
  ch.estallido(px, py, n, { velocidad: v, anillo: true, vida: 1.5, color: colores, tam: 5, forma: [F.brasa, F.destello] });
  ch.estallido(px, py, Math.round(n * .4), { velocidad: v * .5, vida: 1.1, color: colores, tam: 4, forma: F.brasa });
}

// ---------- Definiciones por temporada ----------
// montar(ctx): ctx = { esc, em (remate del título), sello (pieza de texto de la temporada) }
export const ESTUDIO = {
  navidad: {
    nombre: 'Nochebuena de estudio', css: ['luces-guirnalda'],
    montar({ esc }) {
      techo(esc, '#2f7a5a', .1);
      foco(esc, '#ffe2a6', .62, { fuerza: .14, ancho: .24 });
      foco(esc, '#bfe3cf', .2, { fuerza: .07, ancho: .16, inclinacion: .1 });
      new Campo(esc, { cantidad: 150, tam: [2.5, 11], velocidad: [16, 40], vaiven: 14, frecuencia: .6, giro: .5, viento: 5, opacidad: .8, area: [0, .4, 1, 1],
        elegir: z => ({ forma: z > .78 ? F.copo : F.punto, color: z > .55 ? '#fffaf0' : '#f3e2b8' }) });
      bokeh(esc, ['#edce89', '#c94a3d', '#3f8f6b']);
      // Trineo dorado lejano: cruza alto y pequeño, dejando polvo de oro.
      const oro = new Chispas(esc, { max: 500, gravedad: 12, arrastre: .9, parpadeo: .35 });
      new Volador(esc, { cuadros: [arte.trineo(0), arte.trineo(1)], ancho: 252, alto: 70, escala: .55, escalaMovil: .42, duracion: 13, intervalo: 20, retraso: 3, opacidad: .9,
        ruta: u => [-.2 + 1.4 * u, .9 + .035 * Math.sin(u * Math.PI)], aleteo: .16, inclinar: .4, bob: 2,
        alMover: (x, y, t, dt, u, v) => {
          const s = v.mesh.scale.y, n = Math.ceil(dt * 70);
          for (let k = 0; k < n; k++) oro.emitir(x - 112 * s + al(-5, 5), y - 14 * s + al(-3, 3), { vx: al(-24, -3), vy: al(-16, 4), vida: al(.9, 1.6), tam: al(3, 7), color: uno(['#ffe3a3', '#fff6dc', '#e5c893']), forma: Math.random() < .3 ? F.destello : F.brasa, giro: 3 });
        } });
    }
  },
  'ano-nuevo': {
    nombre: 'Gala de medianoche', css: ['brillo-titulo'], cuenta: true,
    montar({ esc }) {
      techo(esc, '#c9cfdb', .09);
      foco(esc, '#f4ead2', .62, { fuerza: .13, ancho: .22 });
      polvo(esc, ['#e9edf5', '#ffffff', '#e5c893'], 80, .75);
      // Burbujas de champaña finas, solo en la franja alta.
      new Campo(esc, { cantidad: 36, formas: [F.burbuja], tam: [4, 12], velocidad: [16, 34], sube: true, vaiven: 7, frecuencia: 1.8, opacidad: .45, colores: ['#fff6dd', '#f3e3b5', '#ffffff'], area: [0, .45, 1, 1] });
      const ch = new Chispas(esc, { max: 900, gravedad: 60, arrastre: 1.2, parpadeo: .5 });
      const paleta = [['#fff0c8', '#e5c893', '#ffffff'], ['#e9edf5', '#cfd6e2', '#ffffff']];
      programar(esc, () => al(3.2, 5.5), () => fuego(esc, ch, uno(paleta)), 1.5);
      // Bengala que escribe el año: se calcula solo (en diciembre el que viene, en enero el que empezó).
      const digitos = [...String(anioNuevo())].map((c, i) => GLIFOS[c].map(([x, y]) => [i * .26 + (x + y * .12) * .2, y]));
      const caja = () => esc.movil ? [.3, .74, .7, .9] : [.7, .72, .9, .9];
      const bengala = new Chispas(esc, { max: 700, gravedad: 160, arrastre: .6, parpadeo: .7 });
      new Trazo(esc, { trazos: () => enCaja(digitos, caja()), tam: esc.movil ? 4 : 5.5, paso: 2.6, dibujar: 5, mantener: 3.5, apagar: 1.2, pausa: 2.5, retraso: .8, color: '#f1d9ae', brillar: .4,
        alDibujar: (x, y) => { for (let k = 0; k < 2; k++) bengala.emitir(x, y, { vx: al(-80, 80), vy: al(-10, 110), vida: al(.3, .7), tam: al(2, 4.5), color: uno(['#fff4cf', '#f1d9ae', '#ffffff']), forma: F.brasa }); bengala.emitir(x, y, { vida: .1, tam: 22, forma: F.destello, color: '#fff' }); },
        alTerminar: () => { const c = caja(); fuego(esc, ch, paleta[0], { x: c[2], y: c[3], tam: .7, n: 34 }); } });
    }
  },
  enamorados: {
    nombre: 'Rosa y oro', css: [],
    montar({ esc, em }) {
      techo(esc, '#b3263e', .1);
      foco(esc, '#ffd6cf', .62, { fuerza: .14, ancho: .22 });
      foco(esc, '#ff8fa3', .22, { fuerza: .06, ancho: .14, inclinacion: .12 });
      new Campo(esc, { cantidad: 38, formas: [F.petalo], tam: [9, 18], velocidad: [10, 24], vaiven: 22, frecuencia: .5, giro: .8, voltear: true, viento: 6, opacidad: .75,
        colores: ['#f6c1c4', '#e8a0a8', '#f9dcd6', '#c84a62'], area: [0, .42, 1, 1] });
      new Campo(esc, { cantidad: 16, formas: [F.corazon], tam: [6, 13], velocidad: [5, 12], sube: true, vaiven: 10, frecuencia: .4, titilar: .6, brillo: true, opacidad: .35, colores: ['#ffb3c1', '#f2b8b5'], area: CIELO });
      polvo(esc, ['#ffe3e0', '#f2b8b5', '#e5c893'], 40, .55);
      // El remate del título late cada tanto, como un pulso.
      if (em) programar(esc, 8, () => { em.classList.remove('latido'); void em.offsetWidth; em.classList.add('latido'); }, 2.5);
    }
  },
  patrimonios: {
    nombre: 'Luz de museo', css: [],
    montar({ esc }) {
      techo(esc, '#8a5a3a', .1);
      foco(esc, '#ffe6bf', .3, { fuerza: .12, ancho: .12, inclinacion: .18 });
      foco(esc, '#ffe6bf', .62, { fuerza: .15, ancho: .16, inclinacion: .1 });
      foco(esc, '#ffd9a8', .92, { fuerza: .1, ancho: .12, inclinacion: .06 });
      polvo(esc, ['#ffe8c4', '#ebc798', '#fff6e6'], 110, .7);
      bokeh(esc, ['#ebc798', '#c99a64'], 10, .12);
    }
  },
  patrias: {
    nombre: 'Gala tricolor', css: ['banderines'],
    montar({ esc }) {
      techo(esc, '#20407a', .12);
      foco(esc, '#fff2d8', .62, { fuerza: .13, ancho: .22 });
      new Campo(esc, { cantidad: 46, formas: [F.confeti], tam: [6, 11], velocidad: [14, 30], vaiven: 16, frecuencia: .7, giro: 1.4, voltear: true, viento: 4, opacidad: .7,
        colores: ['#d52b1e', '#f5f2ea', '#2f5fbf'], area: [0, .45, 1, 1] });
      polvo(esc, ['#ffe1ab', '#ffffff'], 40, .55);
      const ch = new Chispas(esc, { max: 900, gravedad: 60, arrastre: 1.2, parpadeo: .45 });
      const tricolor = ['#ff4b3e', '#ffffff', '#4f7fe0'];
      let n = 0;
      programar(esc, () => al(3.5, 6), () => {
        if (++n % 4) return fuego(esc, ch, tricolor);
        // Cada cuarto estallido, la estrella de la bandera dibujada con chispas.
        const x = al(.15, .85) * esc.w, y = al(.8, .9) * esc.h, e = esc.movil ? .55 : .8, puntas = [];
        for (let k = 0; k < 10; k++) { const r = k % 2 ? .42 : 1, a = Math.PI / 2 + k * Math.PI / 5; puntas.push([Math.cos(a) * r, Math.sin(a) * r]); }
        for (let k = 0; k < 10; k++) {
          const [ax, ay] = puntas[k], [bx, by] = puntas[(k + 1) % 10];
          for (let j = 0; j < 6; j++) ch.emitir(x, y, { vx: (ax + (bx - ax) * j / 6) * 130 * e, vy: (ay + (by - ay) * j / 6) * 130 * e, vida: 1.7, tam: 7, color: '#ffffff', forma: F.brasa });
        }
      }, 2);
    }
  },
  halloween: {
    nombre: 'Ámbar de medianoche', css: [],
    montar({ esc }) {
      techo(esc, '#4a2a6e', .12);
      foco(esc, '#ffb765', .62, { fuerza: .12, ancho: .22 });
      // Luna llena con halo, en la esquina alta (lejos de los autos).
      const centro = esc.movil ? [.84, .9] : [.88, .84], radio = esc.movil ? 20 : 30;
      new Velo(esc, { capa: 0, uniformes: { uLuna: { value: centro }, uR: { value: radio } },
        frag: `uniform vec2 uLuna; uniform float uR;
        void main(){ vec2 px=vUv*uRes, c=uLuna*uRes; float d=length(px-c);
          float disco=1.-smoothstep(uR-1.5,uR+.5,d), cr=fbm((px-c)/uR*2.4+3.1);
          vec3 col=mix(vec3(1.,.9,.72),vec3(.85,.7,.5),smoothstep(.35,.75,cr));
          float h=exp(-max(d-uR,0.)/(uR*.9))*.35;
          gl_FragColor=vec4(mix(vec3(1.,.72,.38),col,disco),disco+h*(1.-disco)); }` });
      new Campo(esc, { cantidad: 60, formas: [F.brasa], tam: [3, 9], velocidad: [10, 26], sube: true, vaiven: 12, frecuencia: .9, titilar: .7, brillo: true, opacidad: .8,
        colores: ['#ffb765', '#ff8a3d', '#ffd08a'], area: [0, .4, 1, 1] });
      new Campo(esc, { cantidad: 18, formas: [F.hoja, F.roble], tam: [10, 18], velocidad: [10, 22], vaiven: 22, frecuencia: .5, giro: 1, voltear: true, viento: 7, opacidad: .7,
        colores: ['#c8752a', '#a5491d', '#e0a050'], area: [0, .45, 1, 1] });
      // Bandada de murciélagos que cruza delante de la luna cada tanto.
      const texturas = [arte.murcielago(true), arte.murcielago(false)];
      const bats = Array.from({ length: 6 }, (_, i) => ({
        v: new Volador(esc, { cuadros: texturas, ancho: 84, alto: 42, escala: al(.38, .62), escalaMovil: .4, duracion: al(7, 9), soloManual: true, aleteo: al(.07, .1), fase: i, bob: 5, bobFrecuencia: 5, ruta: () => [0, 0] }),
        dy: al(-.05, .05), dx: i * .04, fase: al(0, 6)
      }));
      programar(esc, 14, () => bats.forEach(b => b.v.lanzar(u => [-.12 - b.dx + 1.3 * u, centro[1] - .03 + b.dy + .04 * Math.sin(u * 7 + b.fase)])), 4);
    }
  }
};
