// Guía de la muestra y papeles del arriendo: reglas que se pueden comprobar sin navegador.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { recorridos } = require('../public/js/guia');
const { CUENTAS } = require('../src/demo-datos');
const Papeles = require('../public/js/papeles');

const leer = (...r) => fs.readFileSync(path.join(__dirname, '..', 'public', ...r), 'utf8');

test('cada cuenta de ejemplo tiene su recorrido, de 4 a 7 pasos', () => {
  assert.deepEqual(Object.values(recorridos).map((r) => r.usuario).sort(), CUENTAS.map((c) => c.usuario).sort());
  for (const [id, r] of Object.entries(recorridos)) {
    assert.ok(r.pasos.length >= 4 && r.pasos.length <= 7, id);
    for (const p of r.pasos) {
      assert.ok(p.hacer && p.porque, id + ': dice qué hacer y por qué');
      assert.ok(p.ver?.length || p.correo, id + ': señala un control o el correo');
      assert.ok(p.ir || p.correo, id + ': sabe llevar a la persona si el control no está a la vista');
      assert.ok(p.al || p.visto, id + ': detecta la acción');
    }
  }
});

test('los controles que señala la guía existen en el sitio y en el panel', () => {
  const cliente = leer('mercado.html') + leer('js', 'mercado.js'), panel = leer('js', 'comercial.js') + leer('js', 'core.js') + leer('js', 'papeles.js');
  const codigo = { nuevo: cliente, cliente: cliente + panel, administrador: panel };
  for (const [id, r] of Object.entries(recorridos)) for (const p of r.pasos) for (const selector of p.ver || []) {
    for (const [, nombre] of selector.matchAll(/\[(data-[a-z-]+)/g)) assert.ok(codigo[id].includes(nombre), `${id}: ${nombre}`);
    for (const [, nombre] of selector.matchAll(/#([A-Za-z]+)/g)) assert.ok(new RegExp(`id="${nombre}"`).test(codigo[id]), `${id}: #${nombre}`);
  }
});

test('los papeles siguen el estado del pedido', () => {
  const pedido = { tipo: 'arriendo', estado: 'pagada', entrega: 'entregado', desde: '2026-12-24', hasta: '2026-12-29', comuna: 'Macul', creado: 1, pagado: 1 };
  assert.deepEqual(Papeles.etapas(pedido).map((e) => e.estado), ['listo', 'listo', 'listo', 'ahora']);
  assert.equal(Papeles.sigue(pedido), 'Lo devuelves el martes 29 de diciembre');
  assert.equal(Papeles.sigue(pedido, false), 'Se recibe el martes 29 de diciembre');
  assert.deepEqual(Papeles.etapas({ ...pedido, entrega: 'devuelto' }).map((e) => e.estado), ['listo', 'listo', 'listo', 'listo']);
  assert.deepEqual(Papeles.etapas({ ...pedido, estado: 'vencida', entrega: null }).map((e) => e.estado), ['listo', 'corte', 'falta', 'falta']);
  assert.equal(Papeles.etapas({ ...pedido, tipo: 'venta' }).length, 3, 'una compra no tiene devolución');
  assert.ok(!Papeles.tira({ ...pedido, estado: '"><i>' }).includes('"><i>'), 'escapa lo que recibe');
});

test('el código de la interfaz no trae estilos en línea ni globos flotantes', () => {
  for (const f of ['demo.js', 'guia.js', 'papeles.js']) assert.doesNotMatch(leer('js', f), /style="/, f);
  assert.doesNotMatch(leer('demo.css'), /position:\s*fixed/);
});
