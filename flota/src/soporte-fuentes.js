'use strict';

const market = require('./market');
const { validEmail } = require('./config');
const { gateways } = require('./market-payments');

const avisos = {
  solicitud_cliente: 'Solicitud al cliente', solicitud_empresa: 'Solicitud a la empresa',
  cotizacion: 'Cotización', pago_confirmado: 'Confirmación del pago'
};
const motivos = {
  inicio_incierto: 'Inicio del pago sin confirmar', plazo_sin_confirmar: 'Plazo agotado sin confirmación',
  pago_vencido: 'Pago recibido fuera de plazo', reembolso_parcial: 'Reembolso parcial',
  reembolso: 'Reembolso', contracargo: 'Contracargo', referencia_compartida: 'Referencia duplicada',
  importe_o_moneda: 'Monto o moneda diferente a la oferta', pago_adicional: 'Segundo pago',
  unidad_no_disponible: 'Vehículo ocupado al recibir el pago', pedido_no_confirmable: 'Pedido no confirmable'
};
const cierres = { sin_cobro: 'Sin cobro', conciliado: 'Conciliado', reembolso_gestionado: 'Reembolso gestionado' };
const iso = ms => new Date(ms).toISOString();
const evento = (ms, nota, estado = 'abierto', autor = 'Sistema') => ({ fecha:iso(ms), autor, nota, estado });
const error = (status, mensaje) => Object.assign(new Error(mensaje), { status });
function verificar(user) {
  if (user?.rol !== 'admin') throw error(403,'Solo administración puede gestionar incidencias.');
}

function pagos(db, casos, ahora) {
  // El proceso de mercado registra las pasarelas vencidas cada minuto.
  const filas = db.prepare(`SELECT c.id,c.creado,c.motivo,c.proveedor,c.pedido_id,c.resuelto,
    c.responsable_id,c.resolucion,o.solicitud_id FROM casos_pagos_mercado c
    JOIN pedidos_mercado p ON p.id=c.pedido_id LEFT JOIN ofertas_mercado o ON o.id=p.oferta_id`).all();
  let cerrados = 0;
  for (const p of filas) {
    const detalle = motivos[p.motivo] || 'Validar la transacción';
    const historial = [evento(p.creado, detalle)];
    if (p.resuelto) {
      cerrados++;
      historial.push(evento(p.resuelto, cierres[p.resolucion] || 'Caso cerrado','cerrado','Administración #' + p.responsable_id));
    }
    casos.push({ id:'pago-' + p.id, tipo:'pagos', fecha:iso(p.creado),
      origen:(gateways[p.proveedor] || 'Pasarela') + ' · ' + p.pedido_id,
      detalle:detalle + (p.solicitud_id ? ' · ' + p.solicitud_id : ''), prioridad:'alta',
      estado:p.resuelto ? 'cerrado' : 'abierto', acciones:p.resuelto ? ['automatico'] : ['pago'], historial });
  }
  const r = db.prepare(`SELECT count(*) total,
    count(*) FILTER (WHERE estado='pagada') confirmados,
    count(*) FILTER (WHERE estado='pago_pendiente' AND vence>?) pendientes,
    count(*) FILTER (WHERE estado='rechazada') rechazados,
    count(*) FILTER (WHERE estado='reembolsada') reembolsados FROM pedidos_mercado`).get(ahora);
  return { Pedidos:r.total, Pagados:r.confirmados, 'Pagos en curso':r.pendientes, Rechazados:r.rechazados,
    Reembolsados:r.reembolsados, 'Casos por revisar':filas.length-cerrados, 'Casos cerrados':cerrados };
}

// No se comparan las ofertas con la tarifa actual del vehículo. El precio
// pactado incluye extras y despacho y puede sobrevivir un cambio de tarifa.
function cotizaciones(db, casos, ahora) {
  const resumen = { Solicitudes:0, 'Con pedido':0, Vigentes:0, 'Vencidas sin pedido':0, 'Sin oferta':0, 'Con inconsistencias':0 };
  const filas = db.prepare(`SELECT s.id,s.creado,s.correo,s.cotizacion_total,s.cotizacion_version,s.pedido_id,
    s.tipo,s.publicacion_id,s.desde,s.hasta,s.tipo_entrega,s.comuna,
    o.id oferta,o.emitida,o.vence,o.total,o.publicacion_id unidad,o.tipo modalidad,
    o.comuna zona,o.tipo_entrega entrega,o.desde inicio,o.hasta fin,p.total cobro,p.oferta_id vinculada,
    g.utilizada, g.folio invitado, length(trim(g.calle)) calle, length(trim(g.numero)) numero
    FROM solicitudes_arriendo s LEFT JOIN ofertas_mercado o
    ON o.solicitud_id=s.id AND o.version=s.cotizacion_version
    LEFT JOIN pedidos_mercado p ON p.id=s.pedido_id LEFT JOIN cotizaciones_invitado g ON g.folio=s.id`);
  for (const f of filas.iterate()) {
    resumen.Solicitudes++;
    const vencida = f.oferta && !f.pedido_id && f.vence <= ahora;
    if (f.pedido_id) resumen['Con pedido']++;
    else if (!f.oferta) resumen['Sin oferta']++;
    else if (vencida) resumen['Vencidas sin pedido']++;
    else resumen.Vigentes++;
    const fallos = [];
    if (!validEmail(f.correo)) fallos.push('Correo ausente o inválido');
    if (f.invitado && f.tipo_entrega === 'entrega_domicilio' && (!f.calle || !f.numero)) fallos.push('Dirección incompleta');
    if (!f.oferta) fallos.push('Solicitud sin oferta vinculada');
    else {
      if (f.total <= 0 || f.total !== f.cotizacion_total || (f.pedido_id && f.total !== f.cobro))
        fallos.push('Revisar el monto entre solicitud, oferta y pedido');
      if (f.unidad !== f.publicacion_id || f.modalidad !== f.tipo || f.zona !== f.comuna ||
          f.inicio !== f.desde || f.fin !== f.hasta || (f.pedido_id && f.vinculada !== f.oferta) ||
          (f.utilizada && !f.pedido_id)) fallos.push('Revisar la vinculación de la oferta');
    }
    if (!fallos.length && !vencida) continue;
    if (fallos.length) resumen['Con inconsistencias']++;
    const detalle = fallos.join(' · ') || 'Oferta vencida sin pedido';
    const historial = [evento(f.emitida || f.creado, f.oferta ? 'Oferta emitida' : 'Solicitud recibida')];
    if (vencida) historial.push(evento(f.vence,'Venció sin pedido'));
    casos.push({ id:'oferta-' + f.id + '-' + f.cotizacion_version, tipo:'cotizaciones',
      fecha:iso(vencida ? f.vence : f.emitida || f.creado), origen:f.id, detalle, prioridad:fallos.length ? 'alta' : 'baja',
      estado:'abierto', acciones:[], historial });
  }
  return resumen;
}

// No se crea una incidencia por cada envío correcto. Los recuperados conservan
// su rastro de intentos y la fecha de aceptación SMTP, no una lectura supuesta.
const baseAvisos = `SELECT n.*,s.creado,s.cotizacion_version,s.pedido_id,o.emitida,o.vence,g.utilizada,
  p.pagado,p.estado pedido FROM notificaciones_mercado n JOIN solicitudes_arriendo s ON s.id=n.folio
  LEFT JOIN ofertas_mercado o ON o.solicitud_id=s.id AND o.version=n.version
  LEFT JOIN cotizaciones_invitado g ON g.folio=s.id LEFT JOIN pedidos_mercado p ON p.id=s.pedido_id`;
function vigente(n, ahora) {
  if (n.tipo === 'cotizacion') return n.version === n.cotizacion_version && n.vence > ahora && !n.utilizada && !n.pedido_id;
  return n.tipo !== 'pago_confirmado' || n.pedido === 'pagada';
}
function reintentable(n, ahora) {
  // La cola valida de nuevo el límite y toma el aviso de forma atómica.
  return vigente(n, ahora) && n.manuales < 2 && n.intentos > 0 && n.causa !== 'ENVIO_SIN_CONFIRMACION' &&
    (n.estado === 'fallida' || (n.estado === 'pendiente' && n.intento_siguiente > 0));
}
function correos(db, casos, ahora) {
  const totales = { enviados:0, fallidos:0, enCola:0, omitidos:0, recuperados:0 };
  for (const r of db.prepare('SELECT estado,count(*) cantidad FROM notificaciones_mercado GROUP BY estado').all()) {
    const clave = { enviada:'enviados',fallida:'fallidos',omitida:'omitidos' }[r.estado] || 'enCola';
    totales[clave] += r.cantidad;
  }
  for (const n of db.prepare(baseAvisos + ` WHERE n.estado='fallida' OR n.causa IS NOT NULL OR
      (n.estado='enviada' AND n.intentos>1) OR (n.estado='omitida' AND n.intentos>0)`).iterate()) {
    const inicial = n.emitida || (n.tipo === 'pago_confirmado' && n.pagado) || n.creado;
    const historial = [evento(inicial,avisos[n.tipo] + ' · origen del aviso')];
    const cerrado = n.estado === 'enviada' || n.estado === 'omitida';
    const acciones = cerrado ? ['automatico'] : reintentable(n,ahora) ? ['reintentar'] : [];
    let detalle;
    if (n.estado === 'enviada') {
      totales.recuperados++;
      detalle = 'Aceptado por SMTP tras reintento';
      historial.push(evento(n.enviado,detalle,'cerrado'));
    } else if (n.estado === 'omitida') detalle = 'Aviso omitido por el sistema';
    else if (n.causa === 'ENVIO_SIN_CONFIRMACION') detalle = 'Envío incierto. Verificar antes de duplicar el aviso';
    else if (!vigente(n,ahora)) detalle = 'Falló el envío. El aviso ya no está vigente';
    else if (n.estado === 'fallida') detalle = 'Envío fallido. Reintentos automáticos agotados';
    else detalle = 'Reintento ' + (n.estado === 'enviando' ? 'en curso' : 'pendiente');
    casos.push({ id:'correo-' + n.id, tipo:'correos', fecha:iso(n.enviado || inicial),
      origen:avisos[n.tipo] + ' · ' + n.folio, detalle:detalle + ' · Intentos ' + n.intentos,
      prioridad:n.estado === 'fallida' ? 'alta' : 'media', estado:cerrado ? 'cerrado' : 'abierto', acciones, historial });
  }
  return { 'Aceptados por SMTP':totales.enviados, Fallidos:totales.fallidos, 'En cola':totales.enCola,
    Omitidos:totales.omitidos, 'Recuperados tras reintento':totales.recuperados };
}

function resumen(db,user) {
  verificar(user);
  const casos = [], ahora = Date.now();
  const metricas = {
    'Correos comerciales':correos(db, casos, ahora),
    'Cotizaciones':cotizaciones(db, casos, ahora),
    'Pagos':pagos(db, casos, ahora)
  };
  return { metricas, casos };
}

async function ejecutar(db,user,caso,body) {
  verificar(user);
  const correo = /^correo-([1-9]\d*)$/.exec(caso.id);
  if (correo && body.accion === 'reintentar') {
    const aviso = db.prepare(baseAvisos + ' WHERE n.id=?').get(Number(correo[1]));
    if (!aviso || !reintentable(aviso, Date.now())) throw error(409,'El aviso ya no admite reenvío. Actualice la bandeja.');
    const resultado = await market.retryNotification(db,user,aviso.folio,{tipo:aviso.tipo,version:aviso.version});
    return { estado:resultado?.estado || 'omitida' };
  }
  const pago = /^pago-([1-9]\d*)$/.exec(caso.id);
  if (pago && body.resolucion) return market.resolvePaymentCase(db,user,Number(pago[1]),{ resolucion:body.resolucion });
  throw error(400,'La acción no corresponde a esta incidencia.');
}

module.exports = { resumen, ejecutar };
