"use strict";

// Laboratorio de IA: gato contra minimax (con y sin poda alfa-beta, para
// contar nodos) y búsqueda de rutas A* comparada con búsqueda en anchura.

(() => {
  const $ = (id) => document.getElementById(id);
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const num = (n) => n.toLocaleString("es-CL");

  /* ---------- 1. Gato ---------- */
  const LINEAS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const tablero = Array(9).fill("");
  const celdas = [];
  let fin = false;
  const ganador = (t) => {
    for (const l of LINEAS) if (t[l[0]] && t[l[0]] === t[l[1]] && t[l[1]] === t[l[2]]) return { v: t[l[0]], l };
    return t.every(Boolean) ? { v: "empate" } : null;
  };
  // Minimax clásico; la máquina es O (maximiza), la persona X (minimiza).
  function minimax(t, turnoO, prof, alfa, beta, poda, contador) {
    contador.n += 1;
    const g = ganador(t);
    if (g) return g.v === "O" ? 10 - prof : g.v === "X" ? prof - 10 : 0;
    let mejor = turnoO ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (t[i]) continue;
      t[i] = turnoO ? "O" : "X";
      const v = minimax(t, !turnoO, prof + 1, alfa, beta, poda, contador);
      t[i] = "";
      if (turnoO) { mejor = Math.max(mejor, v); alfa = Math.max(alfa, v); }
      else { mejor = Math.min(mejor, v); beta = Math.min(beta, v); }
      if (poda && beta <= alfa) break;
    }
    return mejor;
  }
  const jugarMaquina = () => {
    const sin = { n: 0 };
    const con = { n: 0 };
    let mejor = -Infinity;
    let jugada = -1;
    for (let i = 0; i < 9; i++) {
      if (tablero[i]) continue;
      tablero[i] = "O";
      minimax(tablero, false, 1, -Infinity, Infinity, false, sin);
      const v = minimax(tablero, false, 1, -Infinity, Infinity, true, con);
      tablero[i] = "";
      if (v > mejor) { mejor = v; jugada = i; }
    }
    $("g-sin").textContent = num(sin.n);
    $("g-con").textContent = num(con.n);
    $("g-ahorro").textContent = `${Math.round((1 - con.n / sin.n) * 100)} %`;
    marcar(jugada, "O");
  };
  const pintar = () => {
    tablero.forEach((v, i) => {
      celdas[i].textContent = v;
      celdas[i].dataset.v = v;
      celdas[i].disabled = fin || !!v;
      celdas[i].setAttribute("aria-label", `Casilla ${i + 1}${v ? `: ${v}` : ", libre"}`);
    });
  };
  const marcar = (i, v) => {
    tablero[i] = v;
    const g = ganador(tablero);
    if (g) {
      fin = true;
      $("g-estado").textContent = g.v === "empate" ? "Empate: minimax nunca pierde." : g.v === "O" ? "Ganó la máquina." : "¡Ganaste! (no debería pasar)";
      if (g.l) for (const k of g.l) celdas[k].classList.add("gana");
    } else {
      $("g-estado").textContent = v === "X" ? "La máquina está pensando…" : "Te toca: eres la X.";
    }
    pintar();
  };
  for (let i = 0; i < 9; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "gridcell");
    b.addEventListener("click", () => {
      if (fin || tablero[i]) return;
      marcar(i, "X");
      if (!fin) setTimeout(jugarMaquina, quieto ? 0 : 250);
    });
    $("gato").append(b);
    celdas.push(b);
  }
  const reiniciar = () => {
    tablero.fill("");
    fin = false;
    for (const c of celdas) c.classList.remove("gana");
    $("g-estado").textContent = "Te toca: eres la X.";
    pintar();
  };
  $("g-reiniciar").addEventListener("click", reiniciar);
  $("g-maquina").addEventListener("click", () => {
    reiniciar();
    jugarMaquina();
  });
  pintar();

  /* ---------- 2. Rutas: A* y búsqueda en anchura ---------- */
  const COLS = 18;
  const FILAS = 10;
  const INICIO = 0;
  const META = COLS * FILAS - 1;
  const muros = new Set();
  const nodos = [];
  const rejilla = $("rejilla");
  for (let i = 0; i < COLS * FILAS; i++) {
    const c = document.createElement("div");
    c.className = "celda";
    if (i === INICIO) c.classList.add("inicio");
    if (i === META) c.classList.add("meta");
    rejilla.append(c);
    nodos.push(c);
  }
  const limpiarBusqueda = () => nodos.forEach((c) => c.classList.remove("visto", "ruta"));
  const ponerMuro = (i, si) => {
    if (i === INICIO || i === META) return;
    if (si) muros.add(i); else muros.delete(i);
    nodos[i].classList.toggle("muro", si);
  };
  // Dibujar arrastrando: el primer toque decide si pone o quita.
  let dibujando = null;
  const celdaEn = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    return el && el.parentElement === rejilla ? nodos.indexOf(el) : -1;
  };
  rejilla.addEventListener("pointerdown", (e) => {
    const i = celdaEn(e);
    if (i < 0) return;
    limpiarBusqueda();
    dibujando = !muros.has(i);
    ponerMuro(i, dibujando);
  });
  rejilla.addEventListener("pointermove", (e) => {
    if (dibujando === null) return;
    const i = celdaEn(e);
    if (i >= 0) ponerMuro(i, dibujando);
  });
  addEventListener("pointerup", () => (dibujando = null));

  const vecinos = (i) => {
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    const v = [];
    if (x > 0) v.push(i - 1);
    if (x < COLS - 1) v.push(i + 1);
    if (y > 0) v.push(i - COLS);
    if (y < FILAS - 1) v.push(i + COLS);
    return v.filter((n) => !muros.has(n));
  };
  const h = (i) => Math.abs((i % COLS) - (META % COLS)) + Math.abs(Math.floor(i / COLS) - Math.floor(META / COLS));
  const reconstruir = (previo) => {
    const ruta = [];
    for (let c = META; c !== undefined && c !== INICIO; c = previo.get(c)) ruta.push(c);
    return previo.has(META) ? ruta.reverse() : null;
  };
  function anchura() {
    const previo = new Map();
    const orden = [];
    const cola = [INICIO];
    const visto = new Set([INICIO]);
    while (cola.length) {
      const c = cola.shift();
      orden.push(c);
      if (c === META) break;
      for (const n of vecinos(c)) if (!visto.has(n)) { visto.add(n); previo.set(n, c); cola.push(n); }
    }
    return { orden, ruta: reconstruir(previo) };
  }
  function aEstrella() {
    const previo = new Map();
    const g = new Map([[INICIO, 0]]);
    const abiertos = new Set([INICIO]);
    const cerrados = new Set();
    const orden = [];
    while (abiertos.size) {
      let c = -1;
      let mejor = Infinity;
      for (const n of abiertos) {
        const f = g.get(n) + h(n);
        if (f < mejor || (f === mejor && h(n) < h(c))) { mejor = f; c = n; }
      }
      abiertos.delete(c);
      cerrados.add(c);
      orden.push(c);
      if (c === META) break;
      for (const n of vecinos(c)) {
        if (cerrados.has(n)) continue;
        const ng = g.get(c) + 1;
        if (!g.has(n) || ng < g.get(n)) { g.set(n, ng); previo.set(n, c); abiertos.add(n); }
      }
    }
    return { orden, ruta: reconstruir(previo) };
  }

  let animacion = 0;
  $("r-buscar").addEventListener("click", () => {
    cancelAnimationFrame(animacion);
    limpiarBusqueda();
    const a = aEstrella();
    const b = anchura();
    $("r-astar").textContent = num(a.orden.length);
    $("r-bfs").textContent = num(b.orden.length);
    $("r-largo").textContent = a.ruta ? `${a.ruta.length} pasos` : "sin ruta";
    $("r-estado").textContent = a.ruta
      ? `A* revisó ${num(b.orden.length - a.orden.length)} celdas menos para la misma ruta.`
      : "Los muros cierran el paso: no hay ruta posible.";
    const mostrarRuta = () => a.ruta && a.ruta.forEach((i) => i !== META && nodos[i].classList.add("ruta"));
    if (quieto) {
      a.orden.forEach((i) => i !== INICIO && i !== META && nodos[i].classList.add("visto"));
      return mostrarRuta();
    }
    let k = 0;
    const paso = () => {
      for (let j = 0; j < 3 && k < a.orden.length; j++, k++) {
        const i = a.orden.at(k);
        if (i !== INICIO && i !== META) nodos[i].classList.add("visto");
      }
      if (k < a.orden.length) animacion = requestAnimationFrame(paso);
      else mostrarRuta();
    };
    paso();
  });
  $("r-laberinto").addEventListener("click", () => {
    limpiarBusqueda();
    // Genera mapas hasta que exista una ruta (casi siempre al primer intento).
    for (let intento = 0; intento < 30; intento++) {
      for (let i = 0; i < COLS * FILAS; i++) ponerMuro(i, Math.random() < 0.28);
      if (anchura().ruta) break;
    }
  });
  $("r-limpiar").addEventListener("click", () => {
    limpiarBusqueda();
    for (const i of [...muros]) ponerMuro(i, false);
    $("r-estado").textContent = "Dibuja muros o busca directo.";
  });
})();
