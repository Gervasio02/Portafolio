// Modelos 3D construidos con código (sin archivos externos): el emblema GE,
// un furgón de la flota y un rack de bodega. Cada pieza lleva userData.capa
// (orden de «impresión») y userData.dir (dirección para la vista explotada).
// Lo usan hero3d.js (portada) y 3d/taller.js (taller de modelado).

export function crearModelos(T) {
  const mat = (color, extra = {}) =>
    new T.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25, ...extra });
  const pieza = (geo, material, x, y, z, grupo, dir = [x, y, z]) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    m.userData.base = m.position.clone();
    m.userData.dir = new T.Vector3(...dir).normalize();
    grupo.add(m);
    return m;
  };

  /* ---------- Emblema GE: marco hexagonal, cubo y flecha ---------- */
  function emblema() {
    const g = new T.Group();
    g.name = "Emblema GE";
    const cian = mat(0x14e0d2, { emissive: 0x0a5f5a, emissiveIntensity: 0.35 });
    const azul = mat(0x1c6fea, { emissive: 0x0b2f66, emissiveIntensity: 0.35 });
    // Marco: seis esquinas en «V»; cada viga sale del vértice hacia el vecino.
    const R = 1.55;
    const L = 0.62;
    const viga = new T.BoxGeometry(L, 0.14, 0.16);
    const vertice = (k) => {
      const a = Math.PI / 2 + (k * Math.PI) / 3;
      return [Math.cos(a) * R, Math.sin(a) * R];
    };
    for (let i = 0; i < 6; i++) {
      const [vx, vy] = vertice(i);
      for (const vecino of [i - 1, i + 1]) {
        const [nx, ny] = vertice((vecino + 6) % 6);
        const d = Math.hypot(nx - vx, ny - vy);
        const ux = (nx - vx) / d;
        const uy = (ny - vy) / d;
        const m = pieza(viga, vecino > i ? azul : cian, vx + ux * L * 0.5, vy + uy * L * 0.5, 0, g, [vx, vy, 0.2]);
        m.rotation.z = Math.atan2(uy, ux);
        m.userData.capa = 0;
      }
    }
    // Cubo central en isométrico con aristas blancas.
    const cubo = new T.Group();
    const caja = new T.Mesh(new T.BoxGeometry(1.05, 1.05, 1.05), mat(0x14284a, { roughness: 0.6 }));
    const aristas = new T.LineSegments(new T.EdgesGeometry(caja.geometry), new T.LineBasicMaterial({ color: 0xf1ecfa }));
    cubo.add(caja, aristas);
    cubo.rotation.set(Math.atan(1 / Math.SQRT2), Math.PI / 4, 0);
    cubo.position.set(0, -0.1, 0);
    cubo.userData = { base: cubo.position.clone(), dir: new T.Vector3(0, 0, 1), capa: 1 };
    g.add(cubo);
    // Flecha superior: «sube a producción».
    const flecha = new T.Group();
    pieza(new T.BoxGeometry(0.12, 0.5, 0.12), cian, 0, 1.05, 0, flecha, [0, 1, 0]);
    const punta = new T.Mesh(new T.CylinderGeometry(0, 0.2, 0.26, 4), azul);
    punta.position.set(0, 1.42, 0);
    punta.rotation.y = Math.PI / 4;
    flecha.add(punta);
    flecha.userData = { base: flecha.position.clone(), dir: new T.Vector3(0, 1, 0), capa: 3 };
    g.add(flecha);
    return g;
  }

  /* ---------- Furgón de la flota ---------- */
  function furgon() {
    const g = new T.Group();
    g.name = "Furgón de la flota";
    const pintura = mat(0xf1ecfa, { roughness: 0.35, metalness: 0.4 });
    const vidrio = new T.MeshPhysicalMaterial({ color: 0x1c2b44, roughness: 0.1, metalness: 0.1, transmission: 0, clearcoat: 1 });
    const goma = mat(0x15121c, { roughness: 0.9, metalness: 0 });
    const acento = mat(0xff2e63, { emissive: 0x5a0a20, emissiveIntensity: 0.4 });
    const llanta = mat(0x9aa0aa, { metalness: 0.8, roughness: 0.3 });
    const capa = (m, c) => ((m.userData.capa = c), m);
    capa(pieza(new T.BoxGeometry(2.6, 0.18, 1.2), goma, 0, 0.32, 0, g, [0, -1, 0]), 0);
    capa(pieza(new T.BoxGeometry(1.9, 1.05, 1.2), pintura, -0.35, 0.95, 0, g, [-1, 0.4, 0]), 1);
    capa(pieza(new T.BoxGeometry(0.75, 0.8, 1.18), pintura, 0.95, 0.82, 0, g, [1, 0.2, 0]), 1);
    const parabrisas = capa(pieza(new T.BoxGeometry(0.05, 0.5, 1.0), vidrio, 1.33, 1.02, 0, g, [1, 0.6, 0]), 2);
    parabrisas.rotation.z = -0.35;
    capa(pieza(new T.BoxGeometry(0.5, 0.36, 0.02), vidrio, 0.95, 1.0, 0.6, g, [0, 0.3, 1]), 2);
    capa(pieza(new T.BoxGeometry(1.9, 0.07, 0.02), acento, -0.35, 0.7, 0.61, g, [0, 0, 1]), 2);
    capa(pieza(new T.BoxGeometry(0.06, 0.1, 0.9), acento, 1.33, 0.62, 0, g, [1, 0, 0]), 2);
    for (const [x, z] of [[-0.85, 0.6], [-0.85, -0.6], [0.85, 0.6], [0.85, -0.6]]) {
      const rueda = capa(pieza(new T.CylinderGeometry(0.3, 0.3, 0.22, 24), goma, x, 0.3, z, g, [x * 0.3, -0.5, z]), 0);
      rueda.rotation.x = Math.PI / 2;
      const aro = capa(pieza(new T.CylinderGeometry(0.16, 0.16, 0.24, 16), llanta, x, 0.3, z * 1.01, g, [x * 0.3, -0.5, z * 1.4]), 1);
      aro.rotation.x = Math.PI / 2;
    }
    g.position.y = -0.8;
    return g;
  }

  /* ---------- Rack de bodega con cajas ---------- */
  function rack() {
    const g = new T.Group();
    g.name = "Rack de bodega";
    const acero = mat(0x24466f, { metalness: 0.7, roughness: 0.35 });
    const repisa = mat(0x3b2f55, { metalness: 0.3 });
    const colores = [0xff2e63, 0xa855f7, 0x14e0d2, 0xf1ecfa];
    for (const x of [-1.1, 1.1]) for (const z of [-0.45, 0.45]) {
      pieza(new T.BoxGeometry(0.08, 2.6, 0.08), acero, x, 0.1, z, g, [x, 0, z]).userData.capa = 0;
    }
    let n = 0;
    for (const [i, y] of [-1.0, -0.15, 0.7].entries()) {
      pieza(new T.BoxGeometry(2.3, 0.06, 1.0), repisa, 0, y, 0, g, [0, y, 0]).userData.capa = 1 + i;
      for (let k = 0; k < 3; k++) {
        if ((i + k) % 4 === 3) continue;
        const h = 0.38 + ((k + i) % 2) * 0.16;
        const caja = pieza(new T.BoxGeometry(0.55, h, 0.6), mat(colores.at(n++ % colores.length), { roughness: 0.7, metalness: 0 }), -0.72 + k * 0.72, y + 0.03 + h / 2, 0, g, [-0.72 + k * 0.72, y, 1]);
        caja.userData.capa = 1 + i;
      }
    }
    return g;
  }

  return { emblema, furgon, rack };
}

// Cuenta vértices y triángulos de un grupo, para mostrarlos en el taller.
export function medir(grupo) {
  let vertices = 0;
  let triangulos = 0;
  let piezas = 0;
  grupo.traverse((o) => {
    if (!o.isMesh) return;
    piezas += 1;
    const pos = o.geometry.attributes.position;
    vertices += pos.count;
    triangulos += o.geometry.index ? o.geometry.index.count / 3 : pos.count / 3;
  });
  return { vertices, triangulos: Math.round(triangulos), piezas };
}
