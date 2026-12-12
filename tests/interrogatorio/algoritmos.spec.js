const { test } = require('@playwright/test');
const assert = require('node:assert/strict');
const { buscar, ruta, ordenar, agenda, mochila } = require('../../portal/laboratorio-ia/algoritmos');
const Gato = require('../../portal/laboratorio-ia/gato');

test('lineal y binaria distinguen duplicados, ausencia, vacío y falta de orden', () => {
  const lista = [1, 3, 3, 3, 7];
  assert.deepEqual(buscar(lista, 3), { indice: 1, indices: [0, 1] });
  assert.deepEqual(buscar(lista, 3, true), { indice: 2, indices: [2] });
  for (const binaria of [false, true]) {
    assert.deepEqual(buscar([], 3, binaria), { indice: -1, indices: [] });
    assert.equal(buscar(lista, 6, binaria).indice, -1);
    assert.equal(buscar(lista, 7, binaria).indice, 4);
  }
  const revuelta = [2, 1, 3];
  assert.equal(buscar(revuelta, 1).indice, 1);
  assert.equal(buscar(revuelta, 1, true).requiereOrden, true);
  assert.deepEqual(revuelta, [2, 1, 3]);
});

test('A* coincide con BFS en 200 mapas y las tres rutas respetan muros y adyacencia', () => {
  const elegir = Gato.generador(1234);
  for (let k = 0; k < 200; k++) {
    const mapa = { ancho: 8, alto: 6, origen: elegir(48), destino: elegir(48), muros: new Set() };
    for (let i = 0; i < 48; i++) {
      if (i !== mapa.origen && i !== mapa.destino && elegir(3) === 0) mapa.muros.add(i);
    }
    const [b, a, v] = ['BFS', 'A*', 'Voraz'].map(m => ruta(mapa, m));
    assert.equal(a.costo, b.costo);
    assert.equal(v.costo === null, b.costo === null);
    for (const { pasos, camino, costo, visitas } of [b, a, v]) {
      assert.equal(new Set(pasos.slice(1).map(p => p.actual)).size, visitas);
      if (costo === null) {
        assert.deepEqual(camino, []);
        assert.deepEqual(pasos.at(-1).frontera, []);
        continue;
      }
      assert.equal(camino.length, costo + 1);
      assert.equal(camino[0], mapa.origen);
      assert.equal(camino.at(-1), mapa.destino);
      camino.forEach((i, j) => {
        assert.ok(!mapa.muros.has(i));
        if (!j) return;
        const previo = camino[j - 1];
        assert.equal(Math.abs(i % 8 - previo % 8) + Math.abs(Math.floor(i / 8) - Math.floor(previo / 8)), 1);
      });
    }
  }
});

test('origen común y esquina encerrada', () => {
  const mapa = { ancho: 3, alto: 3, origen: 0, destino: 8, muros: new Set([1, 3]) };
  for (const m of ['BFS', 'A*', 'Voraz']) {
    assert.equal(ruta(mapa, m).costo, null);
    assert.equal(ruta({ ...mapa, destino: 0 }, m).costo, 0);
  }
});

const ordenes = valores => valores.map((prioridad, id) => ({ prioridad, id }));
for (const metodo of ['Merge sort', 'Quicksort', 'Burbuja']) {
  test(metodo + ' coincide con la referencia y registra todas las operaciones', () => {
    const elegir = Gato.generador(45);
    for (const valores of [[], [1], [1, 2, 3], [3, 2, 1], [1, 1, 1],
      ...Array.from({ length: 70 }, () => Array.from({ length: elegir(15) }, () => elegir(5)))]) {
      const entrada = ordenes(valores);
      const esperado = [...entrada].sort((a, b) => a.prioridad - b.prioridad);
      const r = ordenar(entrada, metodo);
      assert.deepEqual(entrada, ordenes(valores));
      assert.deepEqual(r.lista.map(o => o.prioridad), esperado.map(o => o.prioridad));
      assert.deepEqual(new Set(r.lista), new Set(entrada));
      assert.equal(r.alteraEmpates, r.lista.some((o, i) => o !== esperado[i]));
      if (metodo !== 'Quicksort') assert.deepEqual(r.lista, esperado);
      assert.equal(r.pasos.length, r.comparaciones + r.escrituras + 1);
      assert.deepEqual(r.lista, ordenar(entrada, metodo, false).lista);
    }
    assert.equal(ordenar(ordenes([2, 2]), metodo).alteraEmpates, metodo === 'Quicksort');
    assert.equal(ordenar(ordenes([2, 1]), metodo).escrituras, 2);
  });
}

const suma = (lista, clave) => lista.reduce((s, r) => s + r[clave], 0);
function maximo(datos, puntuar) {
  let mejor = 0;
  for (let bits = 0; bits < 2 ** datos.length; bits++) {
    mejor = Math.max(mejor, puntuar(datos.filter((_, i) => bits & (1 << i))));
  }
  return mejor;
}
const compatibles = lista => lista.every((r, i) => lista.slice(i + 1).every(s => r.fin <= s.inicio || s.fin <= r.inicio));

test('una cancha admite intervalos contiguos y los objetivos dan 24.000 y 35.000 CLP', () => {
  const datos = [{ inicio: 9, fin: 11, precio: 35000 }, { inicio: 9, fin: 10, precio: 12000 }, { inicio: 10, fin: 11, precio: 12000 }];
  const r = agenda(datos);
  assert.deepEqual(r.voraz, datos.slice(1));
  assert.deepEqual(r.ponderada, datos.slice(0, 1));
  assert.equal(suma(r.voraz, 'precio'), 24000);
  assert.equal(r.tabla.at(-1).mejor, 35000);
});

test('mochila con presupuesto cero, insuficiente y combinación ganadora', () => {
  const items = [{ costo: 8, beneficio: 12 }, { costo: 6, beneficio: 10 }, { costo: 4, beneficio: 7 }];
  for (const p of [0, 3]) assert.equal(mochila(items, p).maximo, 0);
  assert.equal(mochila(items, 10).maximo, 17);
  assert.equal(mochila(items, 100).maximo, 29);
  assert.throws(() => mochila(items, 101), RangeError);
});

test('ambas agendas y mochila coinciden con fuerza bruta en 100 conjuntos pequeños', () => {
  const elegir = Gato.generador(71);
  for (let caso = 0; caso < 100; caso++) {
    const datos = Array.from({ length: elegir(9) }, () => {
      const inicio = elegir(10);
      return { inicio, fin: inicio + 1 + elegir(5), precio: elegir(30), costo: elegir(8) + 1, beneficio: elegir(20) };
    });
    const { voraz, ponderada } = agenda(datos);
    assert.ok(compatibles(voraz) && compatibles(ponderada));
    assert.equal(voraz.length, maximo(datos, l => compatibles(l) ? l.length : 0));
    assert.equal(suma(ponderada, 'precio'), maximo(datos, l => compatibles(l) ? suma(l, 'precio') : 0));
    const p = elegir(20);
    const r = mochila(datos, p);
    assert.equal(r.maximo, maximo(datos, l => suma(l, 'costo') <= p ? suma(l, 'beneficio') : 0));
    assert.equal(suma(r.elegidos, 'beneficio'), r.maximo);
    assert.ok(suma(r.elegidos, 'costo') <= p);
    assert.equal(new Set(r.elegidos).size, r.elegidos.length);
  }
});

const tablero = s => [...s].map(c => c === '.' ? '' : c);
function probar(t, jugador, arbol, presupuesto, semilla = 42) {
  const e = Gato.experimento(t, jugador, semilla, arbol);
  for (let k = 0; k < presupuesto; k++) e.paso();
  return e.resultado();
}
test('semillas repetibles, presupuesto idéntico, UCT redistribuye y las jugadas son legales', () => {
  const t = tablero('XX.OO....');
  for (const arbol of [false, true]) {
    const r = probar(t, 'X', arbol, 3000);
    assert.deepEqual(r, probar(t, 'X', arbol, 3000));
    assert.equal(r.jugada, 2);
    assert.equal(suma(r.filas, 'visitas'), 3000);
    assert.equal(r.filas.every(f => f.visitas === 600), !arbol);
    for (const f of r.filas) {
      assert.equal(f.visitas, f.victorias + f.empates + f.derrotas);
      if (f.i === 2) assert.equal(f.estimacion, 1);
    }
    for (let semilla = 0; semilla < 30; semilla++) {
      const legales = Gato.legales(t);
      assert.ok(legales.includes(probar(t, 'X', arbol, 1, semilla).jugada));
      assert.ok(legales.includes(Gato.azar(t, semilla)));
      assert.equal(Gato.azar(t, semilla), Gato.azar(t, semilla));
    }
  }
  assert.deepEqual(t, tablero('XX.OO....'));
});

test('UCT y minimax respetan el turno de O al bloquear o ganar', () => {
  for (const [texto, jugada] of [['XX..O....', 2], ['XX.OO.X..', 5]]) {
    const t = tablero(texto);
    assert.equal(probar(t, 'O', true, 3000).jugada, jugada);
    for (const poda of [false, true]) assert.equal(Gato.minimax(t, 'O', poda).jugada, jugada);
  }
});

test('empate forzado y ninguna estrategia juega en un tablero terminado', () => {
  for (const arbol of [true, false]) {
    const empate = probar(tablero('XOXXOOOX.'), 'X', arbol, 40);
    assert.equal(empate.filas[0].empates, 40);
    assert.equal(empate.filas[0].estimacion, 0.5);
    for (const texto of ['XOXXOOOXX', 'XXXOO....', 'OOOXX.X..']) {
      const t = tablero(texto);
      assert.deepEqual(Gato.legales(t), []);
      assert.equal(Gato.azar(t, 42), null);
      assert.equal(Gato.minimax(t, 'X', true).jugada, null);
      assert.deepEqual(probar(t, 'X', arbol, 30), { filas: [], total: 0, jugada: null });
    }
  }
});
