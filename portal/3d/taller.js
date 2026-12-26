// Taller 3D: visor de los modelos de modelos3d.js con giro por arrastre,
// acercamiento, vistas (material, malla, aristas, capas) y explosión por
// piezas. Solo dibuja mientras algo cambia o el giro automático está activo.

const lienzo = document.getElementById("lienzo");
const aviso = document.getElementById("aviso");
const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!document.createElement("canvas").getContext("webgl2")) {
  aviso.textContent = "Tu navegador no tiene WebGL 2 activo, así que no puedo mostrar el visor 3D. Prueba en un navegador actualizado.";
} else {
  iniciar().catch(() => {
    aviso.textContent = "No pude cargar el visor 3D. Revisa tu conexión y recarga la página.";
    aviso.hidden = false;
  });
}

async function iniciar() {
  const T = await import("../vendor/three.min.js");
  const { crearModelos, medir } = await import("../modelos3d.js");
  const visor = document.getElementById("visor");
  const renderer = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;

  const escena = new T.Scene();
  const camara = new T.PerspectiveCamera(38, 1, 0.1, 100);
  escena.add(new T.HemisphereLight(0xc084fc, 0x0b0812, 0.8));
  const clave = new T.DirectionalLight(0xffffff, 2.4);
  clave.position.set(4, 6, 5);
  escena.add(clave);
  const contra = new T.PointLight(0xff2e63, 22, 14);
  contra.position.set(-4, 1, -2);
  escena.add(contra);
  const piso = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 0.04, 64), new T.MeshStandardMaterial({ color: 0x14101f, roughness: 0.9 }));
  piso.position.y = -1.55;
  escena.add(piso);

  const fabrica = crearModelos(T);
  const notas = {
    emblema: "El emblema de mi marca: marco hexagonal, cubo y una flecha que sube a producción.",
    furgon: "Un furgón de la primera versión de Rentacar: chasis, cabina, vidrios con barniz y ruedas con llanta metálica.",
    rack: "Un rack de BodegaNet: cuatro pilares, tres repisas y cajas de distinto alto, como el inventario real.",
  };
  const corte = new T.Plane(new T.Vector3(0, -1, 0), 10);
  let modelo = null;
  let vista = "material";
  let explosion = 0;
  let capas = 0;
  let capasFija = quieto; // true: la altura la manda el control, no la animación
  let extras = [];
  const suelta = (o) => {
    o.geometry.dispose();
    o.material.dispose();
  };

  let distancia = 7.5;
  // Órbita simple: ángulos y distancia, sin librerías extra.
  const orbita = { theta: 0.6, phi: 1.15, radio: 7.5, objetivo: 7.5 };
  const posicionar = () => {
    camara.position.set(
      orbita.radio * Math.sin(orbita.phi) * Math.sin(orbita.theta),
      orbita.radio * Math.cos(orbita.phi),
      orbita.radio * Math.sin(orbita.phi) * Math.cos(orbita.theta),
    );
    camara.lookAt(0, -0.2, 0);
  };

  const controlCapas = document.getElementById("control-capas");
  const rangoCapas = document.getElementById("capas");
  const mostrarCapas = () => {
    const v = Math.round(capas * 100);
    rangoCapas.value = v;
    document.getElementById("capas-valor").textContent = `${v} %`;
  };
  // Alto real del modelo, también con las piezas separadas: así el corte
  // siempre parte en la base y termina en la punta.
  const alto = { min: -1.6, max: 2.2 };
  const medirAlto = () => {
    modelo.updateMatrixWorld(true);
    alto.min = Infinity;
    alto.max = -Infinity;
    const p = new T.Vector3();
    modelo.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).y;
        alto.min = Math.min(alto.min, y);
        alto.max = Math.max(alto.max, y);
      }
    });
  };

  const aplicarVista = () => {
    for (const e of extras) {
      e.removeFromParent();
      suelta(e);
    }
    extras = [];
    modelo.traverse((o) => {
      if (!o.isMesh && !o.isLineSegments) return;
      o.material.clippingPlanes = vista === "capas" ? [corte] : [];
      if (!o.isMesh) return;
      o.material.wireframe = vista === "malla";
      o.material.transparent = vista === "aristas";
      o.material.opacity = vista === "aristas" ? 0.08 : 1;
      o.material.needsUpdate = true;
      if (vista === "aristas") {
        const a = new T.LineSegments(new T.EdgesGeometry(o.geometry, 25), new T.LineBasicMaterial({ color: 0x14e0d2 }));
        o.add(a);
        extras.push(a);
      }
    });
    capas = capasFija ? 1 : 0;
    controlCapas.hidden = vista !== "capas";
    mostrarCapas();
  };

  const aplicarExplosion = () => {
    modelo.traverse((o) => {
      if (o.userData.base && o.userData.dir && o !== modelo) {
        o.position.copy(o.userData.base).addScaledVector(o.userData.dir, explosion * 0.9);
      }
    });
    medirAlto();
  };

  const cargar = (nombre) => {
    if (modelo) {
      for (const e of extras) {
        e.removeFromParent();
        suelta(e);
      }
      extras = [];
      escena.remove(modelo);
      modelo.traverse((o) => o.geometry && suelta(o));
    }
    modelo = fabrica[nombre]();
    distancia = { emblema: 7.5, furgon: 7, rack: 9.5 }[nombre];
    orbita.objetivo = distancia;
    escena.add(modelo);
    const d = medir(modelo);
    document.getElementById("d-piezas").textContent = d.piezas.toLocaleString("es-CL");
    document.getElementById("d-vertices").textContent = d.vertices.toLocaleString("es-CL");
    document.getElementById("d-triangulos").textContent = d.triangulos.toLocaleString("es-CL");
    document.getElementById("nota").textContent = notas[nombre];
    aplicarVista();
    aplicarExplosion();
    pedir();
  };

  // Botones de opción con aria-pressed.
  const grupo = (id, fn) => {
    const caja = document.getElementById(id);
    caja.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      for (const x of caja.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      fn(b);
    });
  };
  grupo("modelos", (b) => cargar(b.dataset.modelo));
  grupo("vistas", (b) => {
    vista = b.dataset.vista;
    aplicarVista();
    pedir();
  });
  const rango = document.getElementById("explosion");
  rango.addEventListener("input", () => {
    explosion = rango.value / 100;
    document.getElementById("explosion-valor").textContent = `${rango.value} %`;
    aplicarExplosion();
    pedir();
  });
  rangoCapas.addEventListener("input", () => {
    capasFija = true;
    capas = rangoCapas.value / 100;
    mostrarCapas();
    pedir();
  });
  const girar = document.getElementById("girar");
  if (quieto) girar.checked = false;
  girar.addEventListener("change", pedir);

  // Los mismos movimientos sin arrastrar: botones del panel y teclado.
  const acercar = (factor) => {
    orbita.objetivo = T.MathUtils.clamp(orbita.objetivo * factor, 4, 12);
  };
  const inclinar = (d) => {
    orbita.phi = T.MathUtils.clamp(orbita.phi + d, 0.35, 1.5);
  };
  const mover = {
    izquierda: () => { orbita.theta -= 0.25; },
    derecha: () => { orbita.theta += 0.25; },
    arriba: () => inclinar(-0.15),
    abajo: () => inclinar(0.15),
    acercar: () => acercar(0.88),
    alejar: () => acercar(1.14),
    inicio: () => Object.assign(orbita, { theta: 0.6, phi: 1.15, objetivo: distancia }),
  };
  document.getElementById("camara").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    mover[b.dataset.mover]();
    pedir();
  });
  const teclas = { ArrowLeft: "izquierda", ArrowRight: "derecha", ArrowUp: "arriba", ArrowDown: "abajo", "+": "acercar", "-": "alejar", 0: "inicio" };
  lienzo.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !teclas[e.key]) return;
    e.preventDefault();
    mover[teclas[e.key]]();
    pedir();
  });
  if (matchMedia("(pointer: coarse)").matches) {
    document.getElementById("ayuda").textContent = "Desliza hacia los lados para girar y pellizca para acercar.";
  }

  // Arrastre con puntero (mouse, lápiz y dedo) y pellizco o rueda para acercar.
  const punteros = new Map();
  let distanciaPellizco = 0;
  lienzo.addEventListener("pointerdown", (e) => {
    lienzo.setPointerCapture(e.pointerId);
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
  });
  lienzo.addEventListener("pointermove", (e) => {
    if (!punteros.has(e.pointerId)) return;
    const [px, py] = punteros.get(e.pointerId);
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (distanciaPellizco && d) acercar(distanciaPellizco / d);
      distanciaPellizco = d;
    } else {
      orbita.theta -= (e.clientX - px) * 0.008;
      inclinar((py - e.clientY) * 0.006);
    }
    pedir();
  });
  const soltar = (e) => {
    punteros.delete(e.pointerId);
    distanciaPellizco = 0;
  };
  lienzo.addEventListener("pointerup", soltar);
  lienzo.addEventListener("pointercancel", soltar);
  lienzo.addEventListener("wheel", (e) => {
    // Sin foco, la rueda sigue bajando la página: el visor no la atrapa.
    if (document.activeElement !== lienzo) return;
    e.preventDefault();
    acercar(1 + Math.sign(e.deltaY) * 0.1);
    pedir();
  }, { passive: false });

  const medirLienzo = () => {
    const { width, height } = visor.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camara.aspect = width / height;
    camara.updateProjectionMatrix();
    pedir();
  };
  new ResizeObserver(medirLienzo).observe(visor);

  const reloj = new T.Clock();
  let cuadro = 0;
  let visible = true;
  function pedir() {
    if (!cuadro && visible) cuadro = requestAnimationFrame(dibujar);
  }
  function dibujar() {
    cuadro = 0;
    const dt = Math.min(reloj.getDelta(), 0.05);
    let sigue = false;
    if (girar.checked) {
      orbita.theta += dt * 0.35;
      sigue = true;
    }
    const dz = orbita.objetivo - orbita.radio;
    if (Math.abs(dz) > 0.01) {
      orbita.radio += dz * 0.15;
      sigue = true;
    }
    if (vista === "capas") {
      if (!capasFija) {
        capas = capas >= 1 ? 0 : Math.min(1, capas + dt * 0.22); // en bucle
        mostrarCapas();
        sigue = true;
      }
      corte.constant = alto.min + capas * (alto.max - alto.min) + 0.001;
    }
    posicionar();
    renderer.render(escena, camara);
    if (sigue && !document.hidden) pedir();
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) {
      reloj.getDelta();
      pedir();
    }
  }).observe(visor);
  document.addEventListener("visibilitychange", () => {
    reloj.getDelta();
    pedir();
  });

  lienzo.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    aviso.textContent = "El navegador detuvo el visor 3D. Espera un momento o recarga la página.";
    aviso.hidden = false;
  });
  lienzo.addEventListener("webglcontextrestored", () => {
    aviso.hidden = true;
    pedir();
  });

  cargar("emblema");
  medirLienzo();
  aviso.hidden = true;
}
