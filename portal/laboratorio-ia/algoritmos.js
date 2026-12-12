"use strict";

// Sin DOM ni temporizadores. Las trazas se pueden recorrer en ambos sentidos.
const Algoritmos = (() => {
  function buscar(datos, objetivo, binaria = false) {
    const indices = [];
    if (binaria && datos.some((valor, i) => i && datos[i - 1] > valor)) {
      return { requiereOrden: true, indices, indice: -1 };
    }
    let inicio = 0, fin = datos.length - 1;
    while (inicio <= fin) {
      const i = binaria ? Math.floor((inicio + fin) / 2) : inicio;
      indices.push(i);
      if (datos[i] === objetivo) return { indices, indice: i };
      if (binaria && datos[i] > objetivo) fin = i - 1;
      else inicio = i + 1;
    }
    return { indices, indice: -1 };
  }

  // Los índices recorren filas de izquierda a derecha. El Set mantiene el
  // orden de llegada en BFS y desempata prioridades iguales en las otras dos.
  function ruta({ ancho, alto, origen, destino, muros }, metodo) {
    const h = i => Math.abs(i % ancho - destino % ancho)
      + Math.abs(Math.floor(i / ancho) - Math.floor(destino / ancho));
    const costo = new Map([[origen, 0]]);
    const prioridad = i => metodo === "A*" ? costo.get(i) + h(i) : h(i);
    const pendientes = new Set([origen]), cerrados = new Set(), padre = new Map();
    const pasos = [{ frontera: [origen] }];
    while (pendientes.size) {
      let actual = pendientes.values().next().value;
      if (metodo !== "BFS") {
        for (const i of pendientes) {
          if (prioridad(i) < prioridad(actual) ||
              (prioridad(i) === prioridad(actual) && h(i) < h(actual))) actual = i;
        }
      }
      pendientes.delete(actual);
      cerrados.add(actual);
      if (actual !== destino) {
        const vecinos = [actual - ancho, actual + ancho];
        if (actual % ancho) vecinos.push(actual - 1);
        if (actual % ancho < ancho - 1) vecinos.push(actual + 1);
        for (const i of vecinos) {
          if (i < 0 || i >= alto * ancho || muros.has(i) || cerrados.has(i)) continue;
          const nuevo = costo.get(actual) + 1;
          if (costo.has(i) && (metodo !== "A*" || nuevo >= costo.get(i))) continue;
          padre.set(i, actual);
          costo.set(i, nuevo);
          pendientes.add(i);
        }
      }
      pasos.push({ actual, frontera: [...pendientes] });
      if (actual === destino) break;
    }
    const camino = [];
    if (cerrados.has(destino)) {
      for (let i = destino; i !== undefined; i = padre.get(i)) camino.push(i);
    }
    return { camino: camino.reverse(), pasos, visitas: cerrados.size, costo: costo.get(destino) ?? null };
  }

  function ordenar(entrada, metodo, trazar = true) {
    const lista = [...entrada], pasos = [];
    let comparaciones = 0, escrituras = 0;
    function registrar(accion, posicion) {
      if (trazar) pasos.push({ lista: [...lista], comparaciones, escrituras, accion, posicion });
    }
    function comparar(a, b) {
      comparaciones++;
      if (trazar) registrar(`Comparo ${a.id} con ${b.id}`);
      return a.prioridad - b.prioridad;
    }
    function escribir(i, orden) {
      escrituras++;
      lista[i] = orden;
      if (trazar) registrar(`Escribo ${orden.id} en la posición ${i + 1}`, i);
    }
    function cambiar(i, j) {
      if (i === j) return;
      const anterior = lista[i];
      escribir(i, lista[j]);
      escribir(j, anterior);
    }
    function mezclar(inicio, fin) {
      if (fin - inicio < 2) return;
      const medio = Math.floor((inicio + fin) / 2);
      mezclar(inicio, medio);
      mezclar(medio, fin);
      const copia = lista.slice(inicio, fin);
      let a = 0, b = medio - inicio;
      for (let i = inicio; i < fin; i++) {
        const izquierda = b === copia.length ||
          (a < medio - inicio && comparar(copia[a], copia[b]) <= 0);
        escribir(i, copia[izquierda ? a++ : b++]);
      }
    }
    function rapido(inicio, fin) {
      if (inicio >= fin) return;
      let limite = inicio;
      for (let i = inicio; i < fin; i++) {
        if (comparar(lista[i], lista[fin]) < 0) cambiar(i, limite++);
      }
      cambiar(limite, fin);
      rapido(inicio, limite - 1);
      rapido(limite + 1, fin);
    }
    registrar("Entrada");
    if (metodo === "Merge sort") mezclar(0, lista.length);
    else if (metodo === "Quicksort") rapido(0, lista.length - 1);
    else {
      for (let fin = lista.length - 1; fin > 0; fin--) {
        let cambios = false;
        for (let i = 0; i < fin; i++) {
          if (comparar(lista[i], lista[i + 1]) > 0) {
            cambiar(i, i + 1);
            cambios = true;
          }
        }
        if (!cambios) break;
      }
    }
    // La medición omite tanto la traza como el análisis posterior de empates.
    if (!trazar) return { lista, comparaciones, escrituras };
    const alteraEmpates = lista.some((orden, i) => i && orden.prioridad === lista[i - 1].prioridad
      && entrada.indexOf(orden) < entrada.indexOf(lista[i - 1]));
    return { lista, comparaciones, escrituras, pasos, alteraEmpates };
  }

  function agenda(reservas) {
    const lista = [...reservas].sort((a, b) => a.fin - b.fin || b.inicio - a.inicio);
    const voraz = [], ponderada = [], tabla = [];
    let fin = -Infinity;
    const valor = i => tabla[i]?.mejor ?? 0;
    lista.forEach((r, i) => {
      if (r.inicio >= fin) {
        voraz.push(r);
        fin = r.fin;
      }
      let previo = i - 1;
      while (previo >= 0 && lista[previo].fin > r.inicio) previo--;
      const incluir = valor(previo) + r.precio, excluir = valor(i - 1);
      tabla.push({ previo, incluir, excluir, mejor: Math.max(incluir, excluir) });
    });
    for (let i = lista.length - 1; i >= 0;) {
      if (tabla[i].incluir > tabla[i].excluir) {
        ponderada.unshift(lista[i]);
        i = tabla[i].previo;
      } else i--;
    }
    return { lista, voraz, ponderada, tabla };
  }

  function mochila(items, presupuesto) {
    if (!Number.isInteger(presupuesto) || presupuesto < 0 || presupuesto > 100) {
      throw new RangeError("Usa un presupuesto entero de 0 a 100.");
    }
    const tabla = [Array(presupuesto + 1).fill(0)];
    for (const { costo, beneficio } of items) {
      const anterior = tabla.at(-1);
      tabla.push(anterior.map((sin, p) => p < costo ? sin : Math.max(sin, beneficio + anterior[p - costo])));
    }
    const elegidos = [];
    let p = presupuesto;
    for (let i = items.length; i > 0; i--) {
      if (tabla[i][p] > tabla[i - 1][p]) {
        elegidos.unshift(items[i - 1]);
        p -= items[i - 1].costo;
      }
    }
    return { elegidos, tabla, maximo: tabla.at(-1)[presupuesto] };
  }

  return { buscar, ruta, ordenar, agenda, mochila };
})();
if (typeof module !== "undefined") module.exports = Algoritmos;
