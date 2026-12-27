'use strict';

// El proceso puede observar sus propias respuestas, no el DNS, TLS ni el proxy.
// Guardamos contadores y áreas conocidas, nunca rutas, IP, tokens, usuarios o mensajes de excepción.
const MIN = 60_000;
const monitores = new WeakMap();
// En la muestra `db` es un intermediario: `original` es la copia del visitante actual.
const monitorDe = db => monitores.get(db.original || db);

function area(ruta) {
  if (ruta === '/salud') return 'Salud interna';
  if (ruta.startsWith('/api/cuenta/') || ruta === '/api/login') return 'Acceso y cuentas';
  if (ruta.startsWith('/api/mercado/cotizar') || ruta.startsWith('/api/mercado/oferta') || ruta.startsWith('/api/mercado/solicitudes')) return 'Cotizaciones';
  if (ruta.startsWith('/pagos/')) return 'Notificaciones de pago';
  if (ruta.startsWith('/api/mercado/pedidos')) return 'Pedidos y pagos';
  if (ruta.startsWith('/api/mercado/vehiculos/') || ruta.startsWith('/api/mercado/catalogo') || ruta.startsWith('/fotos-renta/')) return 'Catálogo';
  if (ruta.startsWith('/api/mercado/')) return 'Portal comercial';
  if (ruta.startsWith('/api/admin/') || ruta === '/app') return 'Administración';
  if (ruta.startsWith('/api/')) return 'API del portal';
  return 'Páginas y archivos';
}

function orientacion(falla) {
  if (falla.codigo === 502 && /pago/.test(falla.area)) return 'Revisa la respuesta de la pasarela y concilia el pedido antes de solicitar un nuevo pago.';
  if (falla.codigo === 503) return 'Revisa la configuración y disponibilidad de los servicios del área.';
  if (falla.area === 'Salud interna') return 'Verifica la conexión de la aplicación con la base de datos.';
  return 'Revisa el registro de la aplicación a la hora de la incidencia.';
}

function init(db) {
  if (monitores.has(db)) return;
  db.exec('CREATE TABLE IF NOT EXISTS soporte_pulso (id INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS soporte_trafico (minuto INTEGER PRIMARY KEY, respuestas INTEGER, cliente INTEGER, servidor INTEGER, ms REAL);' +
    'CREATE TABLE IF NOT EXISTS soporte_fallas (id INTEGER PRIMARY KEY AUTOINCREMENT, ventana INTEGER, area TEXT, codigo INTEGER,' +
    ' inicio INTEGER, ultima INTEGER, cantidad INTEGER, UNIQUE(ventana,area,codigo));');
  const registrar = db.prepare('INSERT INTO soporte_fallas(ventana,area,codigo,inicio,ultima,cantidad) VALUES (?,?,?,?,?,1) ' +
    'ON CONFLICT(ventana,area,codigo) DO UPDATE SET ultima=excluded.ultima,cantidad=cantidad+1');
  const guardar = db.prepare('INSERT INTO soporte_trafico VALUES(?,?,?,?,?) ON CONFLICT(minuto) DO UPDATE SET ' +
    'respuestas=respuestas+excluded.respuestas, cliente=cliente+excluded.cliente, servidor=servidor+excluded.servidor, ms=ms+excluded.ms');
  const informe = db.prepare('SELECT coalesce(sum(respuestas),0) AS respuestas,coalesce(sum(cliente),0) AS cliente,' +
    'coalesce(sum(servidor),0) AS servidor,coalesce(sum(ms),0) AS ms FROM soporte_trafico WHERE minuto>? AND minuto<=?');
  const pendientes = new Map();
  function pulso() {
    const ahora = Date.now();
    const ultimo = db.prepare('SELECT ultimo FROM soporte_pulso WHERE id=1').get()?.ultimo;
    if (ultimo && ahora - ultimo > 150_000) registrar.run(ultimo, 'Monitor interno', 0, ultimo, ahora);
    db.prepare('INSERT OR REPLACE INTO soporte_pulso VALUES (1,?)').run(ahora);
    for (const [minuto, fila] of pendientes) {
      guardar.run(minuto, fila.respuestas, fila.cliente, fila.servidor, fila.ms);
      pendientes.delete(minuto);
    }
    db.prepare('DELETE FROM soporte_trafico WHERE minuto<=?').run(Math.floor(ahora / MIN) - 1440);
  }
  pulso();
  const timer = setInterval(() => {
    if (!db.isOpen) return clearInterval(timer);
    try { pulso(); } catch { console.warn('No se pudo guardar el pulso de soporte.'); }
  }, MIN).unref();
  monitores.set(db, { pendientes, registrar, informe });
}

function observar(db, req, res) {
  const monitor = monitorDe(db);
  if (!monitor) return;
  const inicio = performance.now();
  const { ruta } = req; // ya normalizada por el servidor
  // Evita inflar los indicadores con el healthcheck de Docker o la propia actualización de soporte.
  const interno = ruta === '/salud' || ruta.startsWith('/api/admin/soporte');
  const origen = area(ruta);
  res.once('finish', () => {
    const codigo = res.statusCode;
    if (interno && codigo < 500) return;
    const ahora = Date.now();
    const minuto = Math.floor(ahora / MIN);
    const fila = monitor.pendientes.get(minuto) || { respuestas: 0, cliente: 0, servidor: 0, ms: 0 };
    fila.respuestas++;
    fila.ms += performance.now() - inicio;
    monitor.pendientes.set(minuto, fila);
    if (monitor.pendientes.size > 1440) monitor.pendientes.delete(monitor.pendientes.keys().next().value);
    if (codigo >= 500) {
      fila.servidor++;
      try { monitor.registrar.run(Math.floor(minuto / 15), origen, codigo, ahora, ahora); }
      catch { console.warn('No se pudo registrar un error HTTP en soporte.'); }
    } else if (codigo >= 400) fila.cliente++;
  });
}

function resumen(db) {
  const { pendientes, informe } = monitorDe(db);
  const ahora = Date.now();
  const minuto = Math.floor(ahora / MIN);
  const total = informe.get(minuto - 1440, minuto);
  for (const [m, fila] of pendientes) {
    if (m > minuto - 1440 && m <= minuto) for (const clave of Object.keys(total)) total[clave] += fila[clave];
  }
  const pulso = db.prepare('SELECT ultimo FROM soporte_pulso WHERE id=1').get();
  const activo = Math.floor(process.uptime());
  const metricas = {
    'Servidor local': {
      'Proceso activo': Math.floor(activo / 3600) + ' h ' + Math.floor(activo / 60) % 60 + ' min',
      'Base de datos': 'Responde',
      'Última señal interna': 'Hace ' + Math.max(0, Math.floor((ahora - pulso.ultimo) / 1000)) + ' s',
      'Alcance': 'Sin sonda externa'
    },
    'Tráfico · 24 h': {
      'Respuestas HTTP': total.respuestas,
      'Errores 4xx': total.cliente,
      'Errores 5xx': total.servidor,
      'Tiempo medio': total.respuestas ? (total.ms / total.respuestas).toFixed(1) + ' ms' : 'Sin muestras'
    }
  };
  const casos = db.prepare('SELECT * FROM soporte_fallas ORDER BY ultima DESC').all().map(f => ({
    id: 'tec-' + f.id, tipo: 'caidas', fecha: new Date(f.ultima).toISOString(), origen: f.area,
    detalle: f.codigo
      ? 'HTTP ' + f.codigo + ' · ' + f.cantidad + (f.cantidad === 1 ? ' respuesta' : ' respuestas') + ' en el mismo intervalo de 15 minutos. ' + orientacion(f)
      : 'El monitor estuvo ' + Math.round((f.ultima - f.inicio) / 1000) + ' s sin señal interna. Puede deberse a un reinicio, suspensión o bloqueo. Verifica la disponibilidad externa.',
    prioridad: 'alta', estado: 'abierto', acciones: [], historial: []
  }));
  return { metricas, casos };
}

module.exports = { init, observar, resumen };
