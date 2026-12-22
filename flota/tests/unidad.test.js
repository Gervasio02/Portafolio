// Piezas sueltas: dirección del visitante, cálculo de claves y copias inactivas.
process.env.FLOTA_DEMO = '1';
process.env.EMAIL_ENABLED = '0';
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../src/auth');
const accounts = require('../src/accounts');
const demo = require('../src/demo');
const { open } = require('../src/db');
const { ipCliente } = require('../src/red');

const pedido = (xff, remoteAddress = '10.0.0.4') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress } });

test('la dirección sale del final de X-Forwarded-For, sin saltos internos', () => {
  for (const [xff, esperada] of [
    ['200.1.2.3', '200.1.2.3'],
    ['8.8.8.8, 200.1.2.3', '200.1.2.3'], // lo de la izquierda lo escribe el visitante
    ['200.1.2.3, 10.0.0.7', '200.1.2.3'],
    ['200.1.2.3:4567, 100.100.0.1:80', '200.1.2.3'],
    ['200.1.2.3, 172.20.0.1, 169.254.1.1, 127.0.0.1', '200.1.2.3'],
    ['[2800:300:1:2:aaaa::1]:4567', '2800:300:1:2::/64'],
    ['2800:300:1:2:bbbb:1:2:3, fd00::1, fe80::1%eth0', '2800:300:1:2::/64'],
    ['2800::1', '2800:0:0:0::/64'],
    ['::ffff:200.1.2.3', '200.1.2.3'],
    ['200.1.2.3, basura, ', '200.1.2.3'],
    ['10.0.0.9, 10.0.0.7', '10.0.0.7'],
    ['basura', '10.0.0.4'],
    [undefined, '10.0.0.4'],
  ]) assert.equal(ipCliente(pedido(xff), true), esperada, String(xff));
  assert.equal(ipCliente(pedido('8.8.8.8', '::ffff:127.0.0.1'), false), '127.0.0.1', 'sin proxy de confianza se ignora la cabecera');
});

test('comprobar una clave no detiene el servidor', async () => {
  let vueltas = 0, listo = false;
  const contar = () => { vueltas++; if (!listo) setImmediate(contar); };
  setImmediate(contar);
  const guardada = await auth.hashPassword('Una frase larga de prueba');
  assert.equal(await auth.verifyPassword('Una frase larga de prueba', guardada), true);
  assert.equal(await auth.verifyPassword('otra', guardada), false);
  assert.equal(await auth.verifyPassword('otra', auth.claveInutil()), false);
  listo = true;
  assert.ok(vueltas > 20, `el proceso siguió atendiendo (${vueltas} vueltas)`);
  assert.match(auth.claveInutil(), /^scrypt-v2\$[\da-f]{32}\$[\da-f]{128}$/, 'un usuario inexistente cuesta el mismo cálculo');
});

test('los cálculos de clave van de a pocos y la espera es acotada', async () => {
  const turno = auth.crearTurnos(2, 3);
  let activas = 0, maximo = 0;
  const soltar = [];
  const tarea = () => { maximo = Math.max(maximo, ++activas); return new Promise((r) => soltar.push(() => { activas--; r('listo'); })); };
  const pedidas = Array.from({ length: 5 }, () => turno(tarea));
  await assert.rejects(turno(tarea), { status: 503, codigo: 'ACCESO_OCUPADO' });
  for (let i = 0; i < 5; i++) { while (!soltar.length) await new Promise(setImmediate); soltar.shift()(); await new Promise(setImmediate); }
  assert.deepEqual(await Promise.all(pedidas), Array(5).fill('listo'));
  assert.equal(maximo, 2);
  await assert.rejects(turno(() => { throw new Error('falla'); }), /falla/);
  assert.equal(await turno(async () => 'sigue'), 'sigue', 'una falla devuelve su lugar');
});

test('una copia sin uso por unos minutos cede su lugar', () => {
  const abrir = (ruta) => { const db = open(ruta); auth.initAuth(db); accounts.init(db); return db; };
  const entrar = (ip) => { const cookie = demo.entrar({ headers: {} }, {}, ip, abrir).split(';')[0]; return { headers: { cookie } }; };
  const inicio = Date.now();
  mock.timers.enable({ apis: ['Date'], now: inicio });
  try {
    const visitas = Array.from({ length: 6 }, () => entrar('200.1.2.3'));
    assert.throws(() => entrar('200.1.2.3'), { status: 503, codigo: 'DEMO_LLENA' });
    mock.timers.setTime(inicio + 4 * 60_000);
    for (const v of visitas.slice(1)) assert.ok(demo.copiaDe(v));
    assert.throws(() => entrar('200.1.2.3'), { status: 503 }, 'cuatro minutos todavía cuentan como en uso');
    mock.timers.setTime(inicio + 6 * 60_000);
    entrar('200.1.2.3');
    assert.equal(demo.copiaDe(visitas[0]), null, 'se cierra la inactiva');
    assert.ok(visitas.slice(1).every((v) => demo.copiaDe(v)), 'las demás siguen');
  } finally { mock.timers.reset(); }
});
