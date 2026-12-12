// Modo demostración para el portafolio (FLOTA_DEMO=1).
// - Siembra una flota ficticia si la base está vacía: patentes DEMO, personas
//   y montos inventados. Con SQLite dentro del contenedor, todo vuelve a este
//   estado cada vez que la app se apaga por inactividad.
// - Crea la cuenta «invitado» con rol Operador y habilita «Entrar como
//   invitado» sin contraseña ni correo.
// Nunca se activa por defecto: sin FLOTA_DEMO=1 la app funciona como siempre.

const crypto = require('node:crypto');

const activo = process.env.FLOTA_DEMO === '1';
const USUARIO = 'invitado';

const hoy = () => new Date();
const fecha = (dias) => {
  const d = hoy();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

const CONDUCTORES = [
  ['Camila Rojas', 'B', 210], ['Diego Fuentes', 'A4', 95], ['Valentina Soto', 'B', 400],
  ['Matías Herrera', 'A2', 18], ['Fernanda Muñoz', 'B', 700], ['Joaquín Castro', 'A5', 60],
  ['Antonia Silva', 'B', 330], ['Tomás Reyes', 'A4', 150],
];
// patente, marca, modelo, año, tipo, combustible, sede, estado, km, propiedad, conductor (índice)
const VEHICULOS = [
  ['DEMO01', 'Toyota', 'Hilux', 2022, 'Camioneta', 'Diésel', 'Rancagua', 'Activo', 48210, 'Propio', 0],
  ['DEMO02', 'Peugeot', 'Partner', 2021, 'Furgón', 'Diésel', 'Rancagua', 'Activo', 73550, 'Leasing', 1],
  ['DEMO03', 'Hyundai', 'Porter', 2020, 'Camión', 'Diésel', 'Santiago', 'En taller', 121400, 'Propio', 5],
  ['DEMO04', 'Chevrolet', 'Sail', 2023, 'Auto', 'Gasolina', 'Santiago', 'Activo', 22140, 'Arrendado', 2],
  ['DEMO05', 'Nissan', 'Navara', 2021, 'Camioneta', 'Diésel', 'Talca', 'Activo', 89320, 'Propio', 7],
  ['DEMO06', 'Renault', 'Kangoo', 2024, 'Furgón', 'Eléctrico', 'Santiago', 'Activo', 9870, 'Leasing', 4],
  ['DEMO07', 'Toyota', 'Corolla Cross', 2023, 'Auto', 'Híbrido', 'Rancagua', 'Activo', 31200, 'Propio', 6],
  ['DEMO08', 'Mitsubishi', 'L200', 2019, 'Camioneta', 'Diésel', 'Talca', 'Activo', 142800, 'Propio', 3],
  ['DEMO09', 'Ford', 'Transit', 2022, 'Furgón', 'Diésel', 'Santiago', 'Activo', 65400, 'Arrendado', null],
  ['DEMO10', 'Honda', 'XR150', 2022, 'Moto', 'Gasolina', 'Rancagua', 'Inactivo', 18750, 'Propio', null],
];

function sembrar(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM vehiculos').get().n > 0) return false;
  const insConductor = db.prepare('INSERT INTO conductores (nombre, licencia_clase, venc_licencia, sede, activo) VALUES (?, ?, ?, ?, 1)');
  const idsConductor = CONDUCTORES.map(([nombre, clase, dias], i) =>
    insConductor.run(nombre, clase, fecha(dias), ['Rancagua', 'Santiago', 'Talca'][i % 3]).lastInsertRowid);
  const insVehiculo = db.prepare(`INSERT INTO vehiculos
    (patente, marca, modelo, anio, tipo, combustible, sede, estado, km_actual, propiedad, conductor_id,
     venc_permiso, venc_soap, venc_revision, venc_seguro, intervalo_km, km_ult_servicio, fecha_ult_servicio, rendimiento_ref)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insLectura = db.prepare('INSERT INTO lecturas_km (vehiculo_id, fecha, km) VALUES (?, ?, ?)');
  const insGasto = db.prepare('INSERT INTO gastos (vehiculo_id, fecha, categoria, monto, litros, km, proveedor, descripcion, preventivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const insIncidente = db.prepare('INSERT INTO incidentes (vehiculo_id, conductor_id, fecha, tipo, descripcion, costo, estado) VALUES (?, ?, ?, ?, ?, ?, ?)');
  // Pseudoaleatorio con semilla fija: la demo siempre se ve igual.
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);

  db.exec('BEGIN');
  try {
    VEHICULOS.forEach(([pat, marca, modelo, anio, tipo, comb, sede, estado, km, prop, cond], i) => {
      // Algunos documentos vencen pronto o ya vencieron, para que se vean las alertas.
      const desfase = [-12, 9, 25, 140, 60, 300, 18, 4, 210, 90][i];
      const id = insVehiculo.run(pat, marca, modelo, anio, tipo, comb, sede, estado, km, prop,
        cond === null ? null : idsConductor[cond], fecha(desfase), fecha(desfase + 35), fecha(desfase + 70), fecha(desfase + 120),
        tipo === 'Moto' ? 5000 : 10000, km - Math.round(4000 + azar() * 7000), fecha(-Math.round(40 + azar() * 160)),
        tipo === 'Camión' ? 7.5 : tipo === 'Moto' ? 32 : 11).lastInsertRowid;
      for (let m = 5; m >= 0; m--) {
        const kmMes = km - m * Math.round(1800 + azar() * 1500);
        insLectura.run(id, fecha(-m * 30), kmMes);
        if (estado === 'Inactivo' && m < 3) continue;
        if (comb !== 'Eléctrico') {
          const litros = Math.round((40 + azar() * 50) * 10) / 10;
          insGasto.run(id, fecha(-m * 30 - 3), 'Combustible', Math.round(litros * (comb === 'Diésel' ? 1090 : 1240)), litros, kmMes, 'Estación de servicio', null, 0);
        }
      }
      insGasto.run(id, fecha(-75), 'Mantenimiento', Math.round(90000 + azar() * 160000), null, km - 6000, 'Taller ficticio', 'Servicio de 10.000 km', 1);
      if (i % 3 === 0) insGasto.run(id, fecha(-20), 'Neumáticos', Math.round(180000 + azar() * 120000), null, km - 1500, 'Neumáticos del Sur (ficticio)', 'Cambio de 4 neumáticos', 0);
      if (i % 4 === 1) insGasto.run(id, fecha(-48), 'Reparaciones', Math.round(60000 + azar() * 300000), null, km - 3000, 'Taller ficticio', 'Frenos y suspensión', 0);
      insGasto.run(id, fecha(-110), 'Seguros y permisos', Math.round(70000 + azar() * 90000), null, null, 'Municipalidad (ficticio)', 'Permiso de circulación', 0);
    });
    const v = (pat) => db.prepare('SELECT id, conductor_id FROM vehiculos WHERE patente = ?').get(pat);
    const inc = [
      ['DEMO03', -6, 'Falla mecánica', 'Pérdida de potencia en subida; quedó en taller.', 420000, 'Abierto'],
      ['DEMO08', -32, 'Multa / infracción', 'Exceso de velocidad (ficticio).', 106000, 'Cerrado'],
      ['DEMO02', -15, 'Pinchazo / neumático', 'Neumático trasero dañado en ruta.', 45000, 'Cerrado'],
      ['DEMO05', -3, 'Choque / siniestro', 'Golpe leve en estacionamiento, sin lesionados.', 280000, 'Abierto'],
    ];
    for (const [pat, dias, tipo, desc, costo, est] of inc) {
      const x = v(pat);
      insIncidente.run(x.id, x.conductor_id, fecha(dias), tipo, desc, costo, est);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}

// Cuenta «invitado» (Operador) con contraseña aleatoria que nadie conoce: solo
// se entra con el botón de invitado.
function asegurarInvitado(db, auth) {
  const existe = db.prepare('SELECT id FROM usuarios WHERE usuario = ?').get(USUARIO);
  if (existe) return existe.id;
  const clave = crypto.randomBytes(24).toString('base64url');
  return db.prepare(`INSERT INTO usuarios (usuario, nombre, rol, password_hash, activo, alta_manual, email_verificado)
    VALUES (?, 'Invitado de la demo', 'editor', ?, 1, 1, 0)`).run(USUARIO, auth.hashPassword(clave)).lastInsertRowid;
}

function preparar(db, auth) {
  if (!activo) return;
  const sembrado = sembrar(db);
  asegurarInvitado(db, auth);
  if (sembrado) console.log('Modo demostración: flota ficticia sembrada.');
}

module.exports = { activo, preparar, USUARIO };
