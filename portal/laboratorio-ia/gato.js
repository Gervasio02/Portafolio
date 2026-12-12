"use strict";

const Gato = (() => {
  const LINEAS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const otro = jugador => jugador === "X" ? "O" : "X";
  function ganador(t) {
    for (const [a, b, c] of LINEAS) {
      if (t[a] && t[a] === t[b] && t[b] === t[c]) return t[a];
    }
    return t.every(Boolean) ? "empate" : null;
  }
  function legales(t) {
    if (ganador(t)) return [];
    return t.flatMap((v, i) => v ? [] : [i]);
  }
  function generador(semilla) {
    let estado = semilla >>> 0;
    return n => {
      estado = (Math.imul(1664525, estado) + 1013904223) >>> 0;
      return Math.floor(estado * n / 4294967296);
    };
  }
  function azar(t, semilla) {
    const opciones = legales(t);
    return opciones[generador(semilla)(opciones.length)] ?? null;
  }

  // Minimax con la misma evaluación en ambas corridas. La perspectiva
  // inicial puede ser X u O, incluso en posiciones de ejemplo.
  function minimax(tablero, jugador, poda) {
    let nodos = 0, jugada = null, valor = -Infinity;
    const t = [...tablero];
    function evaluar(turno, profundidad, alfa, beta) {
      nodos++;
      const fin = ganador(t);
      if (fin) return fin === "empate" ? 0 : fin === jugador ? 10 - profundidad : profundidad - 10;
      const maximiza = turno === jugador;
      let mejor = maximiza ? -Infinity : Infinity;
      for (let i = 0; i < 9; i++) {
        if (t[i]) continue;
        t[i] = turno;
        const v = evaluar(otro(turno), profundidad + 1, alfa, beta);
        t[i] = "";
        if (maximiza) {
          mejor = Math.max(mejor, v);
          alfa = Math.max(alfa, v);
        } else {
          mejor = Math.min(mejor, v);
          beta = Math.min(beta, v);
        }
        if (poda && beta <= alfa) break;
      }
      return mejor;
    }
    for (const i of legales(t)) {
      t[i] = jugador;
      const v = evaluar(otro(jugador), 1, -Infinity, Infinity);
      t[i] = "";
      if (v > valor) { valor = v; jugada = i; }
    }
    return { jugada, nodos };
  }

  const media = n => n.visitas ? (n.victorias + n.empates / 2) / n.visitas : 0;
  function nodo(t, turno, i = null, padre = null) {
    return { t, turno, i, padre, libres: legales(t), hijos: [],
      visitas: 0, victorias: 0, empates: 0, derrotas: 0 };
  }
  function expandir(n, indice) {
    const [i] = n.libres.splice(indice, 1);
    const t = [...n.t];
    t[i] = n.turno;
    const hijo = nodo(t, otro(n.turno), i, n);
    n.hijos.push(hijo);
    return hijo;
  }
  function seleccionar(raiz, elegir) {
    let n = raiz;
    while (!n.libres.length && n.hijos.length) {
      const exploracion = 2 * Math.log(n.visitas);
      const uct = hijo => media(hijo) + Math.sqrt(exploracion / hijo.visitas);
      n = n.hijos.reduce((a, b) => uct(b) > uct(a) ? b : a);
    }
    return n.libres.length ? expandir(n, elegir(n.libres.length)) : n;
  }
  function simular(n, elegir) {
    const t = [...n.t], libres = [...n.libres];
    let turno = n.turno, fin = ganador(t);
    while (!fin) {
      const [i] = libres.splice(elegir(libres.length), 1);
      t[i] = turno;
      turno = otro(turno);
      fin = ganador(t);
    }
    return fin;
  }
  function retropropagar(n, fin) {
    while (n) {
      n.visitas++;
      // Cada arista recompensa a quien eligió ESA jugada. Al bajar un
      // nivel UCT maximiza la expectativa del rival, no la de la raíz.
      if (fin === "empate") n.empates++;
      else if (fin === otro(n.turno)) n.victorias++;
      else n.derrotas++;
      n = n.padre;
    }
  }

  // Un paso consume exactamente una simulación. Solo se simulan hojas
  // recién expandidas (con todas sus casillas libres) o estados terminales.
  function experimento(t, turno, semilla, arbol) {
    const raiz = nodo([...t], turno), elegir = generador(semilla);
    const movimientos = [...raiz.libres];
    if (!arbol) while (raiz.libres.length) expandir(raiz, 0);
    function paso() {
      if (!movimientos.length) return;
      const n = arbol ? seleccionar(raiz, elegir) : raiz.hijos[raiz.visitas % movimientos.length];
      retropropagar(n, simular(n, elegir));
    }
    function resultado() {
      const filas = movimientos.map(i => {
        const hijo = raiz.hijos.find(h => h.i === i) || { visitas: 0, victorias: 0, empates: 0, derrotas: 0 };
        const { visitas, victorias, empates, derrotas } = hijo;
        return { i, visitas, victorias, empates, derrotas, estimacion: visitas ? media(hijo) : null };
      });
      const criterio = f => arbol ? f.visitas : f.estimacion;
      let mejor = null;
      for (const f of filas) {
        if (f.visitas && (!mejor || criterio(f) > criterio(mejor))) mejor = f;
      }
      return { filas, jugada: mejor?.i ?? null, total: raiz.visitas };
    }
    return { paso, resultado };
  }
  return { ganador, legales, otro, minimax, azar, experimento, generador };
})();
if (typeof module !== "undefined") module.exports = Gato;
