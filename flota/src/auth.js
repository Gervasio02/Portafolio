// Usuarios, sesiones, roles y registro de actividad. Solo módulos nativos de Node.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { production } = require('./config');

const ROLES = { admin: 'Administrador', editor: 'Operador', lector: 'Consulta' };
// Qué puede hacer cada rol
const PERMISOS = {
  admin: ['ver', 'editar', 'eliminar', 'admin'],
  editor: ['ver', 'editar'],
  lector: ['ver'],
};
const SESION_MS = 12 * 60 * 60 * 1000;
const inactividad = 45 * 60 * 1000;
const cookieName = production ? '__Host-sid' : 'sid';
const options = { N: 32768, r: 8, p: 3, maxmem: 96 * 1024 * 1024 };

const scrypt = promisify(crypto.scrypt);

// Ejecuta pocas tareas a la vez y deja esperando una cantidad acotada.
function crearTurnos(simultaneas, enEspera) {
  let activas = 0;
  const cola = [];
  return async (tarea) => {
    if (activas < simultaneas) activas++;
    else if (cola.length < enEspera) await new Promise((r) => cola.push(r)); // quien termina cede su lugar
    else throw Object.assign(new Error('Hay muchas personas intentando entrar en este momento. Espere unos segundos y vuelva a intentarlo.'), { status: 503, codigo: 'ACCESO_OCUPADO' });
    try { return await tarea(); }
    finally { const siguiente = cola.shift(); if (siguiente) siguiente(); else activas--; }
  };
}
// scrypt usa 32 MB y bastante CPU por cálculo: va fuera del hilo principal, de a dos.
const turno = crearTurnos(2, 16);

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await turno(() => scrypt(pw, salt, 64, options));
  return `scrypt-v2$${salt.toString('hex')}$${h.toString('hex')}`;
}
// Resultado al azar con el formato de una clave: ninguna contraseña coincide y
// comprobarla cuesta lo mismo que una real.
const claveInutil = () => `scrypt-v2$${crypto.randomBytes(16).toString('hex')}$${crypto.randomBytes(64).toString('hex')}`;
async function verifyPassword(pw, stored) {
  if (typeof pw !== 'string' || pw.length > 200) return false;
  const [alg, s, h] = String(stored || '').split('$');
  if (!['scrypt', 'scrypt-v2'].includes(alg) || !/^[\da-f]{32}$/.test(s) || !/^[\da-f]{128}$/.test(h)) return false;
  const calc = await turno(() => scrypt(pw, Buffer.from(s, 'hex'), 64, alg === 'scrypt-v2' ? options : {}));
  const hb = Buffer.from(h, 'hex');
  return hb.length === calc.length && crypto.timingSafeEqual(hb, calc);
}
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
function validarPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'La contraseña debe tener al menos 12 caracteres';
  if (pw.length > 200) return 'Contraseña demasiado larga';
  return null;
}

function initAuth(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario       TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nombre        TEXT NOT NULL,
      rol           TEXT NOT NULL CHECK (rol IN ('admin','editor','lector')),
      password_hash TEXT NOT NULL,
      activo        INTEGER NOT NULL DEFAULT 1,
      creado_en     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      ultimo_acceso TEXT
    );
    CREATE TABLE IF NOT EXISTS sesiones (
      token_hash  TEXT PRIMARY KEY,
      usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      expira      INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS actividad (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha       TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      usuario_id  INTEGER,
      usuario     TEXT,
      accion      TEXT NOT NULL,
      detalle     TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_act_fecha ON actividad(fecha);
    CREATE INDEX IF NOT EXISTS ix_sesiones_expira ON sesiones(expira);
    CREATE INDEX IF NOT EXISTS ix_sesiones_usuario ON sesiones(usuario_id);
  `);
  if (!db.prepare('PRAGMA table_info(sesiones)').all().some((c) => c.name === 'ultimo_uso')) {
    db.exec('ALTER TABLE sesiones ADD COLUMN ultimo_uso INTEGER NOT NULL DEFAULT 0');
  }
  db.prepare('DELETE FROM sesiones WHERE expira < ? OR ultimo_uso < ?').run(Date.now(), Date.now() - inactividad);

}

function cookieFrom(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === cookieName && /^[A-Za-z0-9_-]{43}$/.test(value || '')) return value;
  }
  return null;
}
// Huella del identificador de sesión que trae la petición (o null).
const tokenDe = (req) => { const t = cookieFrom(req); return t && sha(t); };
const cookie = (token, maxAgeSec) => `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${production ? '; Secure' : ''}`;

function crearSesion(db, usuarioId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('DELETE FROM sesiones WHERE expira < ?').run(now);
  db.prepare('INSERT INTO sesiones (token_hash, usuario_id, expira, ultimo_uso) VALUES (?,?,?,?)').run(sha(token), usuarioId, now + SESION_MS, now);
  db.prepare("UPDATE usuarios SET ultimo_acceso = datetime('now','localtime') WHERE id = ?").run(usuarioId);
  return cookie(token, SESION_MS / 1000);
}
function usuarioDeSesion(db, req) {
  const token = cookieFrom(req);
  if (!token) return null;
  const h = sha(token);
  const row = db.prepare(`SELECT s.expira, s.ultimo_uso, u.id, u.usuario, u.nombre, u.rol, u.email, u.email_verificado FROM sesiones s
    JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND u.activo = 1
    AND (u.email_verificado = 1 OR u.alta_manual = 1) AND u.password_hash <> '' AND u.registro_pendiente = 0`).get(h);
  if (!row) return null;
  const now = Date.now();
  if (row.expira <= now || row.ultimo_uso <= now - inactividad) {
    db.prepare('DELETE FROM sesiones WHERE token_hash = ?').run(h);
    return null;
  }
  if (now - row.ultimo_uso > 60_000) db.prepare('UPDATE sesiones SET ultimo_uso = ? WHERE token_hash = ?').run(now, h);
  return { id: row.id, usuario: row.usuario, nombre: row.nombre, rol: row.rol, email: row.email,
    email_verificado: !!row.email_verificado, permisos: PERMISOS[row.rol] };
}
function cerrarSesion(db, req) {
  const token = cookieFrom(req);
  if (token) db.prepare('DELETE FROM sesiones WHERE token_hash = ?').run(sha(token));
  return cookie('', 0);
}
const puede = (user, permiso) => !!user && PERMISOS[user.rol].includes(permiso);

function log(db, user, accion, detalle = null) {
  db.prepare('INSERT INTO actividad (usuario_id, usuario, accion, detalle) VALUES (?,?,?,?)').run(user?.id ?? null, user?.usuario ?? null, accion, detalle);
}

module.exports = {
  ROLES, PERMISOS, initAuth, hashPassword, claveInutil, crearTurnos, verifyPassword, validarPassword,
  crearSesion, usuarioDeSesion, cerrarSesion, tokenDe, puede, log,
};
