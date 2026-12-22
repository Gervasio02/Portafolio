"use strict";

// Pantalla de espera: enciende una app de Azure Container Apps y lleva al
// visitante apenas responde. Se abre como cargando/?app=<id>, donde <id> es
// una clave de apps.js (nunca una URL libre, para no servir de redirección
// abierta). Sin «reducir movimiento», un núcleo de partículas se va formando
// mientras la app arranca y estalla cuando responde.

(() => {
  const registro = window.APPS_PORTAFOLIO;
  const $ = (id) => document.getElementById(id);
  const quieto =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    (navigator.connection && navigator.connection.saveData === true);

  const LIMITE_TOTAL = 90_000; // después de esto se ofrece reintentar
  const LIMITE_PETICION = 25_000;
  const PAUSA_REINTENTO = 2_000;
  const ESTIMADO = 30_000; // arranque en frío típico

  const id = new URLSearchParams(location.search).get("app");
  const app = registro && Object.hasOwn(registro.apps, id) ? registro.apps[id] : null;

  /* ---------- Textos ---------- */
  if (!app) {
    $("tipo").textContent = "Pantalla de espera";
    $("nombre").textContent = "No sé qué app abrir";
    $("mensaje").textContent = "El enlace no indica una app de este portafolio. Vuelve a los proyectos y elige una desde ahí.";
    for (const sobra of document.querySelectorAll(".progreso, .pasos, .mientras")) sobra.hidden = true;
    $("abrir").textContent = "Ver los proyectos";
    return;
  }

  document.title = `Encendiendo ${app.nombre} · Gervasio Torres`;
  $("tipo").textContent = app.tipo;
  $("nombre").textContent = app.nombre;
  $("stack").textContent = app.stack;
  $("abrir").href = app.url;
  $("abrir").rel = "noopener";

  /* ---------- Pasos y progreso ---------- */
  const pasos = Object.fromEntries(
    [...document.querySelectorAll("[data-paso]")].map((li) => [li.dataset.paso, li]),
  );
  const marcar = (numero, estado) => {
    pasos[numero].dataset.estado = estado;
  };
  const relleno = $("relleno");
  const segundos = $("segundos");
  let progreso = 0.02;
  const fijarProgreso = (valor) => {
    progreso = Math.max(progreso, valor);
    relleno.style.transform = `scaleX(${progreso})`;
  };

  let inicio = performance.now();
  let terminado = false;
  let reloj = 0;
  const avanzar = () => {
    if (terminado) return;
    const transcurrido = performance.now() - inicio;
    segundos.textContent = `${Math.floor(transcurrido / 1000)} s`;
    // Curva que se acerca al 92 % sin llegar: el 100 % solo lo pone la app.
    fijarProgreso(0.92 * (1 - Math.exp(-transcurrido / (ESTIMADO / 2.2))));
    if (transcurrido > 6_000 && pasos[2].dataset.estado === "activo") {
      marcar(2, "hecho");
      marcar(3, "activo");
    }
    if (transcurrido > ESTIMADO + 10_000) {
      $("estimado").textContent = "está tardando más de lo normal";
    }
  };
  reloj = setInterval(avanzar, 250);

  /* ---------- Datos que rotan mientras se espera ---------- */
  const dato = $("dato");
  let indiceDato = 0;
  const mostrarDato = () => {
    dato.classList.add("cambiando");
    setTimeout(() => {
      dato.textContent = app.datos[indiceDato % app.datos.length];
      indiceDato += 1;
      dato.classList.remove("cambiando");
    }, quieto ? 0 : 350);
  };
  mostrarDato();
  let rotacion = setInterval(mostrarDato, 5_500);

  /* ---------- Comprobación de la app ---------- */
  const ping = () => {
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), LIMITE_PETICION);
    // Si contesta con un error todavía no está lista: se sigue esperando en
    // vez de abrir una página de error.
    return registro
      .comprobar(app.salud, control.signal)
      .catch(() => false)
      .finally(() => clearTimeout(temporizador));
  };

  const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));

  const recordar = () => {
    try {
      sessionStorage.setItem(`despierta:${app.salud}`, String(Date.now()));
    } catch {
      /* sin almacenamiento */
    }
  };

  const abrir = () => {
    terminado = true;
    clearInterval(reloj);
    clearInterval(rotacion);
    recordar();
    marcar(2, "hecho");
    marcar(3, "hecho");
    marcar(4, "activo");
    fijarProgreso(1);
    document.body.classList.add("lista");
    $("estimado").textContent = "lista";
    $("mensaje").textContent = `${app.nombre} ya responde. Abriéndola…`;
    nucleo.estallar();
    const salto = quieto ? 300 : 900;
    setTimeout(() => document.body.classList.add("saliendo"), salto - 400);
    // replace: el botón «atrás» de la app vuelve al portafolio, no aquí.
    setTimeout(() => location.replace(app.url), salto);
  };

  const fallar = () => {
    terminado = true;
    clearInterval(reloj);
    clearInterval(rotacion);
    marcar(3, "fallo");
    $("estimado").textContent = "sin respuesta";
    $("mensaje").textContent = `${app.nombre} no respondió a tiempo. Puede que Azure esté ocupado: reintenta o ábrela de todas formas.`;
    $("reintentar").hidden = false;
    nucleo.apagar();
  };

  const vigilar = async () => {
    marcar(1, "hecho");
    marcar(2, "activo");
    while (performance.now() - inicio < LIMITE_TOTAL) {
      if (await ping()) return abrir();
      await esperar(PAUSA_REINTENTO);
    }
    fallar();
  };

  $("reintentar").addEventListener("click", () => {
    $("reintentar").hidden = true;
    for (const li of Object.values(pasos)) delete li.dataset.estado;
    inicio = performance.now();
    progreso = 0.02;
    relleno.style.transform = "scaleX(0.02)";
    terminado = false;
    $("estimado").textContent = "un arranque en frío tarda unos 30 s";
    $("mensaje").textContent = "Reintentando…";
    $("segundos").textContent = "0 s";
    // Al fallar se detuvieron el contador y los datos: parten de nuevo.
    reloj = setInterval(avanzar, 250);
    rotacion = setInterval(mostrarDato, 5_500);
    nucleo.encender();
    vigilar();
  });

  /* ---------- Núcleo de partículas ---------- */
  const nucleo = (() => {
    const lienzo = document.querySelector(".nucleo");
    const ctx = lienzo.getContext("2d");
    const densidad = Math.min(window.devicePixelRatio || 1, 1.5);
    let ancho = 0;
    let alto = 0;
    let particulas = [];
    let modo = "cargando"; // cargando | estallido | apagado
    let estallidoDesde = 0;
    let cuadro = 0;

    const medir = () => {
      ancho = innerWidth;
      alto = innerHeight;
      lienzo.width = Math.round(ancho * densidad);
      lienzo.height = Math.round(alto * densidad);
      ctx.setTransform(densidad, 0, 0, densidad, 0, 0);
      const cantidad = Math.round(Math.min(160, Math.max(70, (ancho * alto) / 9000)));
      particulas = Array.from({ length: cantidad }, (_, i) => ({
        angulo: (i / cantidad) * Math.PI * 2 + Math.random() * 0.4,
        radio: 0.55 + Math.random() * 0.45, // fracción de la órbita exterior
        velocidad: 0.15 + Math.random() * 0.35,
        tamano: 0.8 + Math.random() * 1.6,
        tono: Math.random() < 0.55 ? "255, 46, 99" : "192, 132, 252",
      }));
    };

    const dibujar = (tiempo) => {
      cuadro = 0;
      const cx = ancho / 2;
      const cy = Math.min(alto * 0.42, 360);
      const exterior = Math.min(ancho, alto) * 0.46;
      ctx.clearRect(0, 0, ancho, alto);

      // Con más progreso, las partículas se acercan al centro.
      let contraccion = 1 - progreso * 0.65;
      let opacidad = 1;
      if (modo === "estallido") {
        const t = Math.min((tiempo - estallidoDesde) / 900, 1);
        contraccion = 0.35 + t * 2.2;
        opacidad = 1 - t;
      } else if (modo === "apagado") {
        opacidad = 0.35;
      }

      // Núcleo central que late.
      const pulso = 0.5 + 0.5 * Math.sin(tiempo / 420);
      const radioNucleo = 10 + progreso * 26 + pulso * 4;
      const brillo = ctx.createRadialGradient(cx, cy, 0, cx, cy, radioNucleo * 3);
      brillo.addColorStop(0, `rgba(255, 92, 133, ${0.55 * opacidad})`);
      brillo.addColorStop(0.4, `rgba(168, 85, 247, ${0.22 * opacidad})`);
      brillo.addColorStop(1, "rgba(11, 8, 18, 0)");
      ctx.fillStyle = brillo;
      ctx.beginPath();
      ctx.arc(cx, cy, radioNucleo * 3, 0, Math.PI * 2);
      ctx.fill();

      const segundosT = tiempo / 1000;
      for (const p of particulas) {
        const angulo = p.angulo + segundosT * p.velocidad * (modo === "apagado" ? 0.2 : 1);
        const r = exterior * p.radio * contraccion;
        const x = cx + Math.cos(angulo) * r;
        const y = cy + Math.sin(angulo) * r * 0.62;
        ctx.fillStyle = `rgba(${p.tono}, ${0.45 * opacidad})`;
        ctx.beginPath();
        ctx.arc(x, y, p.tamano, 0, Math.PI * 2);
        ctx.fill();
      }

      const sigue = !quieto && !document.hidden && !(modo === "estallido" && opacidad <= 0);
      if (sigue) cuadro = requestAnimationFrame(dibujar);
    };

    const arrancar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(dibujar);
    };

    medir();
    let temporizadorMedida;
    addEventListener("resize", () => {
      clearTimeout(temporizadorMedida);
      temporizadorMedida = setTimeout(() => {
        medir();
        if (quieto) dibujar(0);
      }, 150);
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !quieto) arrancar();
    });
    if (quieto) dibujar(0);
    else arrancar();

    return {
      estallar() {
        modo = "estallido";
        estallidoDesde = performance.now();
        if (!quieto) arrancar();
      },
      apagar() {
        modo = "apagado";
        if (quieto) dibujar(0);
      },
      encender() {
        modo = "cargando";
        if (quieto) dibujar(0);
        else arrancar();
      },
    };
  })();

  vigilar();
})();
