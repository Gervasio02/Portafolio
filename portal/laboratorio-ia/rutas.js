"use strict";

// Rutas de reparto (problema del vendedor viajero): una ruta inicial con el
// vecino más cercano y después mejoras locales: 2-opt (invierte un tramo) y
// reubicación (mueve una parada), mientras la ruta se acorte. Con pocas paradas también calcula el óptimo exacto por
// fuerza bruta, para mostrar qué tan cerca quedó la heurística.

(() => {
  const $ = (id) => document.getElementById(id);
  const lienzo = $("tsp");
  if (!lienzo) return;
  const ctx = lienzo.getContext("2d");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ANCHO = 640;
  const ALTO = 400;
  const MARGEN = 28;
  const MAX_PARADAS = 40;
  const MAX_EXACTO = 9; // 8! = 40.320 rutas: se resuelve al instante

  let paradas = []; // la 0 es la bodega
  let ruta = null; // índices, empieza y termina en la bodega
  let rutaOptima = null;
  let animando = 0;

  const km = (n) => `${n.toLocaleString("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / 20; // 20 px = 1 km
  const largo = (r) => r.reduce((s, p, i) => (i ? s + dist(paradas[r[i - 1]], paradas[p]) : 0), 0);

  // Semilla simple para que «Nuevas paradas» sea reproducible en las pruebas.
  let semilla = 7;
  const azar = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };

  function sortear(n) {
    paradas = [{ x: ANCHO / 2, y: ALTO / 2 }];
    while (paradas.length <= n) {
      const p = { x: MARGEN + azar() * (ANCHO - 2 * MARGEN), y: MARGEN + azar() * (ALTO - 2 * MARGEN) };
      if (paradas.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 26)) paradas.push(p);
    }
    reiniciar();
  }

  function reiniciar() {
    cancelAnimationFrame(animando);
    animando = 0;
    ruta = null;
    rutaOptima = null;
    $("t-vecino").textContent = "–";
    $("t-2opt").textContent = "–";
    $("t-optimo").textContent = paradas.length - 1 <= MAX_EXACTO - 1 ? "–" : "muy largo";
    $("t-estado").textContent = `${paradas.length - 1} paradas. Pulsa «Optimizar ruta» o toca el mapa para sumar paradas.`;
    dibujar();
  }

  function vecinoMasCercano() {
    const pendientes = new Set(paradas.keys());
    pendientes.delete(0);
    const r = [0];
    while (pendientes.size) {
      const actual = paradas[r.at(-1)];
      let mejor = -1;
      for (const i of pendientes) if (mejor < 0 || dist(actual, paradas[i]) < dist(actual, paradas[mejor])) mejor = i;
      r.push(mejor);
      pendientes.delete(mejor);
    }
    r.push(0);
    return r;
  }

  // Una pasada de 2-opt: devuelve la primera inversión que acorta la ruta.
  function mejora2opt(r) {
    for (let i = 1; i < r.length - 2; i++) {
      for (let j = i + 1; j < r.length - 1; j++) {
        const a = paradas[r[i - 1]], b = paradas[r[i]], c = paradas[r[j]], d = paradas[r[j + 1]];
        if (dist(a, c) + dist(b, d) < dist(a, b) + dist(c, d) - 1e-9) {
          return [...r.slice(0, i), ...r.slice(i, j + 1).reverse(), ...r.slice(j + 1)];
        }
      }
    }
    return null;
  }

  // Reubicación (or-opt): saca una parada y la pone donde la ruta quede más corta.
  function reubicar(r) {
    const base = largo(r);
    for (let i = 1; i < r.length - 1; i++) {
      const sin = [...r.slice(0, i), ...r.slice(i + 1)];
      for (let j = 1; j < sin.length; j++) {
        if (j === i) continue;
        const nueva = [...sin.slice(0, j), r[i], ...sin.slice(j)];
        if (largo(nueva) < base - 1e-9) return nueva;
      }
    }
    return null;
  }

  const mejorar = (r) => mejora2opt(r) || reubicar(r);

  // Óptimo exacto: permutaciones (Heap) de las paradas, fijando la bodega.
  function optimo() {
    const resto = [...paradas.keys()].slice(1);
    let mejor = Infinity;
    let mejorRuta = null;
    const c = Array(resto.length).fill(0);
    const medir = () => {
      const r = [0, ...resto, 0];
      const v = largo(r);
      if (v < mejor) { mejor = v; mejorRuta = r; }
    };
    medir();
    let i = 0;
    while (i < resto.length) {
      if (c[i] < i) {
        const k = i % 2 ? c[i] : 0;
        [resto[k], resto[i]] = [resto[i], resto[k]];
        medir();
        c[i] += 1;
        i = 0;
      } else {
        c[i] = 0;
        i += 1;
      }
    }
    return { largo: mejor, ruta: mejorRuta };
  }

  function optimizar() {
    if (paradas.length < 3) return;
    cancelAnimationFrame(animando);
    const inicial = vecinoMasCercano();
    const base = largo(inicial);
    $("t-vecino").textContent = km(base);
    const resuelto = paradas.length - 1 <= MAX_EXACTO - 1 ? optimo() : null;
    const exacto = resuelto ? resuelto.largo : null;
    $("t-optimo").textContent = exacto === null ? "muy largo" : km(exacto);
    ruta = inicial;
    let pasos = 0;
    const cerrar = () => {
      const final = largo(ruta);
      $("t-2opt").textContent = km(final);
      const ahorro = Math.round((1 - final / base) * 100);
      const brecha = exacto === null ? "" : final - exacto < 0.05 ? " Coincide con el óptimo exacto." : ` Queda a ${Math.round((final / exacto - 1) * 100)} % del óptimo exacto (línea punteada).`;
      $("t-estado").textContent = `${pasos} mejoras locales acortaron la ruta ${ahorro} %.${brecha}`;
      rutaOptima = resuelto && final - exacto >= 0.05 ? resuelto.ruta : null;
      dibujar();
      animando = 0;
    };
    if (quieto) {
      for (let r = mejorar(ruta); r; r = mejorar(ruta)) { ruta = r; pasos += 1; }
      cerrar();
      return;
    }
    $("t-estado").textContent = "Mejorando la ruta…";
    let ultimo = 0;
    const paso = (t) => {
      if (t - ultimo > 120) {
        ultimo = t;
        const r = mejorar(ruta);
        if (!r) return cerrar();
        ruta = r;
        pasos += 1;
        $("t-2opt").textContent = km(largo(ruta));
        dibujar();
      }
      animando = requestAnimationFrame(paso);
    };
    dibujar();
    animando = requestAnimationFrame(paso);
  }

  function color(nombre, respaldo) {
    return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || respaldo;
  }

  function dibujar() {
    const escala = window.devicePixelRatio || 1;
    if (lienzo.width !== ANCHO * escala) {
      lienzo.width = ANCHO * escala;
      lienzo.height = ALTO * escala;
    }
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    ctx.clearRect(0, 0, ANCHO, ALTO);
    ctx.fillStyle = color("--panel", "#14101f");
    ctx.fillRect(0, 0, ANCHO, ALTO);
    if (rutaOptima) {
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      rutaOptima.forEach((i, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, paradas[i].x, paradas[i].y));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (ruta) {
      ctx.strokeStyle = color("--accent", "#ff2e63");
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ruta.forEach((i, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, paradas[i].x, paradas[i].y));
      ctx.stroke();
    }
    paradas.forEach((p, i) => {
      ctx.beginPath();
      if (i === 0) {
        ctx.fillStyle = color("--ok", "#4ee6a3");
        ctx.rect(p.x - 8, p.y - 8, 16, 16);
      } else {
        ctx.fillStyle = "#c084fc";
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      }
      ctx.fill();
    });
  }

  lienzo.addEventListener("click", (e) => {
    if (paradas.length > MAX_PARADAS) {
      $("t-estado").textContent = `Máximo ${MAX_PARADAS} paradas.`;
      return;
    }
    const caja = lienzo.getBoundingClientRect();
    paradas.push({ x: ((e.clientX - caja.left) / caja.width) * ANCHO, y: ((e.clientY - caja.top) / caja.height) * ALTO });
    $("t-cantidad").value = String(Math.min(30, paradas.length - 1));
    reiniciar();
  });
  $("t-optimizar").addEventListener("click", optimizar);
  $("t-nuevas").addEventListener("click", () => sortear(Number($("t-cantidad").value)));
  $("t-cantidad").addEventListener("input", (e) => {
    $("t-cantidad-valor").textContent = e.target.value;
    sortear(Number(e.target.value));
  });
  new MutationObserver(dibujar).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });

  sortear(Number($("t-cantidad").value));
})();
