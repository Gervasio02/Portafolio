// Reglas de la flota: kilometraje, mantenciones, vencimientos, montos y exportaciones.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar, visitante } = require('./apoyo');

let app, v;
before(async () => { app = await iniciar({ FLOTA_DEMO: '1' }); v = visitante(app); }, { timeout: 60000 });
beforeEach(() => v.entrar({ perfil: 'admin', reiniciar: true }));
after(() => app?.cerrar());

const pad = (n) => String(n).padStart(2, '0');
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ficha = async (id) => (await v.pedir('GET', '/api/vehiculos/' + id)).datos;
const buscar = async (patente) => (await v.pedir('GET', '/api/vehiculos?q=' + patente)).datos.rows[0];

test('la flota de ejemplo es coherente', async () => {
  for (const { id, combustible, patente } of (await v.pedir('GET', '/api/vehiculos?limit=100')).datos.rows) {
    const { lecturas } = await ficha(id);
    const orden = [...lecturas].sort((a, b) => a.fecha.localeCompare(b.fecha));
    orden.forEach((l, i) => assert.ok(l.km > 0 && l.fecha <= dia(0) && (!i || l.km >= orden[i - 1].km), `${patente}: odómetro ${l.km} el ${l.fecha}`));
    if (combustible !== 'Eléctrico') assert.ok(lecturas.length > 10);
  }
});

test('el kilometraje de un gasto debe calzar con el odómetro', async () => {
  const gasto = (extra) => v.pedir('POST', '/api/gastos', { vehiculo_id: 1, categoria: 'Combustible', monto: 50000, litros: 40, ...extra });
  const alto = await gasto({ fecha: dia(-60), km: 48000 });
  assert.equal(alto.status, 400);
  assert.match(alto.datos.error, /no calza/);
  assert.equal((await gasto({ fecha: dia(0), km: 100 })).status, 400);
  assert.equal((await gasto({ fecha: dia(1) })).status, 400, 'no acepta fechas futuras');
  assert.equal((await gasto({ monto: 0 })).status, 400);
  assert.equal((await gasto({ monto: 10.5 })).status, 400, 'los pesos chilenos no llevan decimales');
  assert.equal((await gasto({ fecha: dia(0), km: 48300 })).status, 200);
  assert.equal((await buscar('DEMO01')).km_actual, 48300);
});

test('un salto de kilometraje exige confirmación', async () => {
  const salto = await v.pedir('POST', '/api/vehiculos/1/km', { km: 480000, fecha: dia(0) });
  assert.equal(salto.status, 422);
  assert.equal(salto.datos.codigo, 'CONFIRMAR_KM');
  assert.equal((await v.pedir('PUT', '/api/vehiculos/1', { km_actual: 480000 })).datos.codigo, 'CONFIRMAR_KM');
  assert.equal((await buscar('DEMO01')).km_actual, 48210);
  assert.equal((await v.pedir('POST', '/api/vehiculos/1/km', { km: 480000, fecha: dia(0), confirmar: true })).status, 200);
});

test('la carga rápida guarda lo válido e informa lo demás', async () => {
  assert.equal((await v.pedir('POST', '/api/km/lote', { items: [null] })).status, 400);
  const r = await v.pedir('POST', '/api/km/lote', { items: [{ vehiculo_id: 1, km: 48400, fecha: dia(0) }, { vehiculo_id: 4, km: 999999, fecha: dia(0) }] });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.equal(r.datos.guardados, 1);
  assert.equal(r.datos.errores.length, 1);
  assert.equal((await buscar('DEMO04')).km_actual, 22140);
});

test('borrar una mantención repone la anterior', async () => {
  const antes = await buscar('DEMO05');
  const r = await v.pedir('POST', '/api/gastos', { vehiculo_id: antes.id, categoria: 'Mantenimiento', monto: 150000, preventivo: true, fecha: dia(0), km: antes.km_actual });
  assert.equal(r.datos.reinicio_mantencion, true);
  assert.equal((await buscar('DEMO05')).fecha_ult_servicio, dia(0));
  const borrado = await v.pedir('DELETE', '/api/gastos/' + r.datos.id);
  assert.equal(borrado.datos.mantencion, 'anterior');
  const despues = await buscar('DEMO05');
  assert.equal(despues.fecha_ult_servicio, antes.fecha_ult_servicio);
  assert.equal(despues.km_ult_servicio, antes.km_ult_servicio);
});

test('los vencimientos rechazan años imposibles', async () => {
  for (const f of ['1926-05-01', '2126-05-01', '2026-02-31']) assert.equal((await v.pedir('PUT', '/api/vehiculos/1', { venc_soap: f })).status, 400, f);
  assert.equal((await v.pedir('PUT', '/api/vehiculos/1', { venc_soap: dia(200) })).status, 200);
  assert.equal((await v.pedir('PUT', '/api/conductores/1', { nombre: 'Camila Rojas', venc_licencia: '0202-05-01' })).status, 400);
});

test('la agenda trae solo los próximos 60 días, en orden', async () => {
  const { agenda } = (await v.pedir('GET', '/api/panel')).datos;
  assert.ok(agenda.length > 3);
  assert.ok(agenda.every((a, i) => a.dias >= 0 && a.dias <= 60 && (!i || a.fecha >= agenda[i - 1].fecha)));
  assert.ok(!agenda.some((a) => a.quien === 'DEMO10'), 'un vehículo inactivo no agenda vencimientos');
});

test('las exportaciones respetan los filtros y abren bien en Excel', async () => {
  const lineas = (r) => r.datos.trim().split(/\r?\n/);
  const todo = lineas(await v.pedir('GET', '/exportar/gastos.csv'));
  const talca = lineas(await v.pedir('GET', '/exportar/gastos.csv?sede=Talca&categoria=Combustible'));
  assert.ok(talca.length > 1 && talca.length < todo.length);
  assert.ok(talca.slice(1).every((l) => l.includes('Talca') && l.includes('Combustible')));
  assert.ok(talca.some((l) => /;"?\d+,\d"?;/.test(l)), 'los litros usan coma decimal');
  assert.equal((await v.pedir('GET', '/api/gastos?desde=ayer')).status, 400);
  await v.pedir('POST', '/api/gastos', { vehiculo_id: 1, categoria: 'Otros', monto: 1000, descripcion: '=HYPERLINK("http://x")' });
  assert.ok(!/(^|;)"?=/m.test((await v.pedir('GET', '/exportar/gastos.csv')).datos), 'no exporta fórmulas');
});

test('páginas y archivos: 404 propio, compresión y ETag', async () => {
  const perdida = await v.pedir('GET', '/no-existe', undefined, { Accept: 'text/html' });
  assert.equal(perdida.status, 404);
  assert.match(perdida.datos, /<html lang="es/);
  assert.equal((await v.pedir('GET', '/api/no-existe')).status, 404);
  const css = await v.pedir('GET', '/portal.css', undefined, { 'Accept-Encoding': 'br' });
  assert.equal(css.cabeceras.get('content-encoding'), 'br');
  assert.equal((await v.pedir('GET', '/portal.css', undefined, { 'Accept-Encoding': 'br', 'If-None-Match': css.cabeceras.get('etag') })).status, 304);
});
