// Datos ficticios de la muestra de portafolio (RENTACAR_DEMO=1).
// Ningún nombre, patente, RUT, monto o correo corresponde a una persona o empresa real.
// Las fechas se calculan desde el día en curso para que siempre haya operaciones vigentes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const auth = require('./auth');
const market = require('./market');
const companies = require('./companies');

const DIA = 86_400_000, HORA = 3_600_000;
const reloj = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' });
const hoy = () => reloj.format(new Date());
const fecha = (dias) => new Date(Date.parse(hoy() + 'T12:00:00Z') + dias * DIA).toISOString().slice(0, 10);
// Identificadores con el mismo formato que genera la aplicación, pero siempre iguales.
const clave = (prefijo, n) => prefijo + createHash('sha256').update('muestra-' + prefijo + n).digest('hex').slice(0, 24);

// Cuentas que se muestran en la pantalla de acceso. Las claves son públicas a propósito.
const CUENTAS = [
  { usuario: 'administrador', clave: 'Admin-Rentacar-2026', nombre: 'Administración de muestra', rol: 'admin', email: 'administrador@rentacar.example',
    detalle: 'Panel completo: catálogo, cotizaciones, pedidos, entregas, flota, soporte y usuarios.' },
  { usuario: 'cliente', clave: 'Cliente-Rentacar-2026', nombre: 'Camila Rojas', rol: 'lector', email: 'camila.rojas@rentacar.example', telefono: '+56900000001',
    detalle: 'Clienta con cotizaciones, un arriendo en curso y comprobantes.' },
  { usuario: 'cliente.nuevo', clave: 'Nuevo-Rentacar-2026', nombre: 'Matías Herrera', rol: 'lector', email: 'matias.herrera@rentacar.example', telefono: '+56900000002',
    detalle: 'Cuenta sin historial, como la de quien recién se registra.' },
];
let hashes;

const V = (id, foto, marca, modelo, anio, categoria, transmision, combustible, asientos, tarifa, precio, garantia, kilometros, empresa, descripcion, interno) =>
  ({ id, foto, marca, modelo, anio, categoria, transmision, combustible, asientos, tarifa, precio, garantia, kilometros, empresa, descripcion, ...interno });
// interno: km, kmMes (recorrido mensual), servicio (km desde la última mantención), rinde (km/l esperado),
// real (rendimiento real frente al esperado), docs (días hasta el primer vencimiento), cond (conductor), sinUso (días sin registros).
const FLOTA = [
  V('xc90', 'xc90', 'Volvo', 'XC90 2.0', 2021, 'Lujo', 'Automática', 'Bencina', 7, 239900, 0, 1500000, 200, 1, 'SUV de lujo de siete asientos con interior de cuero, techo panorámico y climatizador por zonas.',
    { arrendado: true, tipo: 'Auto', km: 58900, kmMes: 900, servicio: 3100, rinde: 8, docs: 150, cond: 5, prop: 'Leasing' }),
  V('santafe', 'santafe', 'Hyundai', 'Santa Fe 2.5', 2019, 'SUV', 'Automática', 'Bencina', 7, 104900, 0, 800000, 250, 0, 'SUV de tres corridas de asientos con maletero amplio para viajes largos.',
    { tipo: 'Auto', km: 142800, kmMes: 1300, servicio: 7200, rinde: 8.5, real: 0.72, docs: 120, cond: 3, prop: 'Propio', valor: 13900000 }),
  V('cherokee', 'cherokee', 'Jeep', 'Grand Cherokee 3.6', 2022, 'SUV', 'Automática', 'Bencina', 5, 169900, 0, 1500000, 200, 1, 'SUV grande con tracción integral, control de crucero y cámara de retroceso.',
    { tipo: 'Auto', km: 61200, kmMes: 1000, servicio: 4100, rinde: 8, docs: 210, cond: 5, prop: 'Propio', valor: 42900000 }),
  V('outlander', 'outlander', 'Mitsubishi', 'Outlander 2.4', 2021, 'SUV', 'Automática', 'Bencina', 7, 88900, 0, 700000, 300, 0, 'SUV de siete asientos, pensado para familias y grupos.',
    { tipo: 'Auto', km: 84350, kmMes: 1500, servicio: 9400, rinde: 9, docs: 9, cond: 1, prop: 'Propio', valor: 19900000 }),
  V('crv', 'crv', 'Honda', 'CR-V 1.5', 2020, 'SUV', 'Automática', 'Bencina', 5, 82900, 17490000, 600000, 250, 1, 'SUV cómodo para ciudad y carretera, con climatizador bizona y sensores de estacionamiento.',
    { tipo: 'Auto', km: 98700, kmMes: 1100, servicio: 5200, rinde: 11, docs: 75, cond: 2, prop: 'Propio', valor: 12500000 }),
  V('carnival', 'carnival', 'Kia', 'Carnival 2.2', 2020, 'Van de pasajeros', 'Automática', 'Diésel', 8, 109900, 18990000, 250000, 300, 0, 'Van de ocho asientos con puertas laterales corredizas y espacio para maletas.',
    { tipo: 'Furgón', km: 121400, kmMes: 2300, servicio: 10350, rinde: 11, docs: 60, cond: 7, prop: 'Propio', valor: 15900000 }),
  V('amarok', 'amarok', 'Volkswagen', 'Amarok 3.0 4x4', 2021, 'Camioneta', 'Automática', 'Diésel', 5, 98900, 0, 700000, 250, 1, 'Camioneta doble cabina con tracción 4x4 y enganche para remolque.',
    { tipo: 'Camioneta', km: 73550, kmMes: 1600, servicio: 2500, rinde: 7.5, docs: 44, cond: 4, prop: 'Leasing' }),
  V('forester', 'forester', 'Subaru', 'Forester 2.5', 2022, 'SUV', 'Automática', 'Bencina', 5, 84900, 0, 800000, 250, 0, 'SUV con tracción integral para ciudad, montaña y ripio.',
    { tipo: 'Auto', km: 69300, kmMes: 1200, servicio: 6100, rinde: 9.5, docs: 180, cond: 6, prop: 'Propio', valor: 21500000 }),
  V('l200', 'l200', 'Mitsubishi', 'L200 2.4 4x4', 2022, 'Camioneta', 'Automática', 'Diésel', 5, 78900, 0, 450000, 300, 0, 'Camioneta doble cabina 4x4 para trabajo y rutas de cordillera.',
    { tipo: 'Camioneta', km: 89320, kmMes: 2100, servicio: 4200, rinde: 11, docs: 95, cond: 0, prop: 'Propio', valor: 16800000 }),
  V('spacetourer', 'spacetourer', 'Citroën', 'SpaceTourer 2.0', 2021, 'Van de pasajeros', 'Automática', 'Diésel', 8, 96900, 0, 250000, 300, 1, 'Van de ocho asientos para traslados de grupos, con buen rendimiento.',
    { tipo: 'Furgón', km: 134900, kmMes: 1900, servicio: 3600, rinde: 12, docs: -12, cond: 7, prop: 'Arrendado' }),
  V('t60', 't60', 'Maxus', 'T60 2.8', 2020, 'Camioneta', 'Manual', 'Diésel', 5, 61900, 0, 350000, 300, 1, 'Camioneta doble cabina, cómoda para uso mixto.',
    { tipo: 'Camioneta', estado: 'En taller', km: 104200, kmMes: 1700, servicio: 6100, rinde: 11.5, docs: 130, cond: 8, prop: 'Propio', valor: 9900000, sinUso: 6 }),
  V('niro', 'niro', 'Kia', 'Niro 1.6 híbrido', 2022, 'Crossover', 'Automática', 'Híbrido', 5, 68900, 0, 350000, 300, 0, 'Crossover híbrido con pantalla táctil, conexión para celular y sensores de estacionamiento.',
    { tipo: 'Auto', km: 31200, kmMes: 1100, servicio: 3100, rinde: 19, docs: 300, cond: 2, prop: 'Leasing' }),
  V('xtrail', 'xtrail', 'Nissan', 'X-Trail 2.5 4x4', 2019, 'SUV', 'Automática', 'Bencina', 5, 76900, 15990000, 500000, 300, 0, 'SUV familiar con tracción 4x4, control de crucero y cámara de retroceso.',
    { tipo: 'Auto', km: 76400, kmMes: 1400, servicio: 2100, rinde: 11.5, docs: 220, cond: 0, prop: 'Propio', valor: 15200000 }),
  V('i20', 'i20', 'Hyundai', 'i20 1.4', 2021, 'Hatchback', 'Automática', 'Bencina', 5, 42900, 9990000, 300000, 300, 1, 'Hatchback cómodo y ágil para el día a día, con climatizador y control de crucero.',
    { tipo: 'Auto', km: 52140, kmMes: 1000, servicio: 1900, rinde: 14, docs: 28, cond: null, prop: 'Propio', valor: 11800000, sinUso: 52 }),
  V('c3', 'c3', 'Citroën', 'C3 1.2', 2019, 'Hatchback', 'Manual', 'Bencina', 5, 36900, 0, 200000, 300, 0, 'Hatchback económico y fácil de estacionar, ideal para moverse por Santiago.',
    { tipo: 'Auto', km: 158900, kmMes: 800, servicio: 2600, rinde: 15, docs: 90, cond: 1, prop: 'Propio', valor: 5900000 }),
  V('baleno', null, 'Suzuki', 'Baleno 1.4', 2018, 'Hatchback', 'Manual', 'Bencina', 5, 0, 7290000, 0, 0, 0, 'Hatchback urbano de un dueño, con mantenciones al día.', { vendido: true }),
  V('mobi', null, 'Fiat', 'Mobi 1.0', 2021, 'Citycar', 'Manual', 'Bencina', 5, 25900, 0, 200000, 250, 1, 'Citycar de bajo consumo. Publicación en preparación.', { borrador: true }),
];

// nombre, licencia, días hasta su vencimiento, sede
const CONDUCTORES = [
  ['Diego Fuentes', 'B', 210, 'Macul'], ['Valentina Soto', 'B', 400, 'Macul'], ['Fernanda Muñoz', 'B', 18, 'Providencia'],
  ['Joaquín Castro', 'A2', 95, 'Macul'], ['Antonia Silva', 'A4', 330, 'Maipú'], ['Tomás Reyes', 'A2', 700, 'Las Condes'],
  ['Ignacia Bravo', 'B', 510, 'Providencia'], ['Benjamín Vega', 'A4', -5, 'Maipú'], ['Sofía Paredes', 'B', 60, 'Maipú'],
];

const insertar = (db, tabla, datos) => {
  const cols = Object.keys(datos);
  return Number(db.prepare(`INSERT INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...Object.values(datos)).lastInsertRowid);
};

function usuarios(db) {
  hashes ??= CUENTAS.map((c) => auth.hashPassword(c.clave));
  const ids = {};
  const crear = (usuario, nombre, rol, email, password_hash, extra = {}) =>
    (ids[usuario] = insertar(db, 'usuarios', { usuario, nombre, rol, email, password_hash, email_verificado: 1, activo: 1, ultimo_acceso: fecha(-3) + ' 10:20:00', ...extra }));
  CUENTAS.forEach((c, i) => crear(c.usuario, c.nombre, c.rol, c.email, hashes[i]));
  // Cuentas de relleno para las pantallas de usuarios y pedidos: su clave no se puede verificar.
  crear('paula.mena', 'Paula Mena', 'admin', 'paula.mena@rentacar.example', 'sin-acceso');
  crear('diego.fuentes', 'Diego Fuentes', 'lector', 'diego.fuentes@rentacar.example', 'sin-acceso');
  crear('valentina.soto', 'Valentina Soto', 'lector', 'valentina.soto@rentacar.example', 'sin-acceso');
  crear('ignacio.vera', 'Ignacio Vera', 'lector', 'ignacio.vera@rentacar.example', 'sin-acceso', { activo: 0 });
  crear('rocio.lagos', 'Rocío Lagos', 'lector', 'rocio.lagos@rentacar.example', 'sin-acceso', { registro_pendiente: 1, ultimo_acceso: null });
  return ids;
}

function catalogo(db, admin) {
  const empresas = [['Flota Ejemplo Uno SpA', '88.888.888-8', 'uno'], ['Flota Ejemplo Dos SpA', '99.999.999-9', 'dos']].map(([razon_social, rut, x]) =>
    companies.save(db, admin, { razon_social, rut, email: `flota.${x}@rentacar.example`, telefono: '+56 2 0000 0000', direccion: 'Dirección de ejemplo 123, Macul' }).id);
  const fichas = {};
  FLOTA.forEach((v, i) => {
    const patente = 'DEMO' + String(i + 1).padStart(2, '0');
    const ficha = market.saveListing(db, admin, {
      marca: v.marca, modelo: v.modelo, anio: v.anio, categoria: v.categoria, comuna: 'Macul', transmision: v.transmision, combustible: v.combustible,
      asientos: v.asientos, descripcion: v.descripcion, patente, empresa_id: empresas[v.empresa], renta: v.tarifa > 0, venta: v.precio > 0, arrendado: !!v.arrendado,
      tarifa: v.tarifa, precio: v.precio, garantia: v.garantia, kilometros: v.kilometros, publicado: !v.borrador, foto_referencial: true,
      foto_credito: v.foto ? 'Ilustración generada; no representa una unidad real.' : '',
    });
    if (v.foto) market.savePhoto(db, admin, ficha.id, fs.readFileSync(path.join(__dirname, 'demo-flota', v.foto + '.jpg')));
    fichas[v.id] = { ...v, ...ficha, patente, empresa_id: empresas[v.empresa] };
  });
  return fichas;
}

function operaciones(db, ids, fichas) {
  const ahora = Date.now();
  const personas = {
    cliente: ['Camila Rojas', 'camila.rojas@rentacar.example', '+56900000001'],
    'diego.fuentes': ['Diego Fuentes', 'diego.fuentes@rentacar.example', '+56900000003'],
    'valentina.soto': ['Valentina Soto', 'valentina.soto@rentacar.example', '+56900000004'],
  };
  let n = 0;
  // Crea la cadena completa, igual que la aplicación: solicitud, oferta, aviso, pedido, pago y entrega.
  function operacion({ quien, auto, tipo = 'arriendo', desde, dias = 1, hace, domicilio, estado, proveedor = 'mercadopago', entrega = 'pendiente', aviso = 'enviada' }) {
    n++;
    const v = fichas[auto], [nombre, correo, telefono] = personas[quien], vendedor_id = ids.administrador, cliente_id = ids[quien];
    const creado = ahora - hace * DIA - n * 7 * 60_000;
    const renta = tipo === 'arriendo';
    const inicio = renta ? fecha(desde) : '', fin = renta ? fecha(desde + dias) : '';
    const [comuna, calle, numero] = domicilio || ['Macul', '', ''];
    const cargo_entrega = domicilio ? 50_000 : 0, tipo_entrega = domicilio ? 'entrega_domicilio' : 'retiro_sucursal';
    const unitario = renta ? v.tarifa : v.precio, total = unitario * (renta ? dias : 1) + cargo_entrega, garantia = renta ? v.garantia : 0;
    const solicitud = clave('SA-', n), oferta = clave('OF-', n), pedido = clave('CF-', n), vehiculo = v.marca + ' ' + v.modelo, vence = creado + 48 * HORA;
    insertar(db, 'solicitudes_arriendo', { id: solicitud, publicacion_id: v.id, cliente_id, vendedor_id, vehiculo, nombre, correo, telefono, comuna, desde: inicio, hasta: fin,
      creado, tipo, empresa_id: v.empresa_id, tipo_entrega, cotizacion_total: total, cotizacion_vence: vence, cotizacion_version: 1 });
    insertar(db, 'ofertas_mercado', { id: oferta, solicitud_id: solicitud, version: 1, publicacion_id: v.id, tipo, comuna, desde: inicio, hasta: fin, tipo_entrega,
      total, extras: '', extras_total: 0, garantia, vence, emitida: creado });
    insertar(db, 'cotizaciones_invitado', { folio: solicitud, version: 1, calle, numero, cargo_entrega, cuenta_id: cliente_id, utilizada: estado ? creado + 20 * 60_000 : null });
    const avisar = (tipoAviso, version, enviado) => insertar(db, 'notificaciones_mercado', { folio: solicitud, tipo: tipoAviso, version, estado: aviso, intentos: aviso === 'fallida' ? 4 : 1,
      enviado: aviso === 'fallida' ? null : enviado, causa: aviso === 'fallida' ? 'ENVIO_RECHAZADO' : null });
    avisar('cotizacion', 1, creado + 5000);
    if (!estado) return;
    const inicioPago = creado + 21 * 60_000, pagado = creado + (estado === 'revision' ? 70 : 24) * 60_000;
    const cobrado = ['pagada', 'reembolsada', 'revision'].includes(estado), confirmado = ['pagada', 'reembolsada'].includes(estado);
    const referencia = cobrado ? 'DEMO-' + n : null;
    insertar(db, 'pedidos_mercado', { id: pedido, publicacion_id: v.id, vendedor_id, comprador_id: cliente_id, tipo, vehiculo, comuna, desde: renta ? inicio : null, hasta: renta ? fin : null,
      dias, unitario, total, garantia, estado, proveedor, checkout_inicio: inicioPago, referencia, folio: confirmado ? 'R-' + pedido.slice(3).toUpperCase() : null,
      creado: creado + 20 * 60_000, vence: creado + 50 * 60_000, pagado: cobrado ? pagado : null, entrega, oferta_id: oferta });
    db.prepare('UPDATE solicitudes_arriendo SET pedido_id=? WHERE id=?').run(pedido, solicitud);
    if (cobrado) insertar(db, 'eventos_pago_mercado', { proveedor, referencia, estado: 'approved', pedido_id: pedido, fecha: pagado });
    if (confirmado) avisar('pago_confirmado', 0, pagado + 4000);
    if (estado === 'reembolsada') insertar(db, 'casos_pagos_mercado', { pedido_id: pedido, proveedor, transaccion: referencia, motivo: 'reembolso', creado: pagado + DIA,
      resuelto: pagado + 2 * DIA, responsable_id: vendedor_id, resolucion: 'reembolso_gestionado' });
    if (estado === 'revision') insertar(db, 'casos_pagos_mercado', { pedido_id: pedido, proveedor, transaccion: referencia, motivo: 'pago_vencido', creado: pagado });
  }

  operacion({ quien: 'cliente', auto: 'c3', desde: -24, dias: 4, hace: 27, estado: 'pagada', entrega: 'devuelto' });
  operacion({ quien: 'cliente', auto: 'xtrail', desde: -2, dias: 5, hace: 4, estado: 'pagada', entrega: 'entregado' });
  operacion({ quien: 'cliente', auto: 'cherokee', desde: 6, dias: 3, hace: 1.2, estado: 'pagada', proveedor: 'flow', domicilio: ['Las Condes', 'Calle de Ejemplo', '456'] });
  operacion({ quien: 'cliente', auto: 'forester', desde: 14, dias: 3, hace: 0.1 });
  operacion({ quien: 'cliente', auto: 'i20', desde: 1, dias: 2, hace: 6 });
  operacion({ quien: 'diego.fuentes', auto: 'spacetourer', desde: 0, dias: 2, hace: 1.5, estado: 'pagada', proveedor: 'flow' });
  operacion({ quien: 'valentina.soto', auto: 'l200', desde: -5, dias: 5, hace: 7, estado: 'pagada', entrega: 'entregado', domicilio: ['Providencia', 'Avenida de Muestra', '789'] });
  operacion({ quien: 'diego.fuentes', auto: 'i20', desde: -8, dias: 3, hace: 10, estado: 'rechazada' });
  operacion({ quien: 'valentina.soto', auto: 'baleno', tipo: 'venta', hace: 32, estado: 'pagada', entrega: 'entregado' });
  operacion({ quien: 'valentina.soto', auto: 'santafe', desde: 9, dias: 2, hace: 0.8, estado: 'revision' });
  operacion({ quien: 'diego.fuentes', auto: 'outlander', desde: -14, dias: 2, hace: 18, estado: 'reembolsada', entrega: 'devuelto' });
  operacion({ quien: 'valentina.soto', auto: 'niro', desde: 4, dias: 4, hace: 0.3, aviso: 'fallida' });
  operacion({ quien: 'diego.fuentes', auto: 'amarok', desde: 11, dias: 2, hace: 0.2 });
  operacion({ quien: 'diego.fuentes', auto: 'crv', tipo: 'venta', hace: 0.5 });
}

function soporte(db, ids) {
  const iso = (dias) => new Date(Date.now() - dias * DIA).toISOString();
  const caso = (dias, tipo, origen, detalle, prioridad, autor, cliente = null, gestion = []) => {
    const id = insertar(db, 'soporte_casos', { cliente, tipo, origen, detalle, fecha: iso(dias), prioridad, autor });
    for (const [d, estado, responsable, nota] of gestion) insertar(db, 'soporte_historial', { caso: 'RC-' + id, fecha: iso(d), autor: 'paula.mena', estado, prioridad, responsable, nota });
  };
  caso(12, 'quejas', 'Atención telefónica', 'Un cliente pidió ampliar en un día la devolución del vehículo.', 'baja', 'paula.mena', null,
    [[11.5, 'en_revision', 'paula.mena', 'Se revisó la disponibilidad de la unidad.'], [11, 'cerrado', 'paula.mena', 'Se acordó la nueva fecha con el cliente.']]);
  caso(2, 'quejas', 'Cliente #' + ids.cliente, 'El vehículo se entregó con medio estanque. Quiero que quede registrado para la devolución.', 'media', 'Cliente #' + ids.cliente, ids.cliente,
    [[1.6, 'en_revision', 'administrador', 'Se confirmó el nivel de combustible con la ficha de entrega.']]);
  caso(0.4, 'cotizaciones', 'Sucursal Macul', 'Consulta por convenio de arriendo mensual para tres vans.', 'media', 'administrador');
}

function inventario(db, fichas) {
  // Pseudoaleatorio con semilla fija: la muestra siempre se ve igual.
  let semilla = 7;
  const azar = (min, max) => min + ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * (max - min);
  const pesos = (min, max) => Math.round(azar(min, max) / 100) * 100;
  const conductores = CONDUCTORES.map(([nombre, licencia_clase, dias, sede], i) => insertar(db, 'conductores', {
    nombre, licencia_clase, venc_licencia: fecha(dias), sede, telefono: '+56 9 0000 00' + String(i + 1).padStart(2, '0'), email: `conductor${i + 1}@rentacar.example`,
  }));
  const vehiculos = {};
  Object.entries(fichas).filter(([, v]) => v.km).forEach(([auto, v], i) => {
    const sinUso = v.sinUso || 0, diasServicio = sinUso + Math.round((v.servicio / v.kmMes) * 30);
    const conductor_id = v.cond === null ? null : conductores[v.cond];
    const id = insertar(db, 'vehiculos', {
      patente: v.patente, marca: v.marca, modelo: v.modelo, anio: v.anio, tipo: v.tipo, combustible: v.combustible === 'Bencina' ? 'Gasolina' : v.combustible,
      sede: v.cond === null ? 'Macul' : CONDUCTORES[v.cond][3], area: 'Arriendo', estado: v.estado || 'Activo', km_actual: v.km, propiedad: v.prop, conductor_id, valor_compra: v.valor || null,
      venc_permiso: fecha(v.docs), venc_soap: fecha(v.docs + 35), venc_revision: fecha(v.docs + 70), venc_seguro: fecha(v.docs + 120),
      intervalo_km: 10000, intervalo_meses: 6, km_ult_servicio: v.km - v.servicio, prox_servicio_km: v.km - v.servicio + 10000,
      fecha_ult_servicio: fecha(-diasServicio), rendimiento_ref: v.rinde,
    });
    vehiculos[auto] = { id, conductor_id };
    const gasto = (dias, categoria, monto, extra = {}) => insertar(db, 'gastos', { vehiculo_id: id, fecha: fecha(-dias), categoria, monto, ...extra });
    // Una carga cada diez días. Se retrocede desde el km actual: el odómetro nunca baja.
    const precio = v.combustible === 'Diésel' ? 1090 : 1240;
    let km = v.km;
    for (let dias = sinUso; dias < 350; dias += 10) {
      insertar(db, 'lecturas_km', { vehiculo_id: id, fecha: fecha(-dias), km });
      const recorrido = Math.round((v.kmMes / 3) * azar(0.88, 1.12));
      const litros = Math.round((recorrido / (v.rinde * (v.real || 1) * azar(0.95, 1.07))) * 10) / 10;
      gasto(dias, 'Combustible', Math.round(litros * precio), { litros, km, proveedor: 'Estación de servicio (ficticia)' });
      km -= recorrido;
    }
    gasto(diasServicio, 'Mantenimiento', pesos(90000, 250000), { km: v.km - v.servicio, proveedor: 'Taller de ejemplo', descripcion: 'Mantención de los 10.000 km', preventivo: 1 });
    if (i % 3 === 0) gasto(100 + i * 9, 'Neumáticos', pesos(220000, 380000), { proveedor: 'Neumáticos de ejemplo', descripcion: 'Cambio de cuatro neumáticos' });
    if (i % 4 === 1) gasto(48 + i * 6, 'Reparaciones', pesos(80000, 360000), { proveedor: 'Taller de ejemplo', descripcion: 'Frenos y suspensión' });
    gasto(200 + i * 5, 'Seguros y permisos', pesos(70000, 160000), { proveedor: 'Municipalidad (ficticia)', descripcion: 'Permiso de circulación' });
  });
  for (const [auto, dias, tipo, descripcion, costo, cierre] of [
    ['t60', 6, 'Falla mecánica', 'Pérdida de potencia en subida. Quedó en taller.', 420000, null],
    ['outlander', 3, 'Choque / siniestro', 'Golpe leve en estacionamiento, sin lesionados.', 280000, null],
    ['carnival', 15, 'Pinchazo / neumático', 'Neumático trasero dañado en ruta.', 45000, 14],
    ['santafe', 62, 'Multa / infracción', 'Exceso de velocidad (caso ficticio).', 106000, 40],
    ['l200', 121, 'Robo o daño', 'Espejo derecho roto en la vía pública.', 78000, 110],
  ]) insertar(db, 'incidentes', { vehiculo_id: vehiculos[auto].id, conductor_id: vehiculos[auto].conductor_id, fecha: fecha(-dias), tipo, descripcion, costo,
    estado: cierre === null ? 'Abierto' : 'Cerrado', fecha_cierre: cierre === null ? null : fecha(-cierre) });
}

function sembrar(db) {
  const ids = usuarios(db);
  const admin = { id: ids.administrador, usuario: 'administrador', rol: 'admin' };
  const fichas = catalogo(db, admin); // usa sus propias transacciones
  db.exec('BEGIN');
  try {
    operaciones(db, ids, fichas);
    soporte(db, ids);
    inventario(db, fichas);
    db.exec('DELETE FROM actividad');
    for (const [dias, hora, usuario, accion, detalle] of [
      [-6, '09:12', 'paula.mena', 'Registró incidente', 'DEMO11: Falla mecánica'], [-3, '17:40', 'administrador', 'Registró incidente', 'DEMO04: Choque / siniestro'],
      [-2, '10:05', 'administrador', 'Registró entrega del vehículo', 'Nissan X-Trail 2.5 4x4'], [-1, '11:30', 'paula.mena', 'Editó publicación comercial', 'i20 1.4'],
    ]) insertar(db, 'actividad', { fecha: `${fecha(dias)} ${hora}:00`, usuario_id: ids[usuario], usuario, accion, detalle });
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

module.exports = { CUENTAS, sembrar, hoy };
