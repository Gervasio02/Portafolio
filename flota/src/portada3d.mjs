// Portada 3D de la página de inicio: Cayenne, Huracán y 911 modelados en código, con personalización
// del auto (llantas, frenos y línea, color y efectos). Reemplaza la foto de la portada cuando hay WebGL.
// Se empaqueta con Three.js en public/js/portada3d.js: node scripts/construir-portada3d.mjs
// Origen del diseño: Propuestas-portada/portada-3d.html (sin el selector de fondo ni la carga de .glb).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

function portada(raiz) {
  /* =====================================================================
     CONFIGURACIÓN
     ===================================================================== */
  const PINTURAS = [
    ['Blanco perla', '#e8e6df'], ['Negro obsidiana', '#0b0b0d'], ['Gris cemento', '#8b9094'],
    ['Verde lima', '#7cc21e'], ['Naranja volcán', '#e0561b'], ['Celeste racing', '#5fb4dc'],
    ['Violeta profundo', '#4e2a84'], ['Rosa frambuesa', '#b8285f'], ['Amarillo solar', '#f0b400'],
    ['Verde jade', '#1f6b55'], ['Champaña', '#b39a6b'],
  ];
  // Detalles: color de calipers y de la línea lateral
  const DETALLES = [
    ['Dorado', '#d4b275'], ['Rojo racing', '#c4161c'], ['Naranja', '#ff6a13'], ['Amarillo', '#f5c400'],
    ['Verde lima', '#8bd61f'], ['Turquesa', '#16c2c2'], ['Azul eléctrico', '#2463ff'], ['Violeta', '#8a3ffc'],
    ['Rosa neón', '#ff2d87'], ['Blanco', '#f2f2f0'], ['Negro', '#151518'],
  ];
  // Acabados de llanta. Dorado satinado por defecto: combina con el degradado metálico del portal (#f1d9ae → #d8b373).
  const LLANTAS = {
    'Dorado satinado': { muestra: 'linear-gradient(135deg,#f1d9ae,#c9a050)', color: 0xe8c277, metalness: 1, roughness: 0.27, clearcoat: 0.5 },
    'Bronce':          { muestra: 'linear-gradient(135deg,#c08a55,#7d4f28)', color: 0xa06a3a, metalness: 1, roughness: 0.34, clearcoat: 0.4 },
    'Oro rosa':        { muestra: 'linear-gradient(135deg,#f0c2b0,#c27f69)', color: 0xd8957f, metalness: 1, roughness: 0.28, clearcoat: 0.5 },
    'Titanio tornasol':{ muestra: 'conic-gradient(#8a6cff,#2ec4b6,#ffd166,#ef476f,#8a6cff)', color: 0xb9bcc4, metalness: 1, roughness: 0.2, clearcoat: 1, iridiscencia: 1 },
    'Azul anodizado':  { muestra: 'linear-gradient(135deg,#5b8cff,#1b3a9e)', color: 0x2f5fe0, metalness: 1, roughness: 0.25, clearcoat: 0.8 },
    'Verde esmeralda': { muestra: 'linear-gradient(135deg,#3ddc97,#0b6b47)', color: 0x169a62, metalness: 1, roughness: 0.25, clearcoat: 0.8 },
    'Rojo cereza':     { muestra: 'linear-gradient(135deg,#ff5a6a,#9a0f22)', color: 0xc0182e, metalness: 0.9, roughness: 0.25, clearcoat: 0.9 },
    'Blanco satinado': { muestra: '#f1f1ee', color: 0xefeeea, metalness: 0.2, roughness: 0.35, clearcoat: 0.6 },
    'Negro piano':     { muestra: '#0c0c0e', color: 0x0a0a0c, metalness: 0.3, roughness: 0.12, clearcoat: 1 },
  };
  // Estado inicial: auto blanco perla (destaca sobre el fondo negro), llantas y detalles dorados
  const INICIAL = { auto: 'huracan', pintura: '#e8e6df', detalle: 'Dorado', llanta: 'Dorado satinado' };
  const DETALLE_INI = DETALLES.find(d => d[0] === INICIAL.detalle)[1];

  /* Perfiles: u va de 0 (cola) a 1 (nariz); alturas y medios anchos en metros. */
  const PERFILES = {
    cayenne: {
      // Referencia: Porsche Cayenne Coupé E3 · largo 4.930, ancho 1.983, alto ~1.65, entre ejes 2.895 mm
      nombre: 'Cayenne Coupé', marca: 'Porsche', tipo: 'SUV coupé', L: 4.93,
      ruedas: { u: [0.218, 0.805], R: 0.39, holgura: 0.06, track: 0.87, ancho: 0.29, diseno: 'v' },
      techo: [[0,1.04],[.012,1.1],[.05,1.14],[.2,1.145],[.4,1.125],[.6,1.105],[.7,1.09],[.8,1.065],[.9,1.035],[.96,.99],[.99,.9],[1,.8]],
      piso:  [[0,.36],[.03,.32],[.1,.27],[.9,.27],[.96,.34],[1,.42]],
      ancho: [[0,.93],[.04,.96],[.22,.99],[.45,.975],[.65,.975],[.8,.99],[.95,.95],[1,.86]],
      bulto: [[0,0],[.12,.02],[.22,.03],[.32,0],[.7,0],[.8,.03],[.9,.025],[1,0]],
      Nup: 4.2, Ndn: 5, tumble: 0.08, fin: 13, finT: 50, finTe: 0.18, faldon: 0.13,
      cabina: { u0: .03, u1: .70, N: 3.6, taper: .26,
        techo: [[.03,1.15],[.06,1.24],[.1,1.33],[.16,1.45],[.24,1.57],[.34,1.65],[.46,1.675],[.54,1.66],[.6,1.53],[.65,1.38],[.7,1.12]],
        ancho: [[.03,.72],[.1,.79],[.3,.83],[.55,.83],[.7,.76]],
        vidrios: { parabrisas: { uBase: .69, uTop: .565, pA: .3 }, luneta: { uBase: .075, uTop: .21, pA: .36 },
          lateral: { u0: .17, u0top: .27, u1: .664, u1top: .573, cintura: .045, techo: .065, subida: [.22, .5], pilares: [.47], anchoPilar: .014 } } },
      etiquetas: [['Mantención al día', 'Tracción integral, lista para cordillera'], ['5 pasajeros', 'Maletero amplio · climatizador'], ['Garantía informada aparte', 'Se devuelve al cierre']],
      detalles(a) {
        for (const l of [1, -1]) {
          a.tira(.962, .986, .56 * l, .9 * l, .022, a.m.farol);
          a.tira(.975, .99, .62 * l, .84 * l, .01, a.m.farol, { arriba: false, n: 16 });
          a.espejo(.66, l);
          a.riel(l);
          a.escape({ y: .43, z: .54 * l, r: .043 }); a.escape({ y: .43, z: .67 * l, r: .043 });
          a.linea([[1.02, .62 * l], [1.04, .82 * l], [.98, .88 * l]], .016, a.m.trasera);
        }
        // Cola: barra de luz completa, alerón sobre la luneta, parachoques oscuro con difusor y patente
        a.linea([[1.03, -.8], [1.035, 0], [1.03, .8]], .012, a.m.trasera);
        a.labio({ u0: .032, u1: .075, pA: .5, alto: .035, mat: a.m.pintura });
        a.caja({ y0: .3, y1: .52, z: .84, r: .06, salida: .025, mat: a.m.difusor });
        a.placa(.63);
        a.tira(.993, .993, .32, -.32, .05, a.m.negro, { n: 30 });
        a.tira(.99, .99, .7, -.7, .06, a.m.negro, { arriba: false, n: 40 });
        a.lineaAcento(.28, .7, -.12);
      },
    },
    huracan: {
      // Referencia: Lamborghini Huracán EVO/STO · largo 4.520, ancho 1.933, alto 1.165, entre ejes 2.620 mm
      nombre: 'Huracán', marca: 'Lamborghini', tipo: 'Superdeportivo', L: 4.52,
      ruedas: { u: [0.199, 0.779], R: 0.345, holgura: 0.05, track: 0.82, ancho: 0.28, diseno: 'multi' },
      techo: [[0,.9],[.015,.95],[.1,.98],[.22,.99],[.36,.96],[.5,.90],[.62,.84],[.72,.79],[.8,.76],[.88,.65],[.94,.52],[.98,.41],[1,.34]],
      piso:  [[0,.28],[.03,.2],[.1,.13],[.92,.13],[.97,.2],[1,.3]],
      ancho: [[0,.92],[.07,.95],[.2,.965],[.36,.93],[.55,.9],[.78,.94],[.93,.86],[1,.7]],
      bulto: [[0,0],[.15,.04],[.24,.04],[.34,0],[.68,0],[.77,.06],[.88,.06],[.96,.02],[1,0]],
      Nup: 5.5, Ndn: 6, tumble: 0.25, fin: 10, finT: 70, finTe: 0.12,
      cabina: { u0: .27, u1: .745, N: 3, taper: .38,
        techo: [[.27,.97],[.33,1.05],[.42,1.14],[.5,1.165],[.56,1.14],[.64,1.02],[.7,.9],[.745,.8]],
        ancho: [[.27,.55],[.38,.68],[.52,.7],[.64,.68],[.745,.6]],
        vidrios: { parabrisas: { uBase: .736, uTop: .572, pA: .3 }, luneta: { uBase: .3, uTop: .39, pA: .5 },
          lateral: { u0: .39, u1: .70, u1top: .585, cintura: .03, techo: .045, subida: [.47, 1.3] } } },
      etiquetas: [['Mantención al día', 'Motor central V10 revisado'], ['2 pasajeros', 'Experiencia de pista'], ['Garantía informada aparte', 'Se devuelve al cierre']],
      detalles(a) {
        for (const l of [1, -1]) {
          a.tira(.895, .962, .5 * l, .86 * l, .012, a.m.farol);
          a.tira(.915, .952, .58 * l, .8 * l, .008, a.m.farol, { n: 20 });
          a.toma(.315, l);
          a.espejo(.69, l);
          // Luces traseras en "Y": barra superior que sube hacia afuera y baja por la esquina
          a.linea([[.8, .3 * l], [.835, .62 * l], [.81, .8 * l], [.7, .84 * l]], .012, a.m.trasera);
          a.linea([[.765, .38 * l], [.79, .66 * l]], .007, a.m.trasera);
          a.escape({ y: .53, z: .2 * l, r: .058, salida: .07 });
        }
        // Cola: rejilla de panal, difusor con aletas, patente y alerón sobre pilares
        a.caja({ y0: .44, y1: .69, z: .8, r: .05, salida: .018, mat: a.m.panal });
        a.caja({ y0: .17, y1: .35, z: .84, r: .04, salida: .09, mat: a.m.difusor });
        a.aletas({ y0: .1, y1: .3, zs: [-.62, -.42, -.22, 0, .22, .42, .62], largo: .34, mat: a.m.difusor });
        a.placa(.39);
        a.ala({ x: -2.02, y: 1.2, span: 1.78, cuerda: .3, pilarZ: .34, mat: a.m.pintura });
        a.tira(.985, .985, .7, -.7, .05, a.m.negro, { arriba: false, n: 40 });
        a.lineaAcento(.27, .7, -.28);
      },
    },
    p911: {
      // Referencia: Porsche 911 (992) · largo 4.519, ancho 1.852, alto 1.298, entre ejes 2.450 mm · cola ducktail tipo Sport Classic
      nombre: '911', marca: 'Porsche', tipo: 'Deportivo icónico', L: 4.52,
      ruedas: { u: [0.239, 0.781], R: 0.345, holgura: 0.05, track: 0.79, ancho: 0.27, diseno: 'y' },
      techo: [[0,.86],[.02,.91],[.06,.93],[.15,.935],[.25,.92],[.4,.895],[.55,.865],[.62,.84],[.7,.81],[.78,.785],[.86,.745],[.93,.665],[.975,.56],[1,.46]],
      piso:  [[0,.26],[.03,.2],[.1,.15],[.9,.15],[.97,.2],[1,.3]],
      ancho: [[0,.86],[.05,.9],[.24,.926],[.42,.88],[.6,.865],[.78,.9],[.93,.85],[1,.7]],
      bulto: [[0,0],[.08,.02],[.18,.055],[.28,.05],[.38,0],[.68,0],[.76,.08],[.86,.09],[.94,.05],[1,0]],
      Nup: 2.8, Ndn: 3.6, tumble: 0.14, fin: 9, finT: 22, finTe: 0.26,
      cabina: { u0: .03, u1: .63, N: 2.8, taper: .32,
        techo: [[.03,.95],[.1,1.02],[.2,1.12],[.3,1.21],[.4,1.27],[.47,1.297],[.51,1.29],[.555,1.19],[.6,1.0],[.63,.85]],
        ancho: [[.03,.6],[.15,.66],[.3,.7],[.45,.72],[.58,.71],[.63,.66]],
        vidrios: { parabrisas: { uBase: .62, uTop: .527, pA: .32 }, luneta: { uBase: .19, uTop: .36, pA: .45 },
          rejilla: { uBase: .095, uTop: .175, pA: .55 },
          lateral: { u0: .30, u1: .603, u1top: .535, cintura: .03, techo: .05, subida: [.43, 1.4] } } },
      etiquetas: [['Mantención al día', 'Motor bóxer revisado'], ['2+2 pasajeros', 'Clásico para cada día'], ['Garantía informada aparte', 'Se devuelve al cierre']],
      detalles(a) {
        for (const l of [1, -1]) {
          a.faroRedondo(.935, .68 * l, .088);
          a.espejo(.6, l);
          a.escape({ y: .29, z: .44 * l, r: .045, ovalo: 1.5, salida: .045 });
          a.linea([[.8, .62 * l], [.78, .76 * l], [.72, .8 * l]], .012, a.m.trasera);
        }
        // Cola: barra de luz completa, ducktail, rejilla del motor, parachoques oscuro y patente
        a.linea([[.8, -.66], [.805, 0], [.8, .66]], .011, a.m.trasera);
        a.labio({ u0: .034, u1: .095, pA: .42, alto: .09, mat: a.m.pintura });
        a.caja({ y0: .2, y1: .36, z: .74, r: .05, salida: .025, mat: a.m.difusor });
        a.placa(.52);
        a.tira(.99, .99, .62, -.62, .04, a.m.negro, { arriba: false, n: 40 });
        a.lineaAcento(.33, .7, -.3);
      },
    },
  };
  const ORDEN = ['cayenne', 'huracan', 'p911'];

  /* =====================================================================
     RENDER
     ===================================================================== */
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = raiz.querySelector('canvas');
  const respirar = () => new Promise(r => setTimeout(r, 16));  // cede el hilo entre auto y auto para no trabar la página
  const tam = { w: 1, h: 1 };
  const medir = () => { tam.w = Math.max(1, raiz.clientWidth); tam.h = Math.max(1, raiz.clientHeight); };
  medir();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    return Promise.reject(e);   // sin WebGL: se queda la foto de portada
  }
  let DPR = Math.min(devicePixelRatio, 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(tam.w, tam.h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;

  const escena = new THREE.Scene();
  escena.background = new THREE.Color(0x0d0d0c);
  escena.fog = new THREE.Fog(0x0d0d0c, 12, 30);
  const pmrem = new THREE.PMREMGenerator(renderer);

  // Estudio propio para los reflejos: tiras de luz largas (como un showroom) y un acento dorado
  function entornoEstudio() {
    const e = new THREE.Scene();
    const sala = new THREE.Mesh(new THREE.BoxGeometry(34, 16, 34), new THREE.MeshBasicMaterial({ color: 0x0c0b0a, side: THREE.BackSide }));
    sala.position.y = 7; e.add(sala);
    const luz = (w, h, int, color, pos, rot) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(int), side: THREE.DoubleSide }));
      m.position.set(...pos); m.rotation.set(...rot); e.add(m);
    };
    luz(18, 2.2, 2.4, 0xffffff, [0, 10, 0], [Math.PI / 2, 0, 0]);          // tira cenital a lo largo
    luz(18, 0.9, 2.0, 0xffffff, [0, 10, 3.2], [Math.PI / 2, 0, 0]);
    luz(18, 0.9, 2.0, 0xffffff, [0, 10, -3.2], [Math.PI / 2, 0, 0]);
    luz(20, 1.1, 2.6, 0xffffff, [0, 3.6, 11], [0, 0, 0]);                  // tiras laterales a la altura de la cintura
    luz(20, 1.1, 2.6, 0xffffff, [0, 3.6, -11], [0, 0, 0]);
    luz(1.2, 7, 2.4, 0xf1d9ae, [13, 3.5, 0], [0, Math.PI / 2, 0]);        // acento dorado
    luz(1.2, 7, 1.6, 0xffffff, [-13, 3.5, 0], [0, Math.PI / 2, 0]);
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ color: 0x1a1816 }));
    piso.rotation.x = -Math.PI / 2; e.add(piso);
    const tex = pmrem.fromScene(e, 0.02).texture;
    e.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    return tex;
  }
  escena.environment = entornoEstudio();
  pmrem.dispose();
  escena.environmentIntensity = 1.2;
  const camara = new THREE.PerspectiveCamera(30, tam.w / tam.h, 0.1, 100);

  const clave = new THREE.DirectionalLight(0xfff6e8, 0.7); clave.position.set(4, 8, 5); escena.add(clave);

  /* =====================================================================
     GEOMETRÍA
     ===================================================================== */
  function spline(k) {
    const n = k.length;
    return u => {
      if (u <= k[0][0]) return k[0][1];
      if (u >= k[n - 1][0]) return k[n - 1][1];
      let i = 0; while (u > k[i + 1][0]) i++;
      const p0 = k[Math.max(i - 1, 0)][1], p1 = k[i][1], p2 = k[i + 1][1], p3 = k[Math.min(i + 2, n - 1)][1];
      const t = (u - k[i][0]) / (k[i + 1][0] - k[i][0]), t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
  }
  const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  const thAt = j => -Math.PI / 2 + 2 * Math.PI * j;
  // Malla paramétrica (u a lo largo, θ alrededor). clasif(u, θ) → 0/1 permite dos materiales.
  function superficie(fn, nu, nv, clasif) {
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3), us = [];
    let p = 0;
    for (let i = 0; i <= nu; i++) {
      const u = (1 - Math.cos(Math.PI * i / nu)) / 2; us.push(u);
      for (let j = 0; j <= nv; j++) { const v = fn(u, thAt(j / nv)); pos[p++] = v.x; pos[p++] = v.y; pos[p++] = v.z; }
    }
    const g0 = [], g1 = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      const dest = clasif && clasif((us[i] + us[i + 1]) / 2, thAt((j + 0.5) / nv)) ? g1 : g0;
      dest.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(g0.concat(g1));
    if (clasif) { g.addGroup(0, g0.length, 0); g.addGroup(g0.length, g1.length, 1); }
    g.computeVertexNormals();
    return g;
  }
  function texturaRadial(stops, w = 256) {
    const c = document.createElement('canvas'); c.width = c.height = w;
    const x = c.getContext('2d'), g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, w, w);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  /* =====================================================================
     MATERIALES (compartidos por los tres autos)
     ===================================================================== */
  const planoSolido = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -3);  // muestra x <= corte
  const planoHolo   = new THREE.Plane(new THREE.Vector3(1, 0, 0), 3);    // muestra x >= corte
  const clipS = [planoSolido], clipH = [planoHolo];
  // Texturas generadas en código (sin descargas)
  function texturaPanal() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#060607'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#2b2b2e'; x.lineWidth = 2.2;
    const r = 10, h = r * Math.sqrt(3);
    for (let fila = -1; fila < 256 / h + 2; fila++) for (let col = -1; col < 256 / (r * 1.5) + 2; col++) {
      const cx = col * r * 1.5, cy = fila * h + (col % 2 ? h / 2 : 0);
      x.beginPath(); for (let k = 0; k < 6; k++) { const an = Math.PI / 3 * k; x.lineTo(cx + r * Math.cos(an), cy + r * Math.sin(an)); } x.closePath(); x.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.anisotropy = 4; return t;
  }
  function texturaLamas() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 16; const x = c.getContext('2d');
    x.fillStyle = '#050506'; x.fillRect(0, 0, 512, 16);
    for (let i = 0; i < 40; i++) { const g = x.createLinearGradient(i * 12.8, 0, i * 12.8 + 7, 0); g.addColorStop(0, '#1d1d20'); g.addColorStop(1, '#3a3a3e'); x.fillStyle = g; x.fillRect(i * 12.8 + 2, 0, 6, 16); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function texturaPlaca() {
    const c = document.createElement('canvas'); c.width = 520; c.height = 112; const x = c.getContext('2d');
    x.fillStyle = '#f1ede4'; x.fillRect(0, 0, 520, 112);
    x.strokeStyle = '#1c170f'; x.lineWidth = 6; x.strokeRect(5, 5, 510, 102);
    x.fillStyle = '#c9a45c'; x.fillRect(22, 84, 476, 3);
    x.fillStyle = '#1c170f'; x.font = '600 54px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('RENTACAR', 260, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const M = {
    pintura: new THREE.MeshPhysicalMaterial({ color: INICIAL.pintura, metalness: 0.35, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.9, clippingPlanes: clipS }),
    vidrio:  new THREE.MeshPhysicalMaterial({ color: 0x0a0c10, metalness: 0.1, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1, clippingPlanes: clipS }),
    negro:   new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.8, clippingPlanes: clipS }),
    marco:   new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, clippingPlanes: clipS }),
    escape:  new THREE.MeshStandardMaterial({ color: 0xa8977a, metalness: 1, roughness: 0.28, clippingPlanes: clipS }),
    panal:   new THREE.MeshStandardMaterial({ color: 0xffffff, map: texturaPanal(), roughness: 0.6, metalness: 0.3, clippingPlanes: clipS }),
    rejilla: new THREE.MeshStandardMaterial({ color: 0xffffff, map: texturaLamas(), roughness: 0.55, metalness: 0.2, clippingPlanes: clipS }),
    difusor: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.5, metalness: 0.2, clippingPlanes: clipS }),
    placa:   new THREE.MeshStandardMaterial({ map: texturaPlaca(), roughness: 0.45, clippingPlanes: clipS }),
    goma:    new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.92, clippingPlanes: clipS }),
    llanta:  (() => { const d = LLANTAS[INICIAL.llanta]; return new THREE.MeshPhysicalMaterial({ color: d.color, metalness: d.metalness, roughness: d.roughness, clearcoat: d.clearcoat, clearcoatRoughness: 0.08, envMapIntensity: 1.45, clippingPlanes: clipS }); })(),
    disco:   new THREE.MeshStandardMaterial({ map: texturaDisco(), metalness: 0.85, roughness: 0.38, clippingPlanes: clipS }),
    campana: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: 0.7, roughness: 0.35, clippingPlanes: clipS }),
    cromo:   new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.12, clippingPlanes: clipS }),
    caliper: new THREE.MeshPhysicalMaterial({ color: DETALLE_INI, roughness: 0.3, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, clippingPlanes: clipS }),
    acento:  new THREE.MeshBasicMaterial({ color: new THREE.Color(DETALLE_INI).multiplyScalar(2.2), clippingPlanes: clipS }),
    farol:   new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.4, 6.2), clippingPlanes: clipS }),
    trasera: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.25, 0.35), clippingPlanes: clipS }),
    holo:    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.05, 0.55), wireframe: true, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: clipH, fog: false }),
  };

  /* =====================================================================
     DISEÑOS DE LLANTA (tomados de las fotos de referencia). Cualquiera sirve para cualquier auto.
     ===================================================================== */
  const DISENOS = [
    { id: 'v',     nombre: 'Aspa · estilo Cayenne' },
    { id: 'y',     nombre: 'Y · estilo GT3' },
    { id: 'multi', nombre: 'Multirradio · estilo Huracán' },
    { id: 'malla', nombre: 'Malla' },
    { id: 'garra', nombre: 'Garra' },
  ];
  // Devuelve los radios como polígonos (en metros, para una llanta de radio rLl)
  function trazosLlanta(diseno, rLl) {
    const polis = [], T = Math.PI * 2;
    const pol = (r, a) => new THREE.Vector2(Math.cos(a) * r * rLl, Math.sin(a) * r * rLl);
    const trazo = (r0, a0, r1, a1, w0, w1, extra = 0) => {
      let p0 = pol(r0, a0), p1 = pol(r1, a1);
      const d = p1.clone().sub(p0).normalize(), n = new THREE.Vector2(-d.y, d.x);
      if (extra) { p0 = p0.addScaledVector(d, -extra); p1 = p1.addScaledVector(d, extra); }
      polis.push([p0.clone().addScaledVector(n, w0 / 2), p1.clone().addScaledVector(n, w1 / 2), p1.clone().addScaledVector(n, -w1 / 2), p0.clone().addScaledVector(n, -w0 / 2)]);
    };
    // radio curvo: varios tramos que siguen un ángulo creciente
    const curvo = (r0, r1, a0, giro, w0, w1, tramos = 8, desde = 0) => {
      const at = t => [r0 + (r1 - r0) * t, a0 + giro * t * t, w0 + (w1 - w0) * t];
      for (let i = desde; i < tramos; i++) {
        const [ra, aa, wa] = at(i / tramos), [rb, ab, wb] = at((i + 1) / tramos);
        trazo(ra, aa, rb, ab, wa, wb, 0.004);
      }
      return at;
    };
    if (diseno === 'y') {
      for (let k = 0; k < 5; k++) {
        const a = k * T / 5;
        trazo(0.22, a, 0.6, a, 0.05, 0.034);
        trazo(0.57, a, 0.99, a + 0.2, 0.028, 0.02);
        trazo(0.57, a, 0.99, a - 0.2, 0.028, 0.02);
      }
    } else if (diseno === 'v') {
      for (let k = 0; k < 5; k++) {
        const a = k * T / 5;
        trazo(0.22, a, 0.42, a + 0.06, 0.06, 0.05);
        trazo(0.4, a + 0.06, 0.99, a + 0.06 + 0.28, 0.042, 0.022);
        trazo(0.4, a + 0.06, 0.99, a + 0.06 - 0.16, 0.042, 0.022);
      }
    } else if (diseno === 'malla') {
      // tipo BBS/Rotiform: 10 radios rectos y un enrejado de diagonales cruzadas
      for (let k = 0; k < 10; k++) {
        const a = k * T / 10, m = T / 20;
        trazo(0.25, a, 0.99, a, 0.02, 0.015);
        trazo(0.5, a, 0.99, a + m, 0.013, 0.011); trazo(0.5, a, 0.99, a - m, 0.013, 0.011);
        trazo(0.27, a, 0.62, a + m, 0.013, 0.011); trazo(0.27, a, 0.62, a - m, 0.013, 0.011);
      }
    } else if (diseno === 'garra') {
      // tipo Vossen: 6 brazos curvos que terminan en dos puntas
      for (let k = 0; k < 6; k++) {
        const a = k * T / 6;
        const at = curvo(0.24, 0.99, a, 0.8, 0.062, 0.024, 9);
        const [rf, af] = at(0.5);
        trazo(rf, af, 0.99, af - 0.18, 0.03, 0.016, 0.004);
      }
    } else {
      for (let k = 0; k < 10; k++) {
        const a = k * T / 10;
        trazo(0.26, a + 0.04, 0.99, a + 0.18, 0.017, 0.012);
        trazo(0.26, a - 0.04, 0.99, a + 0.03, 0.017, 0.012);
      }
    }
    return polis;
  }
  const cacheRadios = new Map();
  function geoRadios(diseno, rLl) {
    const clave = diseno + ':' + rLl.toFixed(3);
    if (cacheRadios.has(clave)) return cacheRadios.get(clave);
    const formas = trazosLlanta(diseno, rLl).map(p => new THREE.Shape(p));
    formas.push(new THREE.Shape().absarc(0, 0, rLl * 0.26, 0, Math.PI * 2, false));   // centro
    const g = new THREE.ExtrudeGeometry(formas, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 28 });
    g.translate(0, 0, -0.03);
    cacheRadios.set(clave, g);
    return g;
  }
  // Ícono SVG del diseño (mismos polígonos que el modelo 3D)
  function iconoLlanta(diseno) {
    const rl = 0.25, k = 40 / rl;
    const polis = trazosLlanta(diseno, rl).map(p => `<polygon points="${p.map(v => `${(v.x * k).toFixed(1)},${(-v.y * k).toFixed(1)}`).join(' ')}"/>`).join('');
    return `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="47" fill="#151515"/><circle r="41" fill="#26272a"/>
      <g fill="#e2bd72">${polis}<circle r="${(0.26 * rl * k).toFixed(1)}"/></g><circle r="41.5" fill="none" stroke="#e2bd72" stroke-width="3"/><circle r="4" fill="#111"/></svg>`;
  }
  const geoMazaRed = new THREE.CylinderGeometry(0.05, 0.056, 0.05, 28); geoMazaRed.rotateX(Math.PI / 2);
  const geoMazaHex = new THREE.CylinderGeometry(0.05, 0.056, 0.05, 6); geoMazaHex.rotateX(Math.PI / 2);
  const mazaDe = d => d === 'y' ? geoMazaHex : geoMazaRed;

  // Caliper: bloque curvo que abraza el disco, con extremos redondeados
  function geoCaliper(rDisco) {
    const rI = rDisco * 0.62, rO = rDisco * 1.07, rm = (rI + rO) / 2, rh = (rO - rI) / 2, s = 0.42, pts = [];
    const pol = (r, a) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
    for (let i = 0; i <= 16; i++) pts.push(pol(rO, -s + 2 * s * i / 16));
    for (let i = 1; i < 8; i++) { const c = pol(rm, s), f = s + Math.PI * i / 8; pts.push(new THREE.Vector2(c.x + Math.cos(f) * rh, c.y + Math.sin(f) * rh)); }
    for (let i = 0; i <= 16; i++) pts.push(pol(rI, s - 2 * s * i / 16));
    for (let i = 1; i < 8; i++) { const c = pol(rm, -s), f = -s + Math.PI + Math.PI * i / 8; pts.push(new THREE.Vector2(c.x + Math.cos(f) * rh, c.y + Math.sin(f) * rh)); }
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.07, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 3 });
    g.translate(0, 0, -0.035);
    return g;
  }
  // Disco perforado y ventilado
  function texturaDisco() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 20, 128, 128, 128); g.addColorStop(0, '#8d9096'); g.addColorStop(1, '#5f6268');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1;
    for (let r = 70; r < 126; r += 3) { x.beginPath(); x.arc(128, 128, r, 0, Math.PI * 2); x.stroke(); }
    x.fillStyle = '#141416';
    [[82, 0], [96, 0.5], [110, 0]].forEach(([r, off]) => {
      for (let i = 0; i < 24; i++) { const a = (i + off) / 24 * Math.PI * 2; x.beginPath(); x.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 3.4, 0, Math.PI * 2); x.fill(); }
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  /* =====================================================================
     CONSTRUCCIÓN DE UN AUTO A PARTIR DE SU PERFIL
     ===================================================================== */
  function crearAuto(P) {
    const L = P.L, Rr = P.ruedas, R = Rr.R, RA = R + Rr.holgura, TRACK = Rr.track;
    const WX = Rr.u.map(u => (u - 0.5) * L);
    const techo = spline(P.techo), piso = spline(P.piso), ancho = spline(P.ancho), bultoS = spline(P.bulto);
    const N = P.Nup ?? P.N, ND = P.Ndn ?? N, TB = P.tumble;
    const bulto = u => Math.max(0, bultoS(u));
    // Redondeo de nariz y cola: exponentes altos = cara más plana y recta
    const fin = u => u < 0.5
      ? Math.pow(Math.max(0, 1 - Math.pow(1 - 2 * u, P.finT ?? P.fin)), P.finTe ?? 0.32)
      : Math.pow(Math.max(0, 1 - Math.pow(2 * u - 1, P.fin)), 0.32);
    const gB = zn => Math.exp(-(((zn - 0.78) / 0.17) ** 2));
    function pisoArco(u) {
      const x = (u - 0.5) * L; let b = piso(u);
      for (const w of WX) { const dx = x - w; if (Math.abs(dx) < RA) b = Math.max(b, R + Math.sqrt(RA * RA - dx * dx)); }
      return Math.min(b, techo(u) - 0.012);
    }
    function seccion(u, interno) {
      const t = techo(u), b = interno ? piso(u) : pisoArco(u), f = fin(u);
      const k = interno ? 0.93 : 1;
      return { C: (t + b) / 2, H: (t - b) / 2 * f * k, W: ancho(u) * f * (interno ? 0.7 : 1), B: interno ? 0 : bulto(u) * f };
    }
    function punto(u, th, interno = false) {
      const { C, H, W, B } = seccion(u, interno);
      const c = Math.cos(th), s = Math.sin(th), e = 2 / (s >= 0 ? N : ND), ks = sp(s, e), zn = Math.abs(sp(c, e));
      let y = C + H * ks, z = W * sp(c, e);
      if (ks > 0) y += B * gB(zn) * Math.sqrt(ks);
      z *= 1 - TB * Math.pow(Math.max(0, ks), 1.5);
      z *= 1 - 0.05 * Math.pow(Math.max(0, -ks), 2);
      return new THREE.Vector3((u - 0.5) * L, y, z);
    }
    // Altura de la cara superior de la carrocería en un z dado (búsqueda binaria sobre el parámetro)
    function topeCuerpo(u, z) {
      const { C, H, W, B } = seccion(u, false), az = Math.abs(z);
      let lo = 0, hi = 1;
      for (let i = 0; i < 14; i++) {
        const ks = (lo + hi) / 2, zn = Math.pow(Math.max(0, 1 - Math.pow(ks, N)), 1 / N);
        if (W * zn * (1 - TB * Math.pow(ks, 1.5)) > az) lo = ks; else hi = ks;
      }
      const ks = lo, zn = Math.pow(Math.max(0, 1 - Math.pow(ks, N)), 1 / N);
      return C + H * ks + B * gB(zn) * Math.sqrt(ks);
    }
    const normal = (u, th) => {
      const e = 1e-3, p = punto(u, th);
      return punto(Math.min(u + e, 1), th).sub(p).cross(punto(u, th + e).sub(p)).normalize();
    };
    // θ a partir de un "z normalizado" con signo (+ derecha, − izquierda) y mitad superior/inferior
    const angulo = (zn, arriba = true) => {
      const a = Math.acos(Math.min(1, Math.pow(Math.min(1, Math.abs(zn)), (arriba ? N : ND) / 2)));
      const th = arriba ? a : -a;
      return zn < 0 ? Math.PI - th : th;
    };

    // Cabina con techo y pilares pintados
    const Cb = P.cabina, roof = spline(Cb.techo), anchoC = spline(Cb.ancho);
    const cab = s => { const u = Cb.u0 + s * (Cb.u1 - Cb.u0), base = techo(u) - 0.012; return { u, Hc: Math.max(0, roof(u) - base), Wc: anchoC(u) }; };
    function puntoCabina(s, th) {
      const { u, Hc, Wc } = cab(s), c = Math.cos(th), sn = Math.sin(th), p = sp(sn, 2 / Cb.N);
      if (p >= 0) {
        const z = Wc * sp(c, 2 / Cb.N) * (1 - Cb.taper * p);
        return new THREE.Vector3((u - 0.5) * L, topeCuerpo(u, z) - 0.015 + Hc * p, z);
      }
      const z = Wc * sp(c, 2 / Cb.N);
      return new THREE.Vector3((u - 0.5) * L, topeCuerpo(u, z) - 0.06 + p * 0.12, z);
    }
    const grupo = new THREE.Group(), solido = new THREE.Group(), holo = new THREE.Group();
    grupo.add(solido, holo); grupo.visible = false;

    const faldon = P.faldon ? (u, th) => (punto(u, th).y < piso(u) + P.faldon ? 1 : 0) : null;
    solido.add(new THREE.Mesh(superficie(punto, 200, 96, faldon), faldon ? [M.pintura, M.negro] : M.pintura));
    solido.add(new THREE.Mesh(superficie((u, th) => punto(u, th, true), 60, 24), M.negro));
    solido.add(new THREE.Mesh(superficie(puntoCabina, 150, 80), M.pintura));
    holo.add(new THREE.Mesh(superficie(punto, 64, 24), M.holo));
    holo.add(new THREE.Mesh(superficie(puntoCabina, 32, 16), M.holo));

    const lerp = THREE.MathUtils.lerp, sDe = u => (u - Cb.u0) / (Cb.u1 - Cb.u0);
    // Pieza delgada sobre una superficie: fn(a, b) da puntos; se separa 'desplazo' hacia afuera. Lleva UV (a, b).
    function parche(fn, na, nb, desplazo, mat, repetir = [1, 1]) {
      const pts = [], uv = [];
      for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) { pts.push(fn(i / na, j / nb)); uv.push(i / na * repetir[0], j / nb * repetir[1]); }
      const pos = new Float32Array(pts.length * 3); pts.forEach((q, k) => q.toArray(pos, k * 3));
      let idx = [];
      for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + na + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      let nr = g.attributes.normal, d = 0;
      for (let k = 0; k < pts.length; k++) d += nr.getX(k) * pts[k].x * 0.2 + nr.getY(k) * (pts[k].y - 0.6) + nr.getZ(k) * pts[k].z;
      if (d < 0) { for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]]; g.setIndex(idx); g.computeVertexNormals(); nr = g.attributes.normal; }
      for (let k = 0; k < pts.length; k++) { pos[k * 3] += nr.getX(k) * desplazo; pos[k * 3 + 1] += nr.getY(k) * desplazo; pos[k * 3 + 2] += nr.getZ(k) * desplazo; }
      g.attributes.position.needsUpdate = true; g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); solido.add(m); return m;
    }
    const normalCabina = (u, th) => {
      const e = 1e-3, s0 = sDe(u), p = puntoCabina(s0, th);
      return puntoCabina(Math.min(1, s0 + e), th).sub(p).cross(puntoCabina(s0, th + e).sub(p)).normalize();
    };

    // Vidrios: piezas propias sobre la cabina, con bordes lisos y marco negro brillante
    function crearVidrios() {
      const V = Cb.vidrios;
      function marco(fn, n, desplazo, centro) {
        const pts = [];
        const borde = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]];
        for (const [a0, b0, a1, b1] of borde) for (let i = 0; i < n; i++) { const t = i / n; pts.push(fn(lerp(a0, a1, t), lerp(b0, b1, t))); }
        pts.forEach(q => q.add(q.clone().sub(centro).setX(q.x * 0.2 - centro.x * 0.2).normalize().multiplyScalar(desplazo)));
        solido.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.2), n * 8, 0.0075, 6, true), M.marco));
      }
      const centro = new THREE.Vector3(0, 0.6, 0);
      // Parabrisas y luneta: franjas de la cabina entre dos posiciones a lo largo y un ángulo de pilar
      for (const P2 of [V.parabrisas, V.luneta]) {
        if (!P2) continue;
        const thA = Math.asin(Math.pow(P2.pA, Cb.N / 2));
        const fn = (a, b) => puntoCabina(sDe(lerp(P2.uBase, P2.uTop, b)), lerp(thA, Math.PI - thA, a));
        parche(fn, 40, 22, 0.004, M.vidrio); marco(fn, 24, 0.006, centro);
      }
      if (V.rejilla) {   // rejilla de motor con lamas (911)
        const P2 = V.rejilla, thA = Math.asin(Math.pow(P2.pA, Cb.N / 2));
        const fn = (a, b) => puntoCabina(sDe(lerp(P2.uBase, P2.uTop, b)), lerp(thA, Math.PI - thA, a));
        parche(fn, 48, 12, 0.003, M.rejilla, [1, 1]); marco(fn, 24, 0.005, centro);
      }
      // Ventanas laterales: entre la línea de cintura y el techo, con pilares inclinados
      const Lt = V.lateral;
      const yb = u => topeCuerpo(u, anchoC(u)) + Lt.cintura + Math.max(0, Lt.subida[0] - u) * Lt.subida[1];
      const yt = u => roof(u) - Lt.techo;
      function enLado(u, y, lado) {
        const s = sDe(u); let lo = 0, hi = Math.PI / 2;
        for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (puntoCabina(s, m).y < y) lo = m; else hi = m; }
        const q = puntoCabina(s, (lo + hi) / 2); q.z *= lado; return q;
      }
      for (const lado of [1, -1]) {
        const fn = (a, b) => {
          const u = lerp(lerp(Lt.u0, Lt.u0top ?? Lt.u0, b), lerp(Lt.u1, Lt.u1top, b), a);
          const y0 = yb(u), y1 = Math.max(y0, yt(u));
          return enLado(u, lerp(y0, y1, b), lado);
        };
        parche(fn, 60, 14, 0.004, M.vidrio); marco(fn, 30, 0.006, centro);
        for (const up of (Lt.pilares || [])) {
          const w = Lt.anchoPilar || 0.014;
          parche((a, b) => { const u = up + (a - 0.5) * 2 * w; return enLado(u, lerp(yb(u), Math.max(yb(u), yt(u)), b), lado); }, 4, 10, 0.007, M.marco);
        }
      }
    }

    function rectRed(w, h, r) {
      const s2 = new THREE.Shape(), x = -w / 2, y = -h / 2;
      s2.moveTo(x + r, y); s2.lineTo(x + w - r, y); s2.quadraticCurveTo(x + w, y, x + w, y + r);
      s2.lineTo(x + w, y + h - r); s2.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      s2.lineTo(x + r, y + h); s2.quadraticCurveTo(x, y + h, x, y + h - r);
      s2.lineTo(x, y + r); s2.quadraticCurveTo(x, y, x + r, y);
      return s2;
    }
    // Superficie de la cola: x de la carrocería en (y, z), o null si el punto queda fuera de la silueta
    function xCola(y, z) {
      const dentro = u => {
        const { C, H, W } = seccion(u, false); if (H <= 1e-4 || W <= 1e-4) return false;
        const dy = (y - C) / H, e = dy >= 0 ? N : ND;
        const zEf = Math.abs(z) / (1 - TB * Math.pow(Math.max(0, Math.min(1, dy)), 1.5));
        return Math.pow(zEf / W, e) + Math.pow(Math.abs(dy), e) <= 1;
      };
      let lo = 0, hi = 0.12;
      if (!dentro(hi)) return null;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (dentro(m)) hi = m; else lo = m; }
      return (hi - 0.5) * L;
    }
    const yArriba = u => u >= Cb.u0 && u <= Cb.u1 ? puntoCabina(sDe(u), Math.PI / 2).y : techo(u);

    // Herramientas para los detalles de cada modelo
    const a = {
      m: M,
      // Panel redondeado pegado a la cola (rejilla, parachoques, difusor); sobresale 'salida'
      caja({ y0, y1, z, r = 0.04, salida = 0.02, mat }) {
        const yc = (y0 + y1) / 2, xs = [];
        for (const yy of [y0 + 0.01, yc, y1 - 0.01]) for (const zz of [-z + 0.01, -z / 2, 0, z / 2, z - 0.01]) { const x = xCola(yy, zz); if (x !== null) xs.push(x); }
        const xMin = xs.length ? Math.min(...xs) : -L / 2, xMax = xs.length ? Math.max(...xs) : -L / 2 + 0.1;
        const g = new THREE.ExtrudeGeometry(rectRed(2 * z, y1 - y0, r), { depth: xMax - xMin + salida + 0.04, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 });
        g.rotateY(-Math.PI / 2);
        const m = new THREE.Mesh(g, mat); m.position.set(xMax + 0.04, yc, 0); solido.add(m); return m;
      },
      // Aletas verticales del difusor
      aletas({ y0, y1, zs, largo = 0.3, mat }) {
        const g = new THREE.BoxGeometry(largo, y1 - y0, 0.012);
        for (const z of zs) { const x = xCola((y0 + y1) / 2 + 0.06, z) ?? -L / 2 + 0.1; const m = new THREE.Mesh(g, mat); m.position.set(x - largo / 2 + 0.06, (y0 + y1) / 2, z); solido.add(m); }
      },
      // Línea luminosa sobre la cola, dada como puntos (y, z)
      linea(pts, radio, mat) {
        const v = [];
        for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 10; k++) {
          const t = k / 10, y = lerp(pts[i][0], pts[i + 1][0], t), z = lerp(pts[i][1], pts[i + 1][1], t), x = xCola(y, z);
          if (x !== null) v.push(new THREE.Vector3(x - radio * 0.5, y, z));
        }
        const y = pts.at(-1)[0], z = pts.at(-1)[1], x = xCola(y, z); if (x !== null) v.push(new THREE.Vector3(x - radio * 0.5, y, z));
        if (v.length > 1) solido.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), v.length * 3, radio, 8, false), mat));
      },
      // Salida de escape (redonda u ovalada)
      escape({ y, z, r, ovalo = 1, salida = 0.05 }) {
        const x = xCola(y, z) ?? -L / 2 + 0.08, g = new THREE.Group();
        const tubo = new THREE.CylinderGeometry(r, r, 0.18, 32, 1, true); tubo.rotateZ(Math.PI / 2);
        g.add(new THREE.Mesh(tubo, M.escape));
        const boca = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 8, 32), M.escape); boca.rotation.y = Math.PI / 2; boca.position.x = -0.09; g.add(boca);
        const fondo = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 24), M.negro); fondo.rotation.y = -Math.PI / 2; fondo.position.x = -0.06; g.add(fondo);
        g.scale.set(1, 1, ovalo); g.position.set(x - salida + 0.09, y, z); solido.add(g);
      },
      placa(y) {
        a.caja({ y0: y - 0.068, y1: y + 0.068, z: 0.29, r: 0.015, salida: 0.006, mat: M.marco });
        const x = xCola(y, 0) ?? -L / 2;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), M.placa);
        p.geometry.rotateY(-Math.PI / 2); p.position.set(x - 0.016, y, 0); solido.add(p);
      },
      // Alerón sobre pilares (Huracán)
      ala({ x, y, span, cuerda, grosor = 0.045, pilarZ, mat }) {
        const sh = new THREE.Shape();
        sh.moveTo(cuerda / 2, 0); sh.quadraticCurveTo(cuerda * 0.1, grosor * 1.1, -cuerda / 2, grosor * 0.55);
        sh.lineTo(-cuerda / 2, grosor * 0.2); sh.quadraticCurveTo(0, -grosor * 0.35, cuerda / 2, 0);
        const g = new THREE.ExtrudeGeometry(sh, { depth: span, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
        g.translate(0, 0, -span / 2);
        const w = new THREE.Mesh(g, mat); w.position.set(x, y, 0); w.rotation.z = -0.06; solido.add(w);
        for (const l of [1, -1]) {
          const placaLat = new THREE.Mesh(new THREE.BoxGeometry(cuerda + 0.08, 0.15, 0.012), mat); placaLat.position.set(x - 0.02, y + 0.01, l * (span / 2 + 0.006)); solido.add(placaLat);
          const u = (x - 0.04) / L + 0.5, base = techo(u) - 0.02, alto = y - base;
          const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, alto, 0.02), mat); pil.position.set(x - 0.03, base + alto / 2, l * pilarZ); pil.rotation.z = 0.12; solido.add(pil);
        }
      },
      // Labio levantado que sigue la superficie superior (ducktail del 911, alerón de la Cayenne Coupé)
      labio({ u0, u1, pA, alto, mat }) {
        const thA = Math.asin(Math.pow(pA, Cb.N / 2));
        const borde = aa => Math.min(1, 6 * Math.min(aa, 1 - aa));
        const lev = (u, aa) => alto * THREE.MathUtils.smoothstep((u1 - u) / (u1 - u0), 0, 1) * borde(aa);
        const sup = (u, th, extra) => puntoCabina(sDe(u), th).addScaledVector(normalCabina(u, th), extra);
        parche((aa, b) => { const u = lerp(u1, u0, b), th = lerp(thA, Math.PI - thA, aa); return sup(u, th, 0.004 + lev(u, aa)); }, 40, 14, 0, mat);
        parche((aa, t) => { const th = lerp(thA, Math.PI - thA, aa); return sup(u0, th, 0.004 + lev(u0, aa) * t); }, 40, 3, 0, mat);
      },
      tira(u0, u1, zn0, zn1, radio, mat, { arriba = true, n = 40 } = {}) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n, u = u0 + (u1 - u0) * t, th = angulo(zn0 + (zn1 - zn0) * t, arriba);
          pts.push(punto(u, th).add(normal(u, th).multiplyScalar(radio * 0.55)));
        }
        solido.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, radio, 8, false), mat));
      },
      lineaAcento(u0, u1, th) {
        for (const l of [1, -1]) {
          const t = l > 0 ? th : Math.PI - th, pts = [];
          for (let i = 0; i <= 40; i++) { const u = u0 + (u1 - u0) * i / 40; pts.push(punto(u, t).add(normal(u, t).multiplyScalar(0.004))); }
          solido.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.006, 6, false), M.acento));
        }
      },
      faroRedondo(u, zn, r) {
        const th = angulo(zn), p = punto(u, th), n = normal(u, th);
        const disco = new THREE.Mesh(new THREE.CircleGeometry(r, 40), M.farol);
        const aro = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.16, 10, 48), M.cromo);
        for (const o of [disco, aro]) { o.position.copy(p).addScaledVector(n, 0.006); o.lookAt(o.position.clone().add(n)); solido.add(o); }
        const drl = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.006, 6, 40), M.farol);
        drl.position.copy(p).addScaledVector(n, 0.01); drl.lookAt(drl.position.clone().add(n)); solido.add(drl);
      },
      tubo(u, zn, r, arriba = false) {
        const th = angulo(zn, arriba), p = punto(u, th), n = normal(u, th);
        const g = new THREE.CylinderGeometry(r, r * 0.95, 0.12, 24, 1, true); g.rotateX(Math.PI / 2);
        const t = new THREE.Mesh(g, M.cromo); t.position.copy(p); t.lookAt(p.clone().add(n)); solido.add(t);
        const fondo = new THREE.Mesh(new THREE.CircleGeometry(r * 0.85, 20), M.negro);
        fondo.position.copy(p).addScaledVector(n, 0.01); fondo.lookAt(fondo.position.clone().add(n)); solido.add(fondo);
      },
      espejo(u, lado) {
        const z = (anchoC(u) + 0.16) * lado, y = topeCuerpo(u, anchoC(u)) + 0.07;
        const e = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), M.pintura);
        e.scale.set(0.11, 0.055, 0.085); e.position.set((u - 0.5) * L, y, z); solido.add(e);
        const brazo = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.14), M.negro);
        brazo.position.set((u - 0.5) * L, y - 0.03, z - lado * 0.08); solido.add(brazo);
      },
      riel(lado) {
        const pts = [], th = Math.asin(Math.pow(0.9, Cb.N / 2));
        for (let i = 0; i <= 30; i++) { const s = 0.24 + 0.46 * i / 30; pts.push(puntoCabina(s, lado > 0 ? th : Math.PI - th).add(new THREE.Vector3(0, 0.03, 0))); }
        solido.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.014, 6, false), M.cromo));
      },
      toma(u, lado) {
        const th = lado > 0 ? 0.1 : Math.PI - 0.1, p = punto(u, th), n = normal(u, th);
        const t = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), M.negro);
        t.scale.set(0.42, 0.13, 0.07); t.position.copy(p).addScaledVector(n, -0.03); t.rotation.z = 0.18; solido.add(t);
      },
    };
    crearVidrios();
    P.detalles(a);

    // Ruedas
    const giros = [];
    const escR = R / 0.34, w = Rr.ancho / 2;
    const perfil = [[.245,-.96],[.31,-1],[.333,-.86],[.34,-.54],[.34,.54],[.333,.86],[.31,1],[.245,.96]].map(([r, y]) => new THREE.Vector2(r * escR, y * w));
    const geoNeum = new THREE.LatheGeometry(perfil, 64); geoNeum.rotateX(Math.PI / 2);
    const rLl = 0.245 * escR;
    const geoBarril = new THREE.CylinderGeometry(rLl, rLl, w * 1.7, 40, 1, true); geoBarril.rotateX(Math.PI / 2);
    const geoLabio = new THREE.TorusGeometry(rLl - 0.004, 0.014, 10, 64);
    const rines = [], mazas = [];
    const geoTapa = new THREE.CylinderGeometry(0.022, 0.022, 0.008, 24); geoTapa.rotateX(Math.PI / 2);
    const geoAro = new THREE.TorusGeometry(0.04, 0.004, 6, 32);
    const rDisco = rLl * 0.84;
    const geoDisco = new THREE.CylinderGeometry(rDisco, rDisco, 0.028, 64); geoDisco.rotateX(Math.PI / 2);
    const geoCampana = new THREE.CylinderGeometry(rDisco * 0.44, rDisco * 0.5, 0.05, 40); geoCampana.rotateX(Math.PI / 2);
    const geoCal = geoCaliper(rDisco);
    for (const x of WX) for (const lado of [1, -1]) {
      const g = new THREE.Group(); g.position.set(x, R, lado * TRACK); if (lado < 0) g.rotation.y = Math.PI;
      const gira = new THREE.Group(); g.add(gira); giros.push({ g: gira, lado });
      gira.add(new THREE.Mesh(geoNeum, M.goma), new THREE.Mesh(geoBarril, M.difusor));
      const labio = new THREE.Mesh(geoLabio, M.llanta); labio.position.z = w * 0.8; gira.add(labio);
      const rr = new THREE.Mesh(geoRadios(Rr.diseno, rLl), M.llanta); rr.position.z = w * 0.66; gira.add(rr); rines.push(rr);
      const m = new THREE.Mesh(mazaDe(Rr.diseno), M.marco); m.position.z = w * 0.66; gira.add(m); mazas.push(m);
      const tapa = new THREE.Mesh(geoTapa, M.llanta); tapa.position.z = w * 0.66 + 0.028; gira.add(tapa);
      const aro = new THREE.Mesh(geoAro, M.llanta); aro.position.z = w * 0.66 + 0.024; gira.add(aro);
      gira.add(new THREE.Mesh(geoDisco, M.disco));
      const camp = new THREE.Mesh(geoCampana, M.campana); camp.position.z = 0.02; gira.add(camp);
      // caliper fijo (no gira con la rueda), hacia atrás y arriba en ambos lados
      const cal = new THREE.Mesh(geoCal, M.caliper); cal.rotation.z = lado > 0 ? 2.45 : Math.PI - 2.45; cal.position.z = 0.004; g.add(cal);
      solido.add(g);
      const h = new THREE.Mesh(geoNeum, M.holo); h.position.copy(g.position); holo.add(h);
    }

    // Datos para cámara, etiquetas y efectos
    const alto = Math.max(...Cb.techo.map(k => k[1]));
    const anchoMax = Math.max(...P.ancho.map(k => k[1]));
    return {
      P, grupo, solido, holo, giros, rines, mazas, rLl, diseno: Rr.diseno,
      proc: [...solido.children], procHolo: [...holo.children],
      dims: new THREE.Vector3(L, alto, anchoMax * 2),
      limite: L / 2 + 0.3,
      marcas: [
        new THREE.Vector3(WX[1], R, TRACK + 0.16),
        new THREE.Vector3((((Cb.u0 + Cb.u1) / 2) - 0.5) * L, alto + 0.04, 0.3),
        new THREE.Vector3(-L / 2 + 0.12, techo(0.06) - 0.1, 0.55),
      ],
    };
  }


  /* =====================================================================
     ESCENA: piso, sombra, grilla, escaneo
     ===================================================================== */
  const auto = new THREE.Group(); escena.add(auto);
  let espejo = new Reflector(new THREE.CircleGeometry(40, 64), { textureWidth: tam.w * DPR * 0.5, textureHeight: tam.h * DPR * 0.5, color: 0x8f8b84 });
  espejo.rotation.x = -Math.PI / 2; escena.add(espejo);
  const veloMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const velo = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), veloMat); velo.rotation.x = -Math.PI / 2; velo.position.y = 0.002; escena.add(velo);
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.0), new THREE.MeshBasicMaterial({
    map: texturaRadial([[0, 'rgba(0,0,0,.95)'], [.55, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.004; auto.add(sombra);
  const grilla = new THREE.GridHelper(24, 48, 0xe5c893, 0xe5c893);
  grilla.material.transparent = true; grilla.material.opacity = 0.05; grilla.material.depthWrite = false; grilla.position.y = 0.006; escena.add(grilla);
  const anillo = new THREE.Mesh(new THREE.RingGeometry(3.3, 3.32, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.7, 1.0), transparent: true, opacity: 0.22, depthWrite: false }));
  anillo.rotation.x = -Math.PI / 2; anillo.position.y = 0.008; escena.add(anillo);
  const escaneo = new THREE.Group();
  const lamina = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.9), new THREE.MeshBasicMaterial({
    map: texturaRadial([[0, 'rgba(241,217,174,.5)'], [.6, 'rgba(216,179,115,.16)'], [1, 'rgba(216,179,115,0)']]),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  lamina.rotation.y = Math.PI / 2; escaneo.add(lamina);
  const filo = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 2.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 6.4, 3.4) }));
  filo.position.y = 0.01; escaneo.add(filo);
  auto.add(escaneo);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(DPR);
  composer.addPass(new RenderPass(escena, camara));
  const bloom = new UnrealBloomPass(new THREE.Vector2(tam.w, tam.h), 0.4, 0.4, 2.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Estudio fijo: fondo negro del portal. El usuario personaliza el auto, no los colores del sitio.
  const FONDO = '#0d0d0c';
  escena.background.set(FONDO); escena.fog.color.set(FONDO);
  veloMat.map = texturaRadial([[0, 'rgba(13,13,12,.62)'], [.08, 'rgba(13,13,12,.8)'], [.25, 'rgba(13,13,12,1)'], [1, 'rgba(13,13,12,1)']]);

  /* =====================================================================
     ESTADO E INTERFAZ
     ===================================================================== */
  const autos = {};
  let actual = null, clavePendiente = null;
  let limiteCorte = 2.6, corte = -3, corteObjetivo = 3, velCorte = 2.4, inicioRevelado = Infinity;
  let girar = !reducido, lucesOn = true, modoHolo = false;
  let yaw = 0, yawObjetivo = 0, inercia = 0, arrastrando = false, ultimoX = 0;
  let progresoSuave = 0, ultimoScroll = scrollY, velRueda = 0, escCam = 1;
  const colorPintura = new THREE.Color(INICIAL.pintura), colorDetalle = new THREE.Color(DETALLE_INI), colorLlanta = new THREE.Color(LLANTAS[INICIAL.llanta].color);
  const $ = id => document.getElementById(id);

  function marcarUnico(cont, btn) { cont.querySelectorAll('[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', b === btn)); }
  function crearMuestras(id, lista, alElegir, inicial) {
    const cont = $(id);
    lista.forEach(([nombre, color], i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'muestra'; b.style.background = color; b.title = nombre; b.setAttribute('aria-label', nombre);
      b.setAttribute('aria-pressed', i === inicial);
      b.addEventListener('click', () => { marcarUnico(cont, b); alElegir(color, i); });
      cont.appendChild(b);
    });
  }
  crearMuestras('op3dPintura', PINTURAS, (c, i) => colorPintura.set(PINTURAS[i][2] || c), 0);
  crearMuestras('op3dDetalle', DETALLES, (c, i) => { colorDetalle.set(DETALLES[i][2] || c); }, DETALLES.findIndex(d => d[0] === INICIAL.detalle));
  {
    // Diseños de llanta: se aplican al auto que se está viendo
    const contD = $('op3dDiseno');
    DISENOS.forEach(d => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'disenio'; b.dataset.diseno = d.id; b.title = d.nombre;
      b.setAttribute('aria-label', 'Llanta ' + d.nombre); b.setAttribute('aria-pressed', 'false'); b.innerHTML = iconoLlanta(d.id);
      b.addEventListener('click', () => { if (actual) { aplicarDiseno(actual, d.id); marcarUnico(contD, b); } });
      contD.appendChild(b);
    });
    const nombres = Object.keys(LLANTAS);
    crearMuestras('op3dLlanta', nombres.map(n => [n, LLANTAS[n].muestra]), (c, i) => {
      const d = LLANTAS[nombres[i]]; colorLlanta.setHex(d.color);
      M.llanta.metalness = d.metalness; M.llanta.roughness = d.roughness; M.llanta.clearcoat = d.clearcoat;
      M.llanta.iridescence = d.iridiscencia || 0;
    }, nombres.indexOf(INICIAL.llanta));
  }
  const selector = $('selector3d');
  ORDEN.forEach(k => {
    const P = PERFILES[k], b = document.createElement('button');
    b.type = 'button'; b.dataset.auto = k; b.setAttribute('aria-pressed', 'false');
    const n = document.createElement('b'), t = document.createElement('span');
    n.textContent = P.nombre; t.textContent = P.tipo; b.append(n, t);
    b.addEventListener('click', () => elegirAuto(k));
    selector.appendChild(b);
  });
  // El panel de personalización parte minimizado; se abre con el botón +
  const btnPlegar = $('btnPlegar3d'), cuerpoSel = $('selCuerpo3d');
  const plegar = v => { btnPlegar.setAttribute('aria-expanded', v); cuerpoSel.hidden = !v; btnPlegar.textContent = v ? '−' : '+'; };
  plegar(false);
  btnPlegar.addEventListener('click', () => plegar(btnPlegar.getAttribute('aria-expanded') !== 'true'));
  const alternar = (id, fn, inicial) => {
    const b = $(id); if (inicial !== undefined) b.setAttribute('aria-pressed', inicial);
    b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); fn(v); });
  };
  alternar('btn3dLuces', v => lucesOn = v);
  alternar('btn3dGiro', v => girar = v, girar);
  alternar('btn3dHolo', v => { modoHolo = v; corteObjetivo = v ? -limiteCorte : limiteCorte; velCorte = 2.4; inicioRevelado = performance.now(); });

  // Arrastre sobre la portada (no sobre botones, formularios ni paneles)
  const zonaArrastre = document.querySelector('.showroom') || document.body;
  const esControl = el => el.closest?.('a,button,input,select,textarea,label,form,dialog,.estudio3d,.search-wrap,.portal-assistant');
  let punteroActivo = null;
  zonaArrastre.addEventListener('pointerdown', e => {
    if (e.button > 0 || esControl(e.target)) return;
    punteroActivo = e.pointerId; arrastrando = true; ultimoX = e.clientX; inercia = 0; zonaArrastre.classList.add('arrastrando3d');
  });
  addEventListener('pointermove', e => {
    if (!arrastrando || e.pointerId !== punteroActivo) return;
    const dx = e.clientX - ultimoX; ultimoX = e.clientX;
    const paso = dx * (e.pointerType === 'touch' ? 0.011 : 0.008);
    yawObjetivo += paso; inercia = paso;
  });
  const soltar = e => { if (e.pointerId !== punteroActivo) return; arrastrando = false; punteroActivo = null; zonaArrastre.classList.remove('arrastrando3d'); };
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);

  function aplicarDiseno(A, id) {
    A.diseno = id;
    A.rines.forEach(m => m.geometry = geoRadios(id, A.rLl));
    A.mazas.forEach(m => m.geometry = mazaDe(id));
  }
  const eyebrow = $('heroEyebrow');
  function textosAuto(A) {
    document.querySelectorAll('#op3dDiseno .disenio').forEach(b => b.setAttribute('aria-pressed', b.dataset.diseno === A.diseno));
    const P = A.P;
    if (eyebrow) eyebrow.textContent = `${P.marca} ${P.nombre} · ${P.tipo}`;
    selector.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.auto === A.clave));
  }
  function mostrarAuto(A) {
    if (actual) actual.grupo.visible = false;
    actual = A; A.grupo.visible = true;
    limiteCorte = A.limite; corte = -limiteCorte;
    corteObjetivo = modoHolo ? -limiteCorte : limiteCorte;
    sombra.scale.set(A.dims.x / 4.6 * 1.05, A.dims.z / 1.9, 1);
    lamina.scale.set(A.dims.z / 1.9 * 1.25, A.dims.y / 1.25 * 1.1, 1); lamina.position.y = A.dims.y * 0.55;
  }
  function elegirAuto(k) {
    if (!autos[k] || (actual && actual.clave === k && !clavePendiente)) return;
    clavePendiente = k; textosAuto(autos[k]);
    corteObjetivo = -limiteCorte; velCorte = 6; inicioRevelado = 0;
  }

  // Temporadas: la grilla y el anillo del piso toman el acento de la fecha (ver public/js/temporadas.js)
  const ACENTO_BASE = new THREE.Color(0xe5c893), acentoObjetivo = ACENTO_BASE.clone();
  function aplicarTemporada(det) {
    const c = det && det.colores && /^#[\da-f]{6}$/i.test(det.colores.acento || '') ? det.colores.acento : null;
    acentoObjetivo.copy(c ? new THREE.Color(c) : ACENTO_BASE);
  }
  document.addEventListener('temporada', e => aplicarTemporada(e.detail));
  aplicarTemporada(typeof window.temporadaActiva === 'function' ? window.temporadaActiva() : null);

  /* =====================================================================
     CÁMARA: el auto acompaña toda la página de inicio. Al bajar, la cámara pasa por
     cuatro tomas (tres cuartos, perfil, trasera y frente bajo) y las ruedas giran con el scroll.
     ===================================================================== */
  const TOMAS = [
    { az: 0.95,  r: 9.8,  h: 1.6,  ty: 0.5,  dx: 0.17 },
    { az: 0.02,  r: 10.9, h: 1.05, ty: 0.6,  dx: -0.18 },
    { az: -2.35, r: 8.8,  h: 1.7,  ty: 0.55, dx: 0.2 },
    { az: -4.62, r: 7.4,  h: 0.55, ty: 0.95, dx: 0 },
  ];
  const suave = t => t * t * (3 - 2 * t);
  function toma(p) {
    p = THREE.MathUtils.clamp(p, 0, TOMAS.length - 1);
    const i = Math.min(Math.floor(p), TOMAS.length - 2), t = suave(p - i), a = TOMAS[i], b = TOMAS[i + 1], o = {};
    for (const k in a) o[k] = a[k] + (b[k] - a[k]) * t; return o;
  }

  function alRedimensionar() {
    medir();
    renderer.setSize(tam.w, tam.h, false); composer.setSize(tam.w, tam.h);
    espejo?.getRenderTarget().setSize(tam.w * DPR * 0.5, tam.h * DPR * 0.5);
    camara.aspect = tam.w / tam.h; camara.updateProjectionMatrix();
  }
  new ResizeObserver(alRedimensionar).observe(raiz);

  /* Calidad adaptativa: si el equipo no sostiene ~40 fps, baja resolución y luego quita reflejo y brillo */
  let nivelCalidad = 0, muestrasFps = [], medirDesde = 0;
  function revisarCalidad(dt, ahora) {
    if (nivelCalidad >= 2 || ahora < medirDesde) return;
    muestrasFps.push(dt);
    if (muestrasFps.length < 90) return;
    const prom = muestrasFps.reduce((a, b) => a + b, 0) / muestrasFps.length; muestrasFps = [];
    if (prom < 1 / 40) { nivelCalidad = 2; return; }
    nivelCalidad++;
    if (nivelCalidad === 1) { DPR = 1; renderer.setPixelRatio(1); composer.setPixelRatio(1); alRedimensionar(); }
    else { escena.remove(espejo); espejo.dispose(); espejo = null; bloom.strength = 0.25; }
    medirDesde = ahora + 1000;
  }

  /* =====================================================================
     BUCLE: solo dibuja mientras la portada está a la vista y la pestaña visible
     ===================================================================== */
  const reloj = new THREE.Clock(), tmp = new THREE.Vector3();
  let aLaVista = true, enMarcha = false, listo = false;
  function encender() {
    const debe = listo && aLaVista && !document.hidden;
    if (debe && !enMarcha) { enMarcha = true; reloj.getDelta(); requestAnimationFrame(cuadro); }
    else if (!debe) enMarcha = false;
  }
  new IntersectionObserver(es => { aLaVista = es.some(e => e.isIntersecting); encender(); }).observe(raiz);
  document.addEventListener('visibilitychange', encender);

  function cuadro() {
    if (!enMarcha) return;
    const dt = Math.min(reloj.getDelta(), 0.05), t = reloj.elapsedTime, ahora = performance.now();
    const { w, h } = tam, angosto = w / h < 1;

    // Avance de la página (0 arriba, 3 al final) → toma de cámara
    const recorrido = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const avance = THREE.MathUtils.clamp(scrollY / recorrido, 0, 1) * (TOMAS.length - 1);
    progresoSuave += (avance - progresoSuave) * Math.min(1, dt * 4);
    const k = toma(progresoSuave);
    const esc = Math.max(actual.dims.x / 4.6, actual.dims.y / 1.3 * 0.92);
    escCam += (esc - escCam) * Math.min(1, dt * 2.5);
    const r = k.r * escCam * (angosto ? 2.05 : 1) + Math.sin(t * 0.4) * 0.08;
    camara.position.set(Math.sin(k.az) * r, k.h * (0.6 + 0.4 * escCam) + Math.sin(t * 0.3) * 0.04, Math.cos(k.az) * r);
    camara.lookAt(0, k.ty * (0.55 + 0.45 * escCam), 0);
    // Escritorio: el auto se corre al lado libre de cada toma y sube un poco para dejar espacio al panel.
    // Celular: queda en la franja bajo el título de la portada.
    if (angosto) camara.setViewOffset(w, h, 0, -h * 0.06, w, h); else camara.setViewOffset(w, h, -k.dx * w, h * 0.06, w, h);

    if (!arrastrando) { yawObjetivo += inercia; inercia *= 0.93; }
    if (girar) yawObjetivo += dt * 0.22;                     // el giro nunca se detiene, ni al arrastrar
    yaw += (yawObjetivo - yaw) * Math.min(1, dt * 6);
    auto.rotation.y = yaw;

    velRueda += (scrollY - ultimoScroll) * 0.004; ultimoScroll = scrollY; velRueda *= 0.92;
    if (Math.abs(velRueda) > 1e-4) for (const g of actual.giros) g.g.rotation.z -= velRueda * g.lado;

    // Cambio de modelo y revelado tipo proyección
    if (ahora > inicioRevelado) corte += Math.sign(corteObjetivo - corte) * Math.min(Math.abs(corteObjetivo - corte), dt * (reducido ? 99 : velCorte));
    if (clavePendiente && corte <= -limiteCorte + 1e-3) {
      mostrarAuto(autos[clavePendiente]); clavePendiente = null; velCorte = 3; inicioRevelado = ahora + 120;
    }
    planoSolido.constant = corte; planoHolo.constant = -corte;
    escaneo.visible = Math.abs(corte) < limiteCorte - 0.05; escaneo.position.x = corte;
    const revelado = THREE.MathUtils.clamp((corte + limiteCorte) / (2 * limiteCorte), 0, 1);
    sombra.material.opacity = 0.35 + 0.6 * revelado;
    grilla.material.opacity += ((modoHolo ? 0.22 : 0.05) - grilla.material.opacity) * dt * 3;
    anillo.material.opacity = (modoHolo ? 0.8 : 0.22) * (0.85 + Math.sin(t * 1.6) * 0.15);

    // Colores
    const f = Math.min(1, dt * 4);
    M.pintura.color.lerp(colorPintura, f);
    M.caliper.color.lerp(colorDetalle, f);
    M.llanta.color.lerp(colorLlanta, f);
    grilla.material.color.lerp(acentoObjetivo, f);
    tmp.set(acentoObjetivo.r * 2.3, acentoObjetivo.g * 2.3, acentoObjetivo.b * 2.3);
    anillo.material.color.r += (tmp.x - anillo.material.color.r) * f; anillo.material.color.g += (tmp.y - anillo.material.color.g) * f; anillo.material.color.b += (tmp.z - anillo.material.color.b) * f;
    tmp.set(colorDetalle.r * 2.2, colorDetalle.g * 2.2, colorDetalle.b * 2.2);
    M.acento.color.r += (tmp.x - M.acento.color.r) * f; M.acento.color.g += (tmp.y - M.acento.color.g) * f; M.acento.color.b += (tmp.z - M.acento.color.b) * f;
    const fl = lucesOn ? 1 : 0.04;
    M.farol.color.setRGB(5 * fl + 0.1, 5.4 * fl + 0.1, 6.2 * fl + 0.12);
    M.trasera.color.setRGB(6 * fl + 0.15, 0.25 * fl, 0.35 * fl);

    composer.render(dt);
    revisarCalidad(dt, ahora);
    requestAnimationFrame(cuadro);
  }

  /* =====================================================================
     ARRANQUE: modela los tres autos y compila materiales mientras se ve la foto de portada;
     recién entonces la escena aparece con un fundido.
     ===================================================================== */
  async function iniciar() {
    for (const k of ORDEN) {
      await respirar();
      const A = crearAuto(PERFILES[k]); A.clave = k; autos[k] = A; auto.add(A.grupo);
    }
    await respirar();
    ORDEN.forEach(k => autos[k].grupo.visible = true);
    camara.position.set(6, 2, 7); camara.lookAt(0, 0.5, 0);
    await renderer.compileAsync(escena, camara);
    ORDEN.forEach(k => autos[k].grupo.visible = false);

    const A = autos[INICIAL.auto]; mostrarAuto(A); textosAuto(A); escCam = Math.max(A.dims.x / 4.6, A.dims.y / 1.3 * 0.92);
    alRedimensionar();
    listo = true; encender();
    requestAnimationFrame(() => {
      document.documentElement.classList.add('portada3d-lista');
      $('estudio3d').hidden = false;
      inicioRevelado = performance.now() + 450; medirDesde = performance.now() + 2500;
    });
  }
  return iniciar();
}

// "Cotizar ahora": baja con suavidad hasta el buscador y lo deja centrado a la vista, sin saltos
document.addEventListener('click', e => {
  const enlace = e.target.closest?.('a[href="#cotizar"]'); const destino = document.getElementById('cotizar');
  if (!enlace || !destino || destino.hidden) return;
  e.preventDefault();
  const fluido = !matchMedia('(prefers-reduced-motion: reduce)').matches, caja = destino.getBoundingClientRect();
  scrollTo({ top: Math.max(0, scrollY + caja.top - Math.max(16, (innerHeight - caja.height) / 2)), behavior: fluido ? 'smooth' : 'auto' });
  setTimeout(() => (destino.querySelector('select') || destino.querySelector('input, button'))?.focus({ preventScroll: true }), fluido ? 700 : 0);
});

// Arranca cuando la portada está en pantalla y el navegador queda libre
const raiz = document.getElementById('portada3d');
if (raiz) {
  const empezar = () => {
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      portada(raiz).catch(err => console.warn('Portada 3D no disponible:', err?.message || err));
    });
    io.observe(raiz);
  };
  // No espera la carga completa (fotos del catálogo): parte apenas el navegador queda libre
  (window.requestIdleCallback || (fn => setTimeout(fn, 300)))(empezar, { timeout: 1500 });
}
