// Modo demostración (FLOTA_DEMO=1): flota ficticia, tres perfiles y una copia privada por visitante.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { iniciar, visitante } = require('./apoyo');

let app;
before(async () => { app = await iniciar({ FLOTA_DEMO: '1' }); }, { timeout: 60000 });
after(() => app?.cerrar());

const vehiculos = async (v) => (await v.pedir('GET', '/api/vehiculos?limit=100')).datos;

test('la flota es ficticia y se entra sin cuenta', async () => {
  assert.equal((await visitante(app).pedir('GET', '/api/publico')).datos.demo, true);
  assert.equal((await visitante(app).pedir('GET', '/salud')).cabeceras.get('cross-origin-resource-policy'), 'cross-origin');
  const ana = visitante(app);
  assert.equal((await ana.entrar()).status, 200);
  const yo = (await ana.pedir('GET', '/api/me')).datos;
  assert.equal(yo.rol, 'editor', 'sin elegir perfil se entra como Operador');
  assert.equal(yo.demo, true);
  const lista = await vehiculos(ana);
  assert.equal(lista.total, 10);
  assert.ok(lista.rows.every((v) => v.patente.startsWith('DEMO')), 'todas las patentes son ficticias');
});

test('solo la ruta de salud se puede leer desde otro origen, también si falla', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-salud-'));
  const falla = path.join(dir, 'falla'), simulacro = path.join(dir, 'simulacro.cjs');
  fs.writeFileSync(simulacro, `const { DatabaseSync } = require('node:sqlite'), prepare = DatabaseSync.prototype.prepare;
    DatabaseSync.prototype.prepare = function (sql) {
      if (sql === 'SELECT 1' && require('node:fs').existsSync(process.env.FALLA_SALUD)) throw new Error('detalle interno');
      return prepare.call(this, sql);
    };`);
  const otra = await iniciar({ FLOTA_DEMO: '1', FALLA_SALUD: falla }, ['--require', simulacro]);
  try {
    const v = visitante(otra), externo = { Origin: 'https://gervasio.sbs' };
    const salud = await v.pedir('GET', '/salud', undefined, externo);
    assert.equal(salud.status, 200);
    assert.deepEqual(salud.datos, { ok: true });
    assert.equal(salud.cabeceras.get('access-control-allow-origin'), '*');
    assert.equal(salud.cabeceras.get('access-control-allow-credentials'), null);
    await v.entrar({ perfil: 'admin' });
    for (const ruta of ['/', '/acceso', '/app', '/api/publico', '/api/me', '/api/panel', '/exportar/gastos.csv', '/no-existe', '/salud/otra'])
      assert.equal((await v.pedir('GET', ruta, undefined, externo)).cabeceras.get('access-control-allow-origin'), null, ruta);
    fs.writeFileSync(falla, '');
    const caida = await v.pedir('GET', '/salud', undefined, externo);
    assert.equal(caida.status, 500);
    assert.equal(caida.cabeceras.get('access-control-allow-origin'), '*');
    assert.doesNotMatch(JSON.stringify(caida.datos), /detalle interno/);
  } finally { await otra.cerrar(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('el servidor aplica los permisos de cada perfil', async () => {
  // [método, ruta, cuerpo, Administrador, Operador, Consulta]
  const casos = [
    ['GET', '/api/panel', undefined, 200, 200, 200],
    ['GET', '/exportar/gastos.csv', undefined, 200, 200, 200],
    ['GET', '/exportar/plantilla.csv', undefined, 200, 200, 403],
    ['POST', '/api/gastos', { vehiculo_id: 1, categoria: 'Otros', monto: 1000 }, 200, 200, 403],
    ['POST', '/api/km/lote', { items: [] }, null, null, 403],
    ['POST', '/api/importar/vehiculos', 'patente\nDEMO90', 200, 200, 403],
    ['DELETE', '/api/gastos/1', undefined, 200, 403, 403],
    ['DELETE', '/api/vehiculos/2', undefined, 200, 403, 403],
    ['DELETE', '/api/conductores/9', undefined, 200, 403, 403],
    ['DELETE', '/api/incidentes/1', undefined, 200, 403, 403],
    ['GET', '/api/usuarios', undefined, 200, 403, 403],
    ['GET', '/api/actividad', undefined, 200, 403, 403],
    ['PUT', '/api/usuarios/1', { rol: 'admin' }, null, 403, 403],
  ];
  for (const [i, perfil] of ['admin', 'editor', 'lector'].entries()) {
    const v = visitante(app);
    await v.entrar({ perfil });
    assert.equal((await v.pedir('GET', '/api/me')).datos.rol, perfil);
    for (const [metodo, ruta, cuerpo, ...esperados] of casos) {
      const r = await v.pedir(metodo, ruta, cuerpo);
      if (esperados[i] === null) assert.notEqual(r.status, 403, `${perfil} ${metodo} ${ruta}`);
      else assert.equal(r.status, esperados[i], `${perfil} ${metodo} ${ruta}: ${JSON.stringify(r.datos).slice(0, 200)}`);
    }
  }
});

test('lo que hace un visitante no lo ve otro ni llega al archivo', async () => {
  const ana = visitante(app), beto = visitante(app);
  await ana.entrar({ perfil: 'admin' });
  await beto.entrar({ perfil: 'admin' });
  for (const v of (await vehiculos(ana)).rows) assert.equal((await ana.pedir('DELETE', '/api/vehiculos/' + v.id)).status, 200);
  assert.equal((await vehiculos(ana)).total, 0);
  assert.equal((await vehiculos(beto)).total, 10);
  assert.ok(!(await beto.pedir('GET', '/api/actividad')).datos.some((a) => a.accion === 'Eliminó vehículo'));
  const archivo = new DatabaseSync(path.join(app.dir, 'flota.db'), { readOnly: true });
  try {
    assert.equal(archivo.prepare('SELECT COUNT(*) n FROM sesiones').get().n, 0);
    assert.equal(archivo.prepare('SELECT COUNT(*) n FROM usuarios').get().n, 0);
  } finally { archivo.close(); }
});

test('cambiar de perfil conserva los datos y reiniciar los repone', async () => {
  const ana = visitante(app);
  await ana.entrar({ perfil: 'admin' });
  await ana.pedir('DELETE', '/api/vehiculos/1');
  await ana.entrar({ perfil: 'lector' });
  assert.equal((await ana.pedir('GET', '/api/me')).datos.rol, 'lector');
  assert.equal((await vehiculos(ana)).total, 9);
  assert.equal((await ana.pedir('DELETE', '/api/vehiculos/2')).status, 403);
  await ana.entrar({ perfil: 'lector', reiniciar: true });
  assert.equal((await vehiculos(ana)).total, 10);
});

test('límites propios de la demostración', async () => {
  const ana = visitante(app);
  for (const perfil of ['superadmin', '__proto__', 7]) assert.equal((await ana.entrar({ perfil })).status, 400);
  await ana.entrar({ perfil: 'admin' });
  const clave = await ana.pedir('POST', '/api/me/password', { actual: 'x', nueva: 'Una frase larga de prueba', repetir: 'Una frase larga de prueba' });
  assert.equal(clave.status, 403);
  assert.equal(clave.datos.codigo, 'SOLO_DEMO');
  assert.equal((await ana.pedir('POST', '/api/importar/vehiculos', 'patente\n' + 'X'.repeat(310_000))).status, 413);
  assert.equal((await ana.pedir('POST', '/api/logout')).status, 200);
  assert.equal((await ana.pedir('GET', '/api/me')).status, 401);
});

test('una conexión con todas sus copias en uso no le cierra la suya a nadie', async () => {
  const red = '200.9.9.9', visitantes = [];
  for (let i = 0; i < 7; i++) { const v = visitante(app, red); visitantes.push([v, await v.entrar()]); }
  assert.ok(visitantes.slice(0, 6).every(([, r]) => r.status === 200));
  const [, septima] = visitantes[6];
  assert.equal(septima.status, 503);
  assert.equal(septima.datos.codigo, 'DEMO_LLENA');
  assert.match(septima.datos.error, /misma red/);
  assert.equal((await visitantes[0][0].pedir('GET', '/api/me')).status, 200, 'la primera copia sigue abierta');
  assert.equal((await visitante(app).entrar()).status, 200, 'otra conexión sí puede entrar');
});

test('los intentos de clave se limitan por conexión y no frenan a los demás', async () => {
  const intento = (v, ip) => v.pedir('POST', '/api/login', { usuario: 'nadie' + ip, password: 'clave equivocada' });
  const atacante = visitante(app, '200.8.8.8');
  const estados = [];
  // Cambiar lo que va antes de la dirección real no evita el límite.
  for (let i = 0; i < 16; i++) estados.push((await atacante.pedir('POST', '/api/login', { usuario: 'nadie' + i, password: 'x' }, { 'X-Forwarded-For': `190.0.0.${i}, 200.8.8.8` })).status);
  assert.deepEqual(estados, [...Array(15).fill(401), 429]);
  assert.equal((await intento(visitante(app), 1)).status, 401);
});

test('el límite para enrolar usuarios no se comparte entre copias', async () => {
  const ana = visitante(app), beto = visitante(app);
  await ana.entrar({ perfil: 'admin' });
  await beto.entrar({ perfil: 'admin' });
  let ultimo;
  for (let i = 0; i < 26; i++) ultimo = await ana.pedir('POST', '/api/usuarios', {});
  assert.equal(ultimo.status, 429);
  assert.equal((await beto.pedir('POST', '/api/usuarios', {})).status, 400);
});

test('una cuenta creada en la demo define su clave y entra', async () => {
  const ana = visitante(app);
  await ana.entrar({ perfil: 'admin' });
  const { datos } = await ana.pedir('POST', '/api/usuarios', { usuario: 'nueva.cuenta', nombre: 'Cuenta de prueba', rol: 'lector' });
  const clave = 'Una frase larga de prueba', token = datos.enlace.split('#alta=')[1];
  const definir = () => ana.pedir('POST', '/api/cuenta/confirmar', { tipo: 'alta_manual', token, nueva: clave, repetir: clave });
  const dobles = await Promise.all([definir(), definir()]);
  assert.deepEqual(dobles.map((r) => r.status).sort(), [200, 400], 'el enlace sirve una sola vez aunque llegue dos veces a la par');
  assert.equal((await ana.pedir('POST', `/api/usuarios/${datos.id}/aprobar`, { rol: 'lector' })).status, 200);
  assert.equal((await ana.pedir('POST', '/api/login', { usuario: 'nueva.cuenta', password: 'otra clave' })).status, 401);
  assert.equal((await ana.pedir('POST', '/api/login', { usuario: 'nueva.cuenta', password: clave })).status, 200);
  assert.equal((await ana.pedir('GET', '/api/me')).datos.usuario, 'nueva.cuenta');
});

test('sin FLOTA_DEMO no existe la entrada de invitado', { timeout: 60000 }, async () => {
  const normal = await iniciar({ FLOTA_DEMO: '', NODE_ENV: 'development' });
  try {
    const v = visitante(normal);
    assert.equal((await v.pedir('GET', '/api/publico')).datos.demo, false);
    assert.notEqual((await v.entrar({ perfil: 'admin' })).status, 200);
    assert.equal((await v.pedir('GET', '/api/me')).status, 401);
  } finally { await normal.cerrar(); }
});
