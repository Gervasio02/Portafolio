// Modo demostración para el portafolio (FLOTA_DEMO=1).
// Cada visitante recibe una copia propia de una flota ficticia, en memoria:
// - Puede entrar como Administrador, Operador o Consulta, y cambiar de perfil
//   sin perder lo que registró.
// - Nada de lo que hace llega a otros visitantes ni a la base del archivo.
// - La copia se borra al cerrar la sesión, tras 45 minutos sin uso o al
//   reiniciar el servidor.
// Nunca se activa por defecto: sin FLOTA_DEMO=1 la app funciona como siempre.

const { AsyncLocalStorage } = require('node:async_hooks');
const auth = require('./auth');

const activo = process.env.FLOTA_DEMO === '1';
const INACTIVIDAD = 45 * 60 * 1000;
const OCUPADA = 5 * 60 * 1000; // una copia usada hace menos que esto no se cierra para dejar lugar
const MAX_COPIAS = 40;
const MAX_POR_IP = 6;
// Páginas de 4 KB. Al pasar la primera marca se pide reiniciar; la segunda es el tope duro.
const PAGINAS_AVISO = 500, PAGINAS_MAX = 1200;

const PERFILES = {
  admin: ['administrador', 'Invitado administrador'],
  editor: ['operador', 'Invitado operador'],
  lector: ['consulta', 'Invitado de consulta'],
};

const pad = (n) => String(n).padStart(2, '0');
// Fecha local (no UTC): de noche en Chile, toISOString() ya devuelve el día siguiente.
const fecha = (dias) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// nombre, clase de licencia, días hasta el vencimiento, sede
const CONDUCTORES = [
  ['Camila Rojas', 'B', 210, 'Rancagua'], ['Diego Fuentes', 'A4', 95, 'Rancagua'], ['Valentina Soto', 'B', 400, 'Santiago'],
  ['Matías Herrera', 'A2', 18, 'Talca'], ['Fernanda Muñoz', 'B', 700, 'Santiago'], ['Joaquín Castro', 'A5', 60, 'Santiago'],
  ['Antonia Silva', 'B', 330, 'Rancagua'], ['Tomás Reyes', 'A4', -5, 'Talca'], ['Ignacia Bravo', 'B', 510, 'Santiago'],
];
// kmMes: recorrido mensual; desdeServicio: km desde la última mantención; rinde: km/l esperado;
// real: rendimiento real frente al esperado; sinUso: días desde la última carga y lectura.
const VEHICULOS = [
  { pat: 'DEMO01', marca: 'Toyota', modelo: 'Hilux', anio: 2022, tipo: 'Camioneta', comb: 'Diésel', sede: 'Rancagua', area: 'Operaciones', km: 48210, prop: 'Propio', cond: 0, docs: -12, kmMes: 1600, desdeServicio: 4200, rinde: 11, valor: 21500000 },
  { pat: 'DEMO02', marca: 'Peugeot', modelo: 'Partner', anio: 2021, tipo: 'Furgón', comb: 'Diésel', sede: 'Rancagua', area: 'Reparto', km: 73550, prop: 'Leasing', cond: 1, docs: 9, kmMes: 1900, desdeServicio: 9400, rinde: 15 },
  { pat: 'DEMO03', marca: 'Hyundai', modelo: 'Porter', anio: 2020, tipo: 'Camión', comb: 'Diésel', sede: 'Santiago', area: 'Reparto', estado: 'En taller', km: 121400, prop: 'Propio', cond: 5, docs: 65, kmMes: 2300, desdeServicio: 6100, rinde: 9.5, valor: 14900000, sinUso: 6 },
  { pat: 'DEMO04', marca: 'Chevrolet', modelo: 'Sail', anio: 2023, tipo: 'Auto', comb: 'Gasolina', sede: 'Santiago', area: 'Ventas', km: 22140, prop: 'Arrendado', cond: 2, docs: 140, kmMes: 900, desdeServicio: 2500, rinde: 14 },
  { pat: 'DEMO05', marca: 'Nissan', modelo: 'Navara', anio: 2021, tipo: 'Camioneta', comb: 'Diésel', sede: 'Talca', area: 'Operaciones', km: 89320, prop: 'Propio', cond: 7, docs: 60, kmMes: 2100, desdeServicio: 10350, rinde: 11, valor: 19800000 },
  { pat: 'DEMO06', marca: 'Renault', modelo: 'Kangoo', anio: 2024, tipo: 'Furgón', comb: 'Eléctrico', sede: 'Santiago', area: 'Reparto', km: 9870, prop: 'Leasing', cond: 4, docs: 300, kmMes: 700, desdeServicio: 2600, rinde: null },
  { pat: 'DEMO07', marca: 'Toyota', modelo: 'Corolla Cross', anio: 2023, tipo: 'Auto', comb: 'Híbrido', sede: 'Rancagua', area: 'Ventas', km: 31200, prop: 'Propio', cond: 6, docs: 44, kmMes: 1100, desdeServicio: 3100, rinde: 20, valor: 24300000 },
  { pat: 'DEMO08', marca: 'Mitsubishi', modelo: 'L200', anio: 2019, tipo: 'Camioneta', comb: 'Diésel', sede: 'Talca', area: 'Operaciones', km: 142800, prop: 'Propio', cond: 3, docs: 120, kmMes: 1800, desdeServicio: 7200, rinde: 11, real: 0.72, valor: 12700000 },
  { pat: 'DEMO09', marca: 'Ford', modelo: 'Transit', anio: 2022, tipo: 'Furgón', comb: 'Diésel', sede: 'Santiago', area: 'Reparto', km: 65400, prop: 'Arrendado', cond: null, docs: 210, kmMes: 1500, desdeServicio: 2100, rinde: 10.5, sinUso: 52 },
  { pat: 'DEMO10', marca: 'Honda', modelo: 'XR150', anio: 2022, tipo: 'Moto', comb: 'Gasolina', sede: 'Rancagua', area: 'Ventas', estado: 'Inactivo', km: 18750, prop: 'Propio', cond: null, docs: 90, kmMes: 500, desdeServicio: 1200, rinde: 32, valor: 2100000, sinUso: 130 },
];

function sembrar(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM vehiculos').get().n > 0) return false;
  const insertar = (tabla, datos) => {
    const cols = Object.keys(datos);
    return Number(db.prepare(`INSERT INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...Object.values(datos)).lastInsertRowid);
  };
  // Pseudoaleatorio con semilla fija: la demo siempre se ve igual.
  let semilla = 7;
  const azar = (min, max) => min + ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * (max - min);
  const pesos = (min, max) => Math.round(azar(min, max) / 100) * 100;

  db.exec('BEGIN');
  try {
    const conductores = CONDUCTORES.map(([nombre, licencia_clase, dias, sede], i) => insertar('conductores', {
      nombre, licencia_clase, venc_licencia: fecha(dias), sede, telefono: `+56 9 0000 00${pad(i + 1)}`, email: `conductor${i + 1}@demo.example`,
    }));
    const vehiculos = {};
    VEHICULOS.forEach((v, i) => {
      const sinUso = v.sinUso || 0;
      const intervalo = { Moto: 5000, 'Camión': 15000 }[v.tipo] || 10000;
      const conductor_id = v.cond === null ? null : conductores[v.cond];
      const diasServicio = sinUso + Math.round((v.desdeServicio / v.kmMes) * 30);
      const id = insertar('vehiculos', {
        patente: v.pat, marca: v.marca, modelo: v.modelo, anio: v.anio, tipo: v.tipo, combustible: v.comb, sede: v.sede, area: v.area,
        estado: v.estado || 'Activo', km_actual: v.km, propiedad: v.prop, conductor_id, valor_compra: v.valor || null,
        venc_permiso: fecha(v.docs), venc_soap: fecha(v.docs + 35), venc_revision: fecha(v.docs + 70), venc_seguro: fecha(v.docs + 120),
        intervalo_km: intervalo, intervalo_meses: 6, km_ult_servicio: v.km - v.desdeServicio, prox_servicio_km: v.km - v.desdeServicio + intervalo,
        fecha_ult_servicio: fecha(-diasServicio), rendimiento_ref: v.rinde,
      });
      vehiculos[v.pat] = { id, conductor_id };
      const gasto = (dias, categoria, monto, extra = {}) => insertar('gastos', { vehiculo_id: id, fecha: fecha(-dias), categoria, monto, ...extra });

      // Una carga cada diez días. Se retrocede desde el km actual: el odómetro nunca baja.
      const precio = { 'Diésel': 1090, Gasolina: 1240, 'Híbrido': 1240 }[v.comb];
      let km = v.km;
      for (let dias = sinUso; dias < 350; dias += 10) {
        insertar('lecturas_km', { vehiculo_id: id, fecha: fecha(-dias), km });
        const recorrido = Math.round((v.kmMes / 3) * azar(0.88, 1.12));
        if (precio) {
          const litros = Math.round((recorrido / (v.rinde * (v.real || 1) * azar(0.95, 1.07))) * 10) / 10;
          gasto(dias, 'Combustible', Math.round(litros * precio), { litros, km, proveedor: 'Estación de servicio (ficticia)' });
        } else gasto(dias, 'Combustible', pesos(9000, 14000), { km, proveedor: 'Punto de carga (ficticio)', descripcion: 'Carga eléctrica' });
        km -= recorrido;
      }
      gasto(diasServicio, 'Mantenimiento', pesos(90000, 250000), { km: v.km - v.desdeServicio, proveedor: 'Taller ficticio', descripcion: `Mantención de los ${intervalo.toLocaleString('es-CL')} km`, preventivo: 1 });
      if (i % 3 === 0) gasto(140 + i * 9, 'Neumáticos', pesos(220000, 380000), { proveedor: 'Neumáticos del Sur (ficticio)', descripcion: 'Cambio de cuatro neumáticos' });
      if (i % 4 === 1) gasto(48 + i * 6, 'Reparaciones', pesos(80000, 360000), { proveedor: 'Taller ficticio', descripcion: 'Frenos y suspensión' });
      gasto(200 + i * 5, 'Seguros y permisos', pesos(70000, 160000), { proveedor: 'Municipalidad (ficticia)', descripcion: 'Permiso de circulación' });
    });
    for (const [pat, dias, tipo, descripcion, costo, cierre] of [
      ['DEMO03', 6, 'Falla mecánica', 'Pérdida de potencia en subida; quedó en taller.', 420000, null],
      ['DEMO05', 3, 'Choque / siniestro', 'Golpe leve en estacionamiento, sin lesionados.', 280000, null],
      ['DEMO02', 15, 'Pinchazo / neumático', 'Neumático trasero dañado en ruta.', 45000, 14],
      ['DEMO08', 62, 'Multa / infracción', 'Exceso de velocidad (caso ficticio).', 106000, 40],
      ['DEMO01', 121, 'Robo o daño', 'Espejo derecho roto en la vía pública.', 78000, 110],
    ]) insertar('incidentes', { vehiculo_id: vehiculos[pat].id, conductor_id: vehiculos[pat].conductor_id, fecha: fecha(-dias), tipo, descripcion, costo,
      estado: cierre === null ? 'Abierto' : 'Cerrado', fecha_cierre: cierre === null ? null : fecha(-cierre) });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}

// ---------- copias por visitante ----------
const contexto = new AsyncLocalStorage();
const copias = new Set();
const porToken = new Map();

function cerrarCopia(copia) {
  copia.cerrada = true;
  copias.delete(copia);
  for (const token of copia.tokens) porToken.delete(token);
  try { copia.db.close(); } catch { /* ya estaba cerrada */ }
}

function limpiar() {
  for (const copia of copias) if (Date.now() - copia.uso > INACTIVIDAD) cerrarCopia(copia);
}
if (activo) setInterval(limpiar, 5 * 60 * 1000).unref();

// Las funciones de la app reciben un único `db`. En la demo es este intermediario,
// que apunta a la copia del visitante que hizo la petición.
function enrutar(base) {
  if (!activo) return base;
  return new Proxy(base, {
    get(_, nombre) {
      const db = contexto.getStore()?.db || base;
      const valor = db[nombre];
      return typeof valor === 'function' ? valor.bind(db) : valor;
    },
  });
}

function copiaDe(req) {
  if (!activo) return null;
  const token = auth.tokenDe(req);
  const copia = token && porToken.get(token);
  if (!copia) return null;
  if (Date.now() - copia.uso > INACTIVIDAD) { cerrarCopia(copia); return null; }
  copia.uso = Date.now();
  return copia;
}

function vincular(copia, cookie) {
  const token = auth.tokenDe({ headers: { cookie } });
  copia.tokens.add(token);
  porToken.set(token, copia);
}

function asegurarPerfil(db, rol) {
  const [usuario, nombre] = PERFILES[rol];
  return db.prepare(`INSERT INTO usuarios (usuario, nombre, rol, password_hash, activo, alta_manual) VALUES (?,?,?,?,1,1)
    ON CONFLICT(usuario) DO UPDATE SET nombre=excluded.nombre, rol=excluded.rol, activo=1, alta_manual=1, registro_pendiente=0, password_hash=excluded.password_hash
    RETURNING id, usuario`).get(usuario, nombre, rol, auth.claveInutil());
}

function crearCopia(ip, abrir) {
  limpiar();
  const liberar = (lista, max, mensaje) => {
    if (lista.length < max) return;
    const antigua = lista.reduce((a, b) => (b.uso < a.uso ? b : a));
    if (Date.now() - antigua.uso < OCUPADA) throw Object.assign(new Error(mensaje), { status: 503, codigo: 'DEMO_LLENA' });
    cerrarCopia(antigua);
  };
  liberar([...copias].filter((c) => c.ip === ip), MAX_POR_IP, 'Ya hay varias personas probando la demostración desde su misma red. Vuelva a intentarlo en unos minutos.');
  liberar([...copias], MAX_COPIAS, 'Hay demasiadas personas probando la demostración en este momento. Vuelva a intentarlo en unos minutos.');
  const db = abrir(':memory:');
  db.exec(`PRAGMA max_page_count = ${PAGINAS_MAX}`);
  sembrar(db);
  for (const rol of Object.keys(PERFILES)) asegurarPerfil(db, rol);
  // Cuentas de ejemplo para la pantalla Usuarios. Nadie puede entrar con ellas.
  const cuenta = db.prepare('INSERT INTO usuarios (usuario,nombre,rol,password_hash,activo,alta_manual,registro_pendiente) VALUES (?,?,?,?,?,1,?)');
  cuenta.run('paula.mena', 'Paula Mena (ficticia)', 'editor', auth.claveInutil(), 1, 0);
  cuenta.run('ignacio.vera', 'Ignacio Vera (ficticio)', 'lector', auth.claveInutil(), 0, 0);
  cuenta.run('rocio.lagos', 'Rocío Lagos (ficticia)', 'lector', auth.claveInutil(), 1, 1);
  const actividad = db.prepare('INSERT INTO actividad (fecha,usuario,accion,detalle) VALUES (?,?,?,?)');
  actividad.run(fecha(-6) + ' 09:12:00', 'paula.mena', 'Registró incidente', 'DEMO03: Falla mecánica');
  actividad.run(fecha(-3) + ' 17:40:00', 'paula.mena', 'Registró incidente', 'DEMO05: Choque / siniestro');
  actividad.run(fecha(-1) + ' 11:05:00', 'rocio.lagos', 'Definió su contraseña con un enlace de administración', null);
  const copia = { db, ip, uso: Date.now(), tokens: new Set() };
  copias.add(copia);
  return copia;
}

// Entra con un perfil. Si el visitante ya tiene una copia la conserva, salvo que pida reiniciarla.
function entrar(req, { perfil = 'editor', reiniciar = false } = {}, ip, abrir) {
  if (typeof perfil !== 'string' || !Object.hasOwn(PERFILES, perfil)) throw Object.assign(new Error('Elija un perfil: Administrador, Operador o Consulta.'), { status: 400 });
  let copia = copiaDe(req);
  if (copia && reiniciar === true) { cerrarCopia(copia); copia = null; }
  if (copia) {
    const anterior = auth.tokenDe(req);
    auth.cerrarSesion(copia.db, req);
    copia.tokens.delete(anterior);
    porToken.delete(anterior);
  } else copia = crearCopia(ip, abrir);
  const usuario = asegurarPerfil(copia.db, perfil);
  const cookie = auth.crearSesion(copia.db, usuario.id);
  vincular(copia, cookie);
  auth.log(copia.db, usuario, 'Entró a la demostración', auth.ROLES[perfil]);
  return cookie;
}

const enCopia = () => !!contexto.getStore();
const esPerfil = (usuario) => Object.values(PERFILES).some(([nombre]) => nombre === usuario);
const llena = () => enCopia() && contexto.getStore().db.prepare('PRAGMA page_count').get().page_count > PAGINAS_AVISO;

// Las versiones anteriores creaban una cuenta «invitado» compartida en la base del archivo.
function retirarInvitadoCompartido(db) {
  if (!activo) return;
  const u = db.prepare("SELECT id FROM usuarios WHERE usuario = 'invitado' AND nombre = 'Invitado de la demo' AND activo = 1").get();
  if (!u) return;
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(u.id);
  db.prepare('UPDATE usuarios SET activo = 0 WHERE id = ?').run(u.id);
}

module.exports = { activo, contexto, enrutar, copiaDe, cerrarCopia, vincular, entrar, enCopia, esPerfil, llena, retirarInvitadoCompartido, sembrar };
