// Emblema GE en 3D detrás de la ficha de la portada (solo escritorio).
// Es decorativo: mientras tanto se ve el emblema en SVG. Three.js (~138 KiB
// comprimido) se descarga recién con la primera interacción (mouse, rueda,
// teclado o toque), fuera de la carga inicial, y nunca con «reducir
// movimiento» ni con ahorro de datos. Solo se anima en pantalla y con la
// pestaña visible. Sigue al cursor; un clic lo hace girar.

const lienzo = document.querySelector(".hero-3d canvas");
const apto =
  lienzo &&
  matchMedia("(min-width: 901px)").matches &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  !(navigator.connection && navigator.connection.saveData) &&
  !!document.createElement("canvas").getContext("webgl2");

// Ejecuta «fn» una sola vez, con la primera interacción de la persona y
// después de que la página terminó de cargar.
const alInteractuar = (fn) => {
  const eventos = ["pointermove", "pointerdown", "wheel", "keydown", "touchstart"];
  let hecho = false;
  const una = () => {
    if (hecho) return;
    hecho = true;
    for (const e of eventos) removeEventListener(e, una);
    const correr = () => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 800 }) : setTimeout(fn, 0));
    if (document.readyState === "complete") correr();
    else addEventListener("load", correr, { once: true });
  };
  for (const e of eventos) addEventListener(e, una, { passive: true });
};

if (apto) {
  alInteractuar(async () => {
    const T = await import("./vendor/three.min.js");
    const { crearModelos } = await import("./modelos3d.js");
    const caja = lienzo.parentElement;
    const renderer = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const escena = new T.Scene();
    const camara = new T.PerspectiveCamera(35, 1, 0.1, 50);
    camara.position.set(0, 0, 7.2);
    escena.add(new T.HemisphereLight(0xc084fc, 0x0b0812, 0.9));
    const luz = new T.DirectionalLight(0xffffff, 2.2);
    luz.position.set(3, 4, 5);
    escena.add(luz);
    const roja = new T.PointLight(0xff2e63, 18, 12);
    roja.position.set(-3, -1, 2);
    escena.add(roja);

    const emblema = crearModelos(T).emblema();
    escena.add(emblema);

    // Polvo de partículas alrededor, en los colores del sitio.
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 2.2 + Math.random() * 1.6;
      const a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 3, Math.sin(a) * r], i * 3);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    const polvo = new T.Points(geo, new T.PointsMaterial({ color: 0xc084fc, size: 0.035, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false }));
    escena.add(polvo);

    // El tamaño llega de ResizeObserver (sin forzar el diseño) y el lienzo
    // solo se redimensiona cuando de verdad cambió.
    let ancho = 0;
    let alto = 0;
    new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      const h = Math.round(e.contentRect.height);
      if (!w || !h || (w === ancho && h === alto)) return;
      ancho = w;
      alto = h;
      renderer.setSize(w, h, false);
      camara.aspect = w / h;
      camara.updateProjectionMatrix();
      iniciar();
    }).observe(caja);

    const objetivo = { x: 0, y: 0 };
    addEventListener("pointermove", (e) => {
      objetivo.x = (e.clientX / innerWidth - 0.5) * 0.9;
      objetivo.y = (e.clientY / innerHeight - 0.5) * 0.6;
    }, { passive: true });
    let giro = 0;
    caja.addEventListener("click", () => (giro = Math.PI * 2));

    const reloj = new T.Clock();
    let visible = true;
    let cuadro = 0;
    // 30 cuadros por segundo: el giro es lento y así gasta la mitad.
    let ultimo = 0;
    const dibujar = (ahora) => {
      cuadro = 0;
      if (ahora - ultimo < 1000 / 30 - 2) {
        if (visible && !document.hidden) cuadro = requestAnimationFrame(dibujar);
        return;
      }
      ultimo = ahora;
      const dt = Math.min(reloj.getDelta(), 0.05);
      const t = reloj.elapsedTime;
      const extra = giro * (1 - Math.exp(-dt * 3));
      giro -= extra;
      emblema.rotation.y += (objetivo.x - emblema.rotation.y) * 0.05 + extra + dt * 0.15;
      emblema.rotation.x += (objetivo.y - emblema.rotation.x) * 0.05;
      emblema.position.y = Math.sin(t * 0.9) * 0.08;
      polvo.rotation.y = t * 0.05;
      renderer.render(escena, camara);
      if (visible && !document.hidden) cuadro = requestAnimationFrame(dibujar);
    };
    const iniciar = () => {
      if (!cuadro && ancho && visible && !document.hidden) {
        reloj.getDelta();
        cuadro = requestAnimationFrame(dibujar);
      }
    };
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      iniciar();
    }).observe(caja);
    document.addEventListener("visibilitychange", iniciar);
    caja.classList.add("lista");
    iniciar();
  });
}
