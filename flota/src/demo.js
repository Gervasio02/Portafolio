// Muestra de portafolio (RENTACAR_DEMO=1).
// - Quien solo mira el catálogo lee una plantilla de solo lectura, común para todos.
// - Al iniciar sesión, cotizar o modificar algo recibe una copia propia, en memoria.
//   Nada de lo que hace llega a otros visitantes.
// - La copia se borra al reiniciar la muestra, tras 45 minutos sin uso o al reiniciar o apagarse el servidor.
// - Los correos no salen: quedan en la copia y se leen desde el botón «Muestra».
const { AsyncLocalStorage } = require('node:async_hooks');
const { createHash, randomBytes } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { demo: activo, production } = require('./config');

const INACTIVIDAD = 45 * 60_000;
const OCUPADA = 5 * 60_000; // una copia usada hace menos que esto no se cierra para dejar lugar
const MAX_COPIAS = 30, MAX_POR_RED = 6;
const PAGINAS_EXTRA = 800; // cada copia puede crecer unos 3 MB: 30 copias llenas suman unos 160 MB
// Límites por red que no dependen de la copia: reiniciarla no los pone en cero.
const COPIAS_POR_HORA = 20, CLAVES_POR_VENTANA = 40, VENTANA_CLAVES = 10 * 60_000, CLAVES_A_LA_VEZ = 4;
const COOKIE = production ? '__Host-muestra' : 'muestra';

const contexto = new AsyncLocalStorage();
const copias = new Map();
const usos = new Map(), pendientes = new Map();
const huella = (token) => createHash('sha256').update(token).digest('hex');
const fallo = (status, mensaje, codigo) => Object.assign(new Error(mensaje), { status, codigo });

// Un proveedor puede entregar un /48 completo a una sola conexión IPv6.
const redDe = (ip) => (ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip);

let plantilla, imagen, dia, preparar, salud, datos, db;

function construir() {
  dia = datos.hoy();
  const { open } = require('./db');
  const base = open(':memory:');
  preparar(base);
  base.exec('CREATE TABLE muestra_correos (id INTEGER PRIMARY KEY, fecha INTEGER NOT NULL, para TEXT NOT NULL, tipo TEXT NOT NULL, asunto TEXT NOT NULL, html TEXT NOT NULL)');
  datos.sembrar(base);
  imagen = base.serialize();
  base.close();
  plantilla = abrir();
  plantilla.exec('PRAGMA query_only = ON');
  // Preparar la base apunta el registro de correos hacia ella: se devuelve al intermediario.
  require('./soporte').observarCorreo(db);
}
function abrir() {
  const db = new DatabaseSync(':memory:');
  db.deserialize(imagen);
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA max_page_count = ${db.prepare('PRAGMA page_count').get().page_count + PAGINAS_EXTRA}`);
  return db;
}

// Las funciones de la aplicación reciben un único `db`. En la muestra es este intermediario,
// que apunta a la copia del visitante que hizo la petición.
function iniciar(prepararBase) {
  preparar = prepararBase;
  datos = require('./demo-datos');
  salud = require('./soporte-salud');
  if (production && process.env.TRUST_PROXY !== '1') console.warn('Muestra: sin TRUST_PROXY=1 todos los visitantes comparten el límite de una sola red.');
  const actual = () => contexto.getStore()?.copia?.db || plantilla;
  db = new Proxy({}, {
    get(_, nombre) {
      const real = actual();
      if (nombre === 'original') return real;
      const valor = real[nombre];
      return typeof valor === 'function' ? valor.bind(real) : valor;
    },
  });
  construir();
  require('./mail').capturar((para, tipo, { subject, html }) => {
    if (!contexto.getStore()?.copia) throw new Error('El correo de la muestra necesita una copia del visitante.');
    db.prepare('INSERT INTO muestra_correos(fecha,para,tipo,asunto,html) VALUES (?,?,?,?,?)').run(Date.now(), para, tipo, subject, html);
  });
  setInterval(limpiar, 5 * 60_000).unref();
  return db;
}

function cerrar(copia) {
  copias.delete(copia.token);
  try { copia.db.close(); } catch { /* ya estaba cerrada */ }
}
function limpiar() {
  for (const copia of copias.values()) if (Date.now() - copia.uso > INACTIVIDAD) cerrar(copia);
  for (const [clave, uso] of usos) if (Date.now() > uso.fin) usos.delete(clave);
  // Las fechas de ejemplo dependen del día: la plantilla se rehace al cambiar.
  if (dia !== datos.hoy()) construir();
}

function copiaDe(req) {
  const par = (req.headers.cookie || '').split(';').map((x) => x.trim().split('=')).find(([nombre]) => nombre === COOKIE);
  const copia = /^[\w-]{43}$/.test(par?.[1] || '') && copias.get(huella(par[1]));
  if (!copia) return null;
  if (Date.now() - copia.uso > INACTIVIDAD) { cerrar(copia); return null; }
  copia.uso = Date.now();
  return copia;
}

// Suma un uso y avisa si la red ya llegó al máximo de la ventana.
function permitir(tipo, red, max, ventana) {
  const clave = tipo + ' ' + red;
  let uso = usos.get(clave);
  if (!uso || Date.now() > uso.fin) {
    if (usos.size >= 5000) usos.delete(usos.keys().next().value);
    usos.set(clave, uso = { n: 0, fin: Date.now() + ventana });
  }
  return ++uso.n <= max;
}

function crear(red) {
  limpiar();
  const masAntigua = (lista) => lista.reduce((a, b) => (b.uso < a.uso ? b : a));
  const propias = [...copias.values()].filter((c) => c.red === red);
  if (propias.length >= MAX_POR_RED) {
    const antigua = masAntigua(propias);
    if (Date.now() - antigua.uso < OCUPADA) throw fallo(503, 'Ya hay varias personas probando la muestra desde su misma red. Vuelva a intentarlo en unos minutos.', 'MUESTRA_LLENA');
    cerrar(antigua);
  }
  if (!permitir('copia', red, COPIAS_POR_HORA, 60 * 60_000)) throw fallo(429, 'Se crearon muchas muestras desde su red. Vuelva a intentarlo en una hora.', 'MUESTRA_LLENA');
  if (copias.size >= MAX_COPIAS) {
    // Primero cede la red que más copias ocupa; una persona con una sola copia en uso no la pierde.
    const porRed = Object.values(Object.groupBy(copias.values(), (c) => c.red)).sort((a, b) => b.length - a.length);
    const antigua = porRed[0].length > 1 ? masAntigua(porRed[0]) : masAntigua([...copias.values()]);
    if (porRed[0].length === 1 && Date.now() - antigua.uso < OCUPADA) throw fallo(503, 'Hay demasiadas personas probando la muestra en este momento. Vuelva a intentarlo en unos minutos.', 'MUESTRA_LLENA');
    cerrar(antigua);
  }
  const token = randomBytes(32).toString('base64url');
  const copia = { token: huella(token), db: abrir(), red, uso: Date.now() };
  salud.init(copia.db);
  copias.set(copia.token, copia);
  return [copia, `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${production ? '; Secure' : ''}`];
}

// La aplicación define su cookie de sesión en writeHead: se conservan todas.
function agregarCookie(res, cookie) {
  const original = res.writeHead;
  res.writeHead = function (estado, cabeceras = {}) {
    const { 'Set-Cookie': propia, ...resto } = cabeceras;
    res.setHeader('Set-Cookie', [res.getHeader('Set-Cookie'), propia, cookie].flat().filter(Boolean));
    return original.call(this, estado, resto);
  };
}

// Ejecuta la petición sobre la copia del visitante. `escribe` indica si hay que crearla.
function atender(req, res, ip, escribe, continuar) {
  const red = redDe(ip);
  const { ruta } = req; // ya normalizada por el servidor
  // Verificar claves es lo más costoso del servidor: se limita por red, no por copia.
  if (escribe && (ruta === '/api/login' || ruta === '/api/me/password' || ruta.startsWith('/api/cuenta'))) {
    const enCurso = pendientes.get(red) || 0;
    if (enCurso >= CLAVES_A_LA_VEZ || !permitir('clave', red, CLAVES_POR_VENTANA, VENTANA_CLAVES)) throw fallo(429, 'Demasiados intentos desde su red. Vuelva a intentarlo en unos minutos.');
    pendientes.set(red, enCurso + 1);
    res.once('close', () => { const n = pendientes.get(red) - 1; if (n) pendientes.set(red, n); else pendientes.delete(red); });
  }
  let copia = copiaDe(req);
  if (!copia && escribe && ruta !== '/api/logout') {
    let cookie;
    [copia, cookie] = crear(red);
    agregarCookie(res, cookie);
  }
  if (copia && escribe) {
    const { page_count } = copia.db.prepare('PRAGMA page_count').get();
    const { max_page_count } = copia.db.prepare('PRAGMA max_page_count').get();
    if (page_count > max_page_count - 300) throw fallo(507, 'Esta muestra llegó a su límite de datos. Use «Reiniciar la muestra» para empezar de nuevo.', 'MUESTRA_COMPLETA');
  }
  return contexto.run({ copia }, continuar);
}

function reiniciar(req) {
  const copia = copiaDe(req);
  if (copia) cerrar(copia);
}
function estado() {
  const copia = contexto.getStore()?.copia;
  return {
    cuentas: datos.CUENTAS.map(({ usuario, clave, nombre, rol, detalle }) => ({ usuario, clave, nombre, rol, detalle })),
    copia: !!copia,
    correos: copia ? copia.db.prepare('SELECT id,fecha,para,tipo,asunto FROM muestra_correos ORDER BY id DESC LIMIT 30').all() : [],
  };
}
const correo = (id) => contexto.getStore()?.copia?.db.prepare('SELECT html FROM muestra_correos WHERE id=?').get(id)?.html;

module.exports = { activo, iniciar, atender, reiniciar, estado, correo };
