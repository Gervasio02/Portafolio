// Muestra de portafolio (RENTACAR_DEMO=1): datos ficticios, cuentas visibles y una copia privada por visitante.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CUENTAS } = require('../src/demo-datos');

const root = path.resolve(__dirname, '..');
const origin = 'https://rentacar-muestra.example';
const API = '/api/mercado';
let base, servidor, vacia, errores = '';

before(async () => {
  const escucha = net.createServer().listen(0, '127.0.0.1');
  await once(escucha, 'listening');
  const { port } = escucha.address();
  await new Promise((r) => escucha.close(r));
  vacia = fs.mkdtempSync(path.join(os.tmpdir(), 'rentacar-muestra-'));
  // Aunque existan credenciales en el entorno, la muestra no debe usarlas.
  servidor = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: vacia, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, RENTACAR_DEMO: '1', NODE_ENV: 'production', APP_URL: origin, PORT: String(port), HOST: '127.0.0.1', TRUST_PROXY: '1',
      DB_PATH: path.join(vacia, 'no-debe-crearse.db'), PAYMENT_MODE: 'live', MERCADOPAGO_ACCESS_TOKEN: 'APP_USR-prueba', MERCADOPAGO_WEBHOOK_SECRET: 'x',
      SMTP_HOST: 'smtp.invalid', SMTP_USER: 'x', SMTP_PASS: 'x', SMTP_FROM: 'x@example.com', EMAIL_ENABLED: '1', CONTACT_EMAIL: 'real@example.com',
      TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '' } });
  servidor.stderr.on('data', (d) => { errores += d; });
  base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(base + '/salud')).ok) return; } catch { /* aún no escucha */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('El servidor no respondió: ' + errores);
}, { timeout: 30000 });
after(async () => { servidor.kill(); await once(servidor, 'close'); fs.rmSync(vacia, { recursive: true, force: true, maxRetries: 3 }); });

let siguiente = 0;
function visitante(ip = '200.1.0.' + ++siguiente) {
  const cookies = new Map();
  async function pedir(metodo, ruta, cuerpo, cabeceras = {}) {
    const res = await fetch(base + ruta, { method: metodo, redirect: 'manual', body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      headers: { 'X-Forwarded-For': ip, ...(metodo !== 'GET' && { Origin: origin, 'Content-Type': 'application/json' }),
        ...(cookies.size && { cookie: [...cookies].map((c) => c.join('=')).join('; ') }), ...cabeceras } });
    for (const c of res.headers.getSetCookie()) { const [n, v] = c.split(';')[0].split('='); if (v) cookies.set(n, v); else cookies.delete(n); }
    const texto = await res.text();
    let datos = texto;
    try { datos = JSON.parse(texto); } catch { /* HTML o CSV */ }
    return { status: res.status, datos, cabeceras: res.headers };
  }
  const entrar = (usuario) => pedir('POST', '/api/login', { usuario, password: CUENTAS.find((c) => c.usuario === usuario).clave });
  return { pedir, entrar, cookies };
}
const dia = (n) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(Date.now() + n * 86400000);

test('el catálogo se ve sin cuenta y ninguna visita crea una copia', async () => {
  const v = visitante();
  const { datos } = await v.pedir('GET', API + '/catalogo?tipo=arriendo');
  assert.ok(datos.vehiculos.length >= 12);
  assert.equal(datos.modo, 'demo');
  for (const auto of datos.vehiculos) {
    const foto = await v.pedir('GET', auto.foto);
    assert.equal(foto.status, 200, auto.modelo);
    assert.ok(auto.foto_credito, auto.modelo);
  }
  assert.equal((await v.pedir('GET', '/api/demo')).datos.copia, false);
  assert.equal(v.cookies.size, 0);
  assert.equal(fs.readdirSync(vacia).length, 0, 'no se crea ninguna base en disco');
});

test('las cuentas publicadas entran y cada una ve lo que le corresponde', async () => {
  const publicadas = (await visitante().pedir('GET', '/api/demo')).datos.cuentas;
  assert.deepEqual(publicadas.map((c) => c.usuario), ['administrador', 'cliente', 'cliente.nuevo']);
  const admin = visitante();
  const entrada = await admin.entrar('administrador');
  assert.equal(entrada.status, 200);
  assert.ok(admin.cookies.has('__Host-sid') && admin.cookies.has('__Host-muestra'), 'conserva la cookie de sesión y la de la copia');
  assert.equal((await admin.pedir('GET', '/app')).status, 200);
  for (const ruta of ['/api/panel', '/api/vehiculos', '/api/conductores', '/api/gastos', '/api/incidentes', '/api/alertas', '/api/usuarios', '/api/actividad', '/api/admin/soporte',
    '/api/admin/temporada', API + '/mis-publicaciones', API + '/empresas', API + '/pedidos', API + '/solicitudes', API + '/operaciones', '/exportar/vehiculos.csv'])
    assert.equal((await admin.pedir('GET', ruta)).status, 200, ruta);
  assert.ok((await admin.pedir('GET', API + '/operaciones')).datos.length >= 4);

  const cliente = visitante();
  await cliente.entrar('cliente');
  assert.equal((await cliente.pedir('GET', '/app')).cabeceras.get('location'), '/mi-cuenta');
  for (const ruta of ['/api/panel', '/api/usuarios', '/api/admin/soporte', API + '/mis-publicaciones', API + '/empresas', '/exportar/gastos.csv'])
    assert.equal((await cliente.pedir('GET', ruta)).status, 403, ruta);
  const pedidos = (await cliente.pedir('GET', API + '/pedidos')).datos;
  assert.ok(pedidos.length >= 3 && pedidos.every((p) => p.comprador === 'Camila Rojas'), 'solo ve sus pedidos');
  const nuevo = visitante();
  await nuevo.entrar('cliente.nuevo');
  assert.deepEqual((await nuevo.pedir('GET', API + '/pedidos')).datos, []);
});

test('lo que cambia un visitante no llega a otro ni a la plantilla', async () => {
  const ana = visitante(), leo = visitante(), curioso = visitante();
  await ana.entrar('administrador');
  await leo.entrar('administrador');
  const [auto] = (await ana.pedir('GET', API + '/mis-publicaciones')).datos;
  assert.equal((await ana.pedir('PUT', API + '/vehiculos/' + auto.id, { ...auto, tarifa: 77777, renta: true, publicado: true })).status, 200);
  const tarifa = async (v) => (await v.pedir('GET', API + '/mis-publicaciones')).datos.find((x) => x.id === auto.id).tarifa;
  assert.equal(await tarifa(ana), 77777);
  assert.equal(await tarifa(leo), auto.tarifa);
  assert.ok(!JSON.stringify((await curioso.pedir('GET', API + '/catalogo')).datos).includes('77777'));
  // La sesión de una copia no sirve con la copia de otra persona.
  const mezcla = await curioso.pedir('GET', '/api/me', undefined, { cookie: `__Host-sid=${ana.cookies.get('__Host-sid')}; __Host-muestra=${leo.cookies.get('__Host-muestra')}` });
  assert.equal(mezcla.status, 401);
  assert.equal((await ana.pedir('POST', '/api/demo/reiniciar', {})).status, 200);
  assert.equal((await ana.pedir('GET', '/api/me')).status, 401);
});

test('un visitante sin cuenta cotiza, abre el correo simulado, paga y ve su comprobante', async () => {
  const v = visitante();
  const { vehiculos } = (await v.pedir('GET', API + '/catalogo?tipo=arriendo')).datos;
  const auto = vehiculos.find((x) => x.modelo.startsWith('Niro'));
  const cotizacion = await v.pedir('POST', API + '/cotizar-invitado', { publicacion_id: auto.id, tipo: 'arriendo', comuna: 'Ñuñoa', tipo_entrega: 'entrega_domicilio',
    calle: 'Calle de Prueba', numero: '123', desde: dia(40), hasta: dia(43), email: 'visita@example.com' });
  assert.deepEqual([cotizacion.status, cotizacion.datos.correo_enviado], [200, true]);
  const [aviso] = (await v.pedir('GET', '/api/demo')).datos.correos;
  assert.equal(aviso.para, 'visita@example.com');
  const correo = await v.pedir('GET', '/demo/correo/' + aviso.id);
  assert.match(correo.cabeceras.get('content-security-policy'), /default-src 'none'/);
  assert.doesNotMatch(correo.cabeceras.get('content-security-policy'), /script-src/);
  assert.equal((await visitante().pedir('GET', '/demo/correo/' + aviso.id)).status, 404, 'otro visitante no lee ese correo');
  const token = correo.datos.match(/#cotizacion=(SA-[a-f0-9]{24}\.[\w-]{43})/)[1];
  const oferta = (await v.pedir('POST', API + '/oferta-invitado', { token })).datos;
  assert.equal(oferta.oferta.total, auto.tarifa * 3 + 50000);
  const pedido = (await v.pedir('POST', API + '/confirmar-invitado', { token, nombre: 'Persona de Prueba', telefono: '+56900000009' })).datos;
  assert.equal(pedido.estado, 'reservada');
  assert.equal((await v.pedir('POST', `${API}/pedidos/${pedido.id}/pago`, { proveedor: 'mercadopago' })).datos.simulado, true);
  assert.equal((await v.pedir('POST', `${API}/pedidos/${pedido.id}/simular`, { resultado: 'approved' })).datos.estado, 'pagada');
  assert.match((await v.pedir('GET', `${API}/pedidos/${pedido.id}/comprobante`)).datos.folio, /^R-/);
  // El administrador de esa misma copia lo encuentra en sus entregas.
  await v.entrar('administrador');
  assert.ok((await v.pedir('GET', API + '/operaciones')).datos.some((p) => p.id === pedido.id));
});

test('crear una cuenta y recuperar la clave funciona con los correos simulados', async () => {
  const v = visitante();
  const enlace = async (tipo) => {
    for (let i = 0; i < 40; i++) {
      const aviso = (await v.pedir('GET', '/api/demo')).datos.correos.find((c) => c.tipo === tipo);
      if (aviso) return (await v.pedir('GET', '/demo/correo/' + aviso.id)).datos.match(new RegExp(`/acceso#${tipo}=([\\w-]{43})`))[1];
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('No llegó el correo de ' + tipo);
  };
  assert.equal((await v.pedir('POST', '/api/cuenta/registro', { email: 'nueva@example.com' })).status, 202);
  const clave = 'Una-clave-de-prueba-1';
  assert.equal((await v.pedir('POST', '/api/cuenta/confirmar', { tipo: 'registro', token: await enlace('registro'), nombre: 'Persona Nueva', nueva: clave, repetir: clave })).status, 200);
  assert.equal((await v.pedir('POST', '/api/login', { usuario: 'nueva@example.com', password: clave })).datos.rol, 'lector');
  assert.equal((await v.pedir('POST', '/api/cuenta/recuperar', { email: 'nueva@example.com' })).status, 200);
  assert.equal((await v.pedir('POST', '/api/cuenta/confirmar', { tipo: 'recuperar', token: await enlace('recuperar'), nueva: clave + 'b', repetir: clave + 'b' })).status, 200);
});

test('una petición de otro sitio no crea copias y cada red tiene un límite', async () => {
  const ajeno = visitante();
  const r = await ajeno.pedir('POST', '/api/login', { usuario: 'administrador', password: 'x' }, { Origin: 'https://otro.example' });
  assert.equal(r.status, 403);
  assert.equal(ajeno.cookies.size, 0);
  const estados = [];
  const crear = (v) => v.pedir('POST', API + '/oferta-invitado', { token: 'x' });
  for (let i = 0; i < 7; i++) estados.push((await crear(visitante('200.9.9.9'))).datos.codigo === 'MUESTRA_LLENA');
  assert.deepEqual(estados, [false, false, false, false, false, false, true]);
  // Un /48 de IPv6 cuenta como una sola red y no deja sin cupo a los demás.
  let rechazos = 0;
  for (let i = 0; i < 40; i++) if ((await crear(visitante(`2800:300:1:${i.toString(16)}::5`))).datos.codigo === 'MUESTRA_LLENA') rechazos++;
  assert.equal(rechazos, 34);
  assert.equal((await visitante().entrar('cliente')).status, 200);
  const salida = visitante();
  assert.equal((await salida.pedir('POST', '/api/logout', {})).status, 200);
  assert.equal(salida.cookies.size, 0, 'cerrar sesión no crea una copia');
});

test('reiniciar la muestra no pone en cero los límites de intentos', async () => {
  const v = visitante('200.7.7.7');
  let bloqueado = 0;
  for (let i = 0; i < 25; i++) {
    const r = await v.pedir('POST', '/api/login', { usuario: 'administrador', password: 'incorrecta' });
    if (r.status === 429) bloqueado++;
    await v.pedir('POST', '/api/demo/reiniciar', {});
  }
  assert.ok(bloqueado >= 4, 'hubo ' + bloqueado + ' rechazos');
  assert.equal((await visitante().entrar('administrador')).status, 200, 'otra red sigue entrando');
});

// fetch normaliza la dirección antes de enviarla; aquí se manda tal como está escrita.
const crudo = (ruta, cuerpo, ip, cookie = '') => new Promise((listo, falla) => {
  const { hostname, port } = new URL(base);
  const req = http.request({ hostname, port, path: ruta, method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Forwarded-For': ip, cookie } }, (res) => {
    let texto = '';
    res.setEncoding('utf8').on('data', (d) => { texto += d; }).on('end', () => listo({ status: res.statusCode, texto, cookies: res.headers['set-cookie'] || [] }));
  });
  req.on('error', falla).end(JSON.stringify(cuerpo));
});

test('escribir la ruta de otra forma no evita los límites por red', async () => {
  // Todas las formas gastan el mismo cupo de 40 intentos por red.
  const formas = ['/./api/login', '/api/demo/../login', '/api/demo/%2e%2e/login', '//otro.example/api/login'];
  let cookie = '', porRed = 0;
  for (let n = 0; n < 44; n++) {
    // Cada intento usa otro usuario: así no actúa antes el límite por cuenta.
    const r = await crudo(formas[n % 4], { usuario: 'nadie' + n, password: 'incorrecta' }, '200.6.6.1', cookie);
    if (!n) { cookie = r.cookies.map((c) => c.split(';')[0]).join('; '); assert.match(cookie, /muestra=/, 'se trata como escritura'); }
    if (r.status === 429 && r.texto.includes('desde su red')) porRed++;
  }
  assert.equal(porRed, 4);
  assert.equal((await crudo('http://', {}, '200.6.6.9')).status, 400);
});

test('un CSV hostil se rechaza sin agotar la memoria', async () => {
  const v = visitante();
  await v.entrar('administrador');
  const importar = async (texto) => {
    const res = await fetch(base + '/api/importar/vehiculos', { method: 'POST', body: texto, headers: { Origin: origin, 'Content-Type': 'text/csv', 'X-Forwarded-For': '200.6.7.1',
      cookie: [...v.cookies].map((c) => c.join('=')).join('; ') } });
    return { status: res.status, datos: await res.json() };
  };
  const vacias = await importar('patente;marca\n' + '\n'.repeat(200_000));
  assert.equal(vacias.status, 400);
  assert.match(vacias.datos.error, /2\.000 vehículos/);
  const columnas = await importar('patente' + ';'.repeat(200_000));
  assert.equal(columnas.status, 400);
  assert.match(columnas.datos.error, /más de 60 columnas/);
  assert.equal((await importar('\n'.repeat(300_000))).status, 413);
  const buena = await importar('patente;marca;modelo;año\r\nDEMO90;Toyota;"Hilux ""4x4"""; 2020\r\n');
  assert.equal(buena.status, 200, JSON.stringify(buena.datos));
  assert.equal(buena.datos.creados, 1, JSON.stringify(buena.datos));
  // 2.000 filas de datos caben; una más, no.
  const filas = (n) => 'patente\n' + 'x\n'.repeat(n);
  assert.equal((await importar(filas(2000))).status, 200);
  assert.equal((await importar(filas(2001))).status, 400);
  let limite = 0;
  for (let i = 0; i < 20; i++) if ((await importar('patente')).status === 429) limite++;
  assert.ok(limite > 0, 'la importación tiene límite de usos');
});

test('cerrar la copia mientras se prepara un correo no detiene el servidor', () => {
  // La recuperación sigue trabajando después de responder; la copia puede cerrarse justo en ese intervalo.
  const r = spawnSync(process.execPath, ['-e', `
    const db = require('./src/db').open(':memory:');
    require('./src/auth').initAuth(db); require('./src/accounts').init(db);
    require('./src/accounts').requestReset(db, { email: 'nadie@example.com' });
    db.close();
    setTimeout(() => console.log('sigue en pie'), 100);`], { cwd: root, encoding: 'utf8', timeout: 20000, env: { ...process.env, RENTACAR_DEMO: '1', NODE_ENV: 'development', APP_URL: 'http://localhost:3103' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /sigue en pie/);
});

test('la muestra no publica datos ni servicios de la empresa original', async () => {
  const v = visitante();
  await v.entrar('administrador');
  // DATOS_PROHIBIDOS: expresión con los nombres que no deben aparecer. No se escribe en el repositorio.
  const prohibido = new RegExp(['real@example\\.com', process.env.DATOS_PROHIBIDOS].filter(Boolean).join('|'), 'i');
  for (const ruta of ['/', '/acceso', '/app', '/api/publico', API + '/catalogo', API + '/empresas', '/api/usuarios', '/api/conductores', '/js/mercado.js', '/js/comercial.js',
    '/js/asistente-guia.js', '/js/portada3d.js', '/js/soporte.js', '/js/views.js', '/js/core.js'])
    assert.doesNotMatch(JSON.stringify((await v.pedir('GET', ruta)).datos), prohibido, ruta);
  for (const u of (await v.pedir('GET', '/api/usuarios')).datos.filter((x) => x.email)) assert.match(u.email, /@rentacar\.example$/);
  assert.match((await v.pedir('GET', '/')).cabeceras.get('content-security-policy'), /script-src 'self';/);
  assert.equal(errores, '');
});

test('sin la variable de muestra, producción mantiene sus exigencias', () => {
  const correr = (extra) => spawnSync(process.execPath, ['-e', "require('./src/turnstile').init?.({exec(){},prepare(){return{run(){},get(){},all(){return[]}}}});require('./src/market-payments')"],
    { cwd: root, encoding: 'utf8', timeout: 20000, env: { ...process.env, NODE_ENV: 'production', APP_URL: origin, RENTACAR_DEMO: '', PAYMENT_MODE: '', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', ...extra } });
  assert.notEqual(correr({}).status, 0, 'falta Turnstile');
  const pagos = spawnSync(process.execPath, ['-e', "require('./src/market-payments')"], { cwd: root, encoding: 'utf8', timeout: 20000,
    env: { ...process.env, NODE_ENV: 'production', APP_URL: origin, RENTACAR_DEMO: '', PAYMENT_MODE: 'demo' } });
  assert.notEqual(pagos.status, 0, 'pagos simulados');
});

// La guía avanza con estas mismas respuestas: si una ruta o un campo cambia, el recorrido se cortaría.
async function recorrer(id, v, acciones) {
  const { recorridos, estado } = require('../public/js/guia');
  const pasos = recorridos[id].pasos;
  for (const [indice, metodo, ruta, cuerpo] of acciones) {
    const url = typeof ruta === 'function' ? ruta() : ruta;
    const r = await v.pedir(metodo, API + url, cuerpo);
    const accion = { metodo, ruta: API + url, ok: r.status < 400, datos: r.datos, cuerpo };
    assert.ok(pasos[indice].al(accion), `${id}, paso ${indice + 1}: ${metodo} ${url} respondió ${r.status}`);
    assert.ok(!pasos[indice].al({ ...accion, ok: false }), 'un error no hace avanzar la guía');
    if (cuerpo?.accion === 'entregar') estado.entregado = r.datos.id;
  }
}

test('la guía del cliente nuevo se completa: cotiza, confirma desde el correo, paga y ve su comprobante', async () => {
  const v = visitante();
  assert.equal((await v.entrar('cliente.nuevo')).status, 200);
  const auto = (await v.pedir('GET', API + `/catalogo?tipo=arriendo&desde=${dia(20)}&hasta=${dia(23)}`)).datos.vehiculos.find((x) => x.tarifa && !x.arrendado);
  await recorrer('nuevo', v, [[2, 'POST', '/cotizar-invitado', { publicacion_id: auto.id, tipo: 'arriendo', desde: dia(20), hasta: dia(23), tipo_entrega: 'retiro_sucursal', comuna: 'Macul', email: 'matias.herrera@rentacar.example', intento: 'a'.repeat(32) }]]);
  const correo = (await v.pedir('GET', '/api/demo')).datos.correos.find((c) => c.tipo === 'cotizacion');
  assert.ok(correo, 'la guía ofrece el correo de la cotización');
  const html = (await v.pedir('GET', '/demo/correo/' + correo.id)).datos;
  assert.match(html, /Volver a Rentacar/);
  assert.match(html, /href="https:\/\/gervasio\.sbs\/casos\/flota\/"/);
  assert.match(html, /Revisar y confirmar/, 'el botón que nombra el paso 4');
  const token = html.match(/#cotizacion=(SA-[a-f0-9]{24}\.[\w-]{43})/)[1];
  const pedido = (await v.pedir('POST', API + '/confirmar-invitado', { token, nombre: 'Matías Herrera', telefono: '+56900000002' })).datos;
  assert.match(pedido.id, /^CF-/);
  await v.pedir('POST', API + `/pedidos/${pedido.id}/pago`, { proveedor: 'mercadopago' });
  await recorrer('nuevo', v, [[5, 'POST', `/pedidos/${pedido.id}/simular`, { resultado: 'approved' }], [6, 'GET', `/pedidos/${pedido.id}/comprobante`]]);
});

test('la guía del administrador se completa: revisa, entrega un auto y recibe otro', async () => {
  const v = visitante();
  assert.equal((await v.entrar('administrador')).status, 200);
  const cotizacion = (await v.pedir('GET', API + '/solicitudes')).datos[0];
  const operaciones = (await v.pedir('GET', API + '/operaciones')).datos;
  const sale = operaciones.find((o) => o.entrega === 'pendiente' && o.desde <= dia(0)), vuelve = operaciones.find((o) => o.entrega === 'entregado' && o.hasta <= dia(0));
  assert.ok(sale && vuelve, 'la muestra siempre trae una entrega y una devolución para hoy');
  await recorrer('administrador', v, [[0, 'GET', '/solicitudes/' + cotizacion.id], [2, 'POST', `/pedidos/${sale.id}/entrega`, { accion: 'entregar' }]]);
  const { pasos } = require('../public/js/guia').recorridos.administrador;
  const mismo = await v.pedir('GET', API + '/pedidos/' + sale.id);
  assert.ok(!pasos[3].al({ metodo: 'GET', ruta: API + '/pedidos/' + sale.id, ok: true, datos: mismo.datos }), 'el auto recién entregado no es el que vuelve');
  await recorrer('administrador', v, [[3, 'GET', '/pedidos/' + vuelve.id], [4, 'POST', `/pedidos/${vuelve.id}/entrega`, { accion: 'devolver' }], [5, 'GET', `/pedidos/${vuelve.id}/comprobante`]]);
});

test('todas las pantallas de la muestra cargan la franja y la guía', async () => {
  const v = visitante();
  for (const ruta of ['/', '/acceso']) {
    const { datos } = await v.pedir('GET', ruta);
    assert.match(datos, /\/js\/demo\.js/, ruta);
    assert.match(datos, /\/js\/guia\.js/, ruta);
  }
  assert.match((await v.pedir('GET', '/js/demo.js')).datos, /https:\/\/gervasio\.sbs\/casos\/flota\//);
  const error = await v.pedir('GET', '/no-existe', undefined, { Accept: 'text/html' });
  assert.match(error.datos, /https:\/\/gervasio\.sbs\/casos\/flota\//, 'la página de error también vuelve al portafolio');
});
