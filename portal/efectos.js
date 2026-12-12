"use strict";

// Efectos animados de la portada, pensados para no trabar la página:
// 1. Fondo espacial fijo detrás de toda la página: estrellas que titilan, dos
//    planetas tenues, una estrella fugaz de vez en cuando y las partículas
//    conectadas (como una red neuronal) que reaccionan al mouse.
// 2. Una mini serpiente que recorre el pie, en honor al proyecto Snake.
//
// Reglas de rendimiento:
// - Solo se dibuja mientras el efecto está en pantalla y la pestaña visible,
//   con un único ciclo de dibujo por efecto (volver a la pestaña no lo duplica).
// - Las medidas llegan de ResizeObserver: nunca se lee el tamaño del DOM en
//   medio del script (eso forzaba un recálculo de diseño en el teléfono).
// - Lo quieto (planetas, estrellas tenues, la grilla de la serpiente) se pinta
//   una vez por tamaño en su propio lienzo y no se vuelve a dibujar.
// - Las líneas de la red se agrupan por opacidad: un trazo por grupo, con
//   colores precalculados y arreglos reutilizados, a 30 cuadros por segundo.
// - La cantidad de partículas depende del tamaño de la pantalla.
// - La serpiente se dibuja 12 veces por segundo, no 60.
// - Con «reducir movimiento» o «ahorro de datos» se muestra un cuadro fijo.

(() => {
  const quieto =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    (navigator.connection && navigator.connection.saveData === true);
  const densidad = Math.min(window.devicePixelRatio || 1, 1.5);

  // Avisa cuando el elemento entra o sale de la pantalla.
  function cuandoVisible(elemento, cambio) {
    if (!("IntersectionObserver" in window)) {
      cambio(true);
      return;
    }
    new IntersectionObserver((entradas) => {
      for (const e of entradas) cambio(e.isIntersecting);
    }).observe(elemento);
  }

  // Entrega el tamaño (en px CSS) cada vez que cambia, sin forzar el diseño.
  function alCambiarTamano(elemento, cambio) {
    if ("ResizeObserver" in window) {
      new ResizeObserver(([e]) => cambio(Math.round(e.contentRect.width), Math.round(e.contentRect.height))).observe(elemento);
      return;
    }
    let espera;
    const leer = () => cambio(elemento.clientWidth, elemento.clientHeight);
    addEventListener("resize", () => {
      clearTimeout(espera);
      espera = setTimeout(leer, 200);
    });
    requestAnimationFrame(leer);
  }

  // Un ciclo de animación por efecto: corre solo si está en pantalla, con la
  // pestaña visible y ya medido. Llamar «revisar» varias veces no lo duplica.
  function ciclo(paso) {
    let enVista = true;
    let medido = false;
    let cuadro = 0;
    const correr = (t) => {
      cuadro = 0;
      paso(t);
      revisar();
    };
    const revisar = () => {
      const debe = enVista && medido && !document.hidden;
      if (debe && !cuadro) cuadro = requestAnimationFrame(correr);
      else if (!debe && cuadro) {
        cancelAnimationFrame(cuadro);
        cuadro = 0;
      }
    };
    document.addEventListener("visibilitychange", revisar);
    return {
      vista(v) { enVista = v; revisar(); },
      listo() { medido = true; revisar(); },
      activo: () => cuadro !== 0,
    };
  }

  /* ---------- 1. Partículas conectadas ---------- */
  function particulas() {
    const caja = document.querySelector(".fondo-particulas");
    if (!caja) return;
    const lienzo = caja.querySelector("canvas");
    const ctx = lienzo.getContext("2d");
    // Capa quieta (planetas y estrellas tenues): su propio lienzo detrás,
    // pintado una sola vez por tamaño.
    const capa = document.createElement("canvas");
    capa.className = "capa-quieta";
    caja.prepend(capa);
    const capaCtx = capa.getContext("2d");
    let ancho = 0;
    let alto = 0;
    const puntos = [];
    const estrellas = [];
    const puntero = { x: -9999, y: -9999 };
    const DISTANCIA = 130;
    const DISTANCIA2 = DISTANCIA * DISTANCIA;
    const ALCANCE_PUNTERO = 160;
    const CUADRO_MS = 1000 / 30;
    // Colores precalculados por tramo de opacidad (no se crean textos por cuadro).
    const TRAMOS = 6;
    const tramo = (f) => Math.min(TRAMOS - 1, Math.floor(f * TRAMOS));
    const colorLinea = [];
    const colorPuntero = [];
    const colorEstrella = [];
    const lineas = [];
    const haciaPuntero = [];
    for (let k = 0; k < TRAMOS; k++) {
      const f = (k + 0.5) / TRAMOS;
      colorLinea.push(`rgba(168, 85, 247, ${(f * 0.35).toFixed(3)})`);
      colorPuntero.push(`rgba(255, 46, 99, ${(f * 0.6).toFixed(3)})`);
      colorEstrella.push(`rgba(241, 236, 250, ${(0.35 + 0.45 * (k / (TRAMOS - 1))).toFixed(3)})`);
      lineas.push([]);
      haciaPuntero.push([]);
    }
    let fugaz = null;
    // La primera estrella fugaz aparece a los ~3 segundos de abrir la página.
    let proximaFugaz = performance.now() + 3000;

    function planeta(c, x, y, r, color, anillo) {
      const brillo = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      brillo.addColorStop(0, `rgba(${color}, 0.32)`);
      brillo.addColorStop(0.7, `rgba(${color}, 0.12)`);
      brillo.addColorStop(1, `rgba(${color}, 0.02)`);
      c.fillStyle = brillo;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      if (anillo) {
        c.save();
        c.translate(x, y);
        c.rotate(-0.35);
        c.strokeStyle = `rgba(${color}, 0.22)`;
        c.lineWidth = Math.max(1, r * 0.06);
        c.beginPath();
        c.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }

    function pintarCapa() {
      capa.width = lienzo.width;
      capa.height = lienzo.height;
      capaCtx.setTransform(densidad, 0, 0, densidad, 0, 0);
      const base = Math.min(ancho, alto);
      // Planeta morado con anillo arriba a la derecha y uno rojo pequeño abajo.
      planeta(capaCtx, ancho * 0.86, alto * 0.2, base * 0.07, "168, 85, 247", true);
      planeta(capaCtx, ancho * 0.045, alto * 0.56, base * 0.028, "255, 46, 99", false);
      // Estrellas tenues que no titilan.
      const fijas = Math.round((ancho * alto) / 9000);
      for (let i = 0; i < fijas; i++) {
        capaCtx.fillStyle = `rgba(241, 236, 250, ${0.12 + Math.random() * 0.25})`;
        const t = Math.random() < 0.85 ? 1 : 1.5;
        capaCtx.fillRect(Math.random() * ancho, Math.random() * alto, t, t);
      }
    }

    // Partícula y estrella nuevas en un punto al azar de la pantalla.
    const nuevaParticula = () => ({
      x: Math.random() * ancho,
      y: Math.random() * alto,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: Math.random() < 0.2 ? 2.2 : 1.4,
    });
    const nuevaEstrella = () => ({
      x: Math.random() * ancho,
      y: Math.random() * alto,
      fase: Math.random() * Math.PI * 2,
      ritmo: 0.0008 + Math.random() * 0.0016,
    });

    // Ajusta la cantidad sin rehacer la red: solo suma o quita las que faltan
    // o sobran, para que nada «salte» al cambiar el tamaño.
    function ajustar(lista, cantidad, crear) {
      while (lista.length < cantidad) lista.push(crear());
      lista.length = cantidad;
    }

    // Recibe el tamaño de ResizeObserver; en el teléfono la barra del navegador
    // no lo cambia (el alto es 100lvh), así que no se rehace al hacer scroll.
    function medir(nuevoAncho, nuevoAlto) {
      if (!nuevoAncho || !nuevoAlto || (nuevoAncho === ancho && nuevoAlto === alto)) return;
      // Las partículas que ya existen se quedan donde están; si alguna queda
      // fuera de la pantalla vuelve sola nadando hacia adentro.
      ancho = nuevoAncho;
      alto = nuevoAlto;
      lienzo.width = Math.round(ancho * densidad);
      lienzo.height = Math.round(alto * densidad);
      ctx.setTransform(densidad, 0, 0, densidad, 0, 0);
      // Una partícula cada ~22 000 px² de pantalla, con un máximo de 70.
      const cantidad = Math.max(18, Math.min(70, Math.round((ancho * alto) / 22000)));
      ajustar(puntos, cantidad, nuevaParticula);
      // Pocas estrellas que titilan; el resto vive en la capa quieta.
      ajustar(estrellas, Math.max(12, Math.min(40, cantidad)), nuevaEstrella);
      pintarCapa();
      if (!animacion.activo()) dibujar(performance.now());
      animacion.listo();
    }

    function estrellaFugaz(t, paso) {
      if (!fugaz) {
        if (t < proximaFugaz) return;
        // Cruza en diagonal desde la parte alta, cada 7 a 16 segundos.
        const angulo = 0.45 + Math.random() * 0.35;
        const rapidez = 7 + Math.random() * 4;
        fugaz = {
          x: Math.random() * ancho * 0.7,
          y: Math.random() * alto * 0.35,
          vx: Math.cos(angulo) * rapidez,
          vy: Math.sin(angulo) * rapidez,
          vida: 0,
          duracion: 55 + Math.random() * 25,
        };
      }
      const f = fugaz;
      f.x += f.vx * paso;
      f.y += f.vy * paso;
      f.vida += paso;
      const avance = f.vida / f.duracion;
      const opacidad = Math.sin(Math.min(avance, 1) * Math.PI);
      const cola = ctx.createLinearGradient(f.x, f.y, f.x - f.vx * 12, f.y - f.vy * 12);
      cola.addColorStop(0, `rgba(241, 236, 250, ${opacidad})`);
      cola.addColorStop(1, "rgba(192, 132, 252, 0)");
      ctx.strokeStyle = cola;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x - f.vx * 12, f.y - f.vy * 12);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 255, 255, ${opacidad})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (avance >= 1) {
        fugaz = null;
        proximaFugaz = t + 7000 + Math.random() * 9000;
      }
    }

    // Traza en un solo «stroke» todos los segmentos de un tramo de opacidad.
    function trazar(grupos, colores) {
      for (let k = 0; k < TRAMOS; k++) {
        const g = grupos[k];
        if (!g.length) continue;
        ctx.strokeStyle = colores[k];
        ctx.beginPath();
        for (let i = 0; i < g.length; i += 4) {
          ctx.moveTo(g[i], g[i + 1]);
          ctx.lineTo(g[i + 2], g[i + 3]);
        }
        ctx.stroke();
        g.length = 0;
      }
    }

    // El movimiento se mide en tiempo real y no por cuadro: si el navegador
    // se salta cuadros (scroll, otra pestaña) las partículas no dan saltos.
    let anterior = 0;
    function dibujar(t) {
      const paso = anterior ? Math.min(t - anterior, 100) / (1000 / 60) : 1;
      anterior = t;
      ctx.clearRect(0, 0, ancho, alto);
      for (let k = 0; k < TRAMOS; k++) {
        ctx.fillStyle = colorEstrella[k];
        for (const e of estrellas) {
          const luz = quieto ? 0.5 : 0.5 + 0.5 * Math.sin(e.fase + t * e.ritmo);
          if (tramo(luz) === k) ctx.fillRect(e.x - 0.9, e.y - 0.9, 1.8, 1.8);
        }
      }
      if (!quieto) estrellaFugaz(t, paso);
      for (const p of puntos) {
        if (quieto) break;
        p.x += p.vx * paso;
        p.y += p.vy * paso;
        // Rebote suave: al pasar un borde la partícula gira hacia adentro sin
        // moverla de golpe, así nunca queda temblando en la orilla.
        if (p.x < 0) p.vx = Math.abs(p.vx);
        else if (p.x > ancho) p.vx = -Math.abs(p.vx);
        if (p.y < 0) p.vy = Math.abs(p.vy);
        else if (p.y > alto) p.vy = -Math.abs(p.vy);
      }
      for (let i = 0; i < puntos.length; i++) {
        const a = puntos[i];
        for (let j = i + 1; j < puntos.length; j++) {
          const b = puntos[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < DISTANCIA2) lineas[tramo(1 - Math.sqrt(d2) / DISTANCIA)].push(a.x, a.y, b.x, b.y);
        }
        // Líneas hacia el puntero: la red «reacciona» al mouse.
        const px = a.x - puntero.x;
        const py = a.y - puntero.y;
        const dp = px * px + py * py;
        if (dp < ALCANCE_PUNTERO * ALCANCE_PUNTERO) {
          haciaPuntero[tramo(1 - Math.sqrt(dp) / ALCANCE_PUNTERO)].push(a.x, a.y, puntero.x, puntero.y);
        }
      }
      ctx.lineWidth = 1;
      trazar(lineas, colorLinea);
      trazar(haciaPuntero, colorPuntero);
      ctx.fillStyle = "#c084fc";
      for (const p of puntos) if (p.r <= 2) ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.fillStyle = "#ff2e63";
      for (const p of puntos) if (p.r > 2) ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }

    // 30 cuadros por segundo bastan para un fondo lento y gastan la mitad.
    let ultimo = 0;
    const animacion = ciclo((t) => {
      if (t - ultimo < CUADRO_MS - 2) return;
      ultimo = t;
      dibujar(t);
    });
    if (quieto) {
      alCambiarTamano(caja, medir);
      animacion.vista(false);
      return;
    }
    // Al volver a la pestaña el reloj se reinicia: nada salta.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) anterior = 0;
    });
    alCambiarTamano(caja, medir);
    cuandoVisible(caja, (v) => animacion.vista(v));
    // El fondo es fijo y ocupa la pantalla: la posición del mouse en la
    // ventana es la misma que en el lienzo (sin leer medidas del DOM).
    window.addEventListener(
      "pointermove",
      (e) => {
        // En pantallas táctiles el dedo hace scroll: no se dibujan líneas hacia
        // él, porque quedaban pegadas donde se levantó el dedo.
        if (e.pointerType !== "mouse") return;
        puntero.x = e.clientX;
        puntero.y = e.clientY;
      },
      { passive: true },
    );
    // El mouse salió de la ventana: se sueltan las líneas.
    document.addEventListener("mouseout", (e) => {
      if (!e.relatedTarget) puntero.x = puntero.y = -9999;
    });
  }

  /* ---------- 2. Serpiente en el pie ---------- */
  function serpiente() {
    const lienzo = document.querySelector(".pie-serpiente canvas");
    if (!lienzo) return;
    const ctx = lienzo.getContext("2d");
    const CELDA = 12;
    const RITMO_MS = 85;
    let ancho = 0;
    let alto = 0;
    let columnas = 0;
    let filas = 0;
    const cuerpo = [];
    const manzana = [0, 0];
    // La grilla de puntos no cambia: se pinta una vez por tamaño.
    const grilla = document.createElement("canvas");
    const grillaCtx = grilla.getContext("2d");

    function nuevaManzana() {
      manzana[0] = 1 + Math.floor(Math.random() * (columnas - 2));
      manzana[1] = Math.floor(Math.random() * filas);
    }

    function medir(nuevoAncho, nuevoAlto) {
      if (!nuevoAncho || !nuevoAlto || (nuevoAncho === ancho && nuevoAlto === alto)) return;
      ancho = nuevoAncho;
      alto = nuevoAlto;
      lienzo.width = grilla.width = Math.round(ancho * densidad);
      lienzo.height = grilla.height = Math.round(alto * densidad);
      ctx.setTransform(densidad, 0, 0, densidad, 0, 0);
      grillaCtx.setTransform(densidad, 0, 0, densidad, 0, 0);
      columnas = Math.max(10, Math.floor(ancho / CELDA));
      filas = Math.max(3, Math.floor(alto / CELDA));
      grillaCtx.fillStyle = "rgba(168, 85, 247, 0.16)";
      for (let x = 0; x < columnas; x++) {
        for (let y = 0; y < filas; y++) grillaCtx.fillRect(x * CELDA + 5, y * CELDA + 5, 2, 2);
      }
      const y = Math.floor(filas / 2);
      cuerpo.length = 0;
      for (let x = 5; x >= 0; x--) cuerpo.push([x, y]);
      nuevaManzana();
      dibujar();
      animacion.listo();
    }

    function avanzar() {
      const [hx, hy] = cuerpo[0];
      const [mx, my] = manzana;
      // Persigue la manzana: primero en horizontal, luego en vertical. La
      // celda de la cola se reutiliza como nueva cabeza.
      const cola = cuerpo.pop();
      const colaX = cola[0];
      const colaY = cola[1];
      cola[0] = hx !== mx ? hx + Math.sign(mx - hx) : hx;
      cola[1] = hx !== mx ? hy : hy + Math.sign(my - hy);
      cuerpo.unshift(cola);
      if (cola[0] === mx && cola[1] === my) {
        cuerpo.push([colaX, colaY]); // crece: la cola vuelve a su lugar
        nuevaManzana();
        if (cuerpo.length > 18) cuerpo.length = 6; // vuelve a empezar chica
      }
    }

    function dibujar() {
      ctx.clearRect(0, 0, ancho, alto);
      ctx.drawImage(grilla, 0, 0, ancho, alto);
      ctx.fillStyle = "#ff2e63";
      ctx.beginPath();
      ctx.arc(manzana[0] * CELDA + 6, manzana[1] * CELDA + 6, 4, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < cuerpo.length; i++) {
        ctx.fillStyle = i === 0 ? "#c6f7c2" : "#6fd98a";
        ctx.globalAlpha = 1 - (i / cuerpo.length) * 0.5;
        ctx.fillRect(cuerpo[i][0] * CELDA + 1, cuerpo[i][1] * CELDA + 1, CELDA - 2, CELDA - 2);
      }
      ctx.globalAlpha = 1;
    }

    // 12 pasos por segundo, dentro del mismo ciclo de animación: corre solo
    // con el pie en pantalla y la pestaña visible.
    let ultimo = 0;
    const animacion = ciclo((t) => {
      if (t - ultimo < RITMO_MS) return;
      ultimo = t;
      avanzar();
      dibujar();
    });
    alCambiarTamano(lienzo, medir);
    if (quieto) {
      animacion.vista(false);
      return;
    }
    animacion.vista(false); // empieza cuando el pie entra en pantalla
    cuandoVisible(lienzo, (v) => animacion.vista(v));
  }

  particulas();
  serpiente();
})();
