'use strict';
const salud = require('./soporte-salud');
const fuentes = require('./soporte-fuentes');
const mail = require('./mail');
const tipos = ['caidas','correos','quejas','cotizaciones','pagos'];
const prioridades = ['alta','media','baja'];
const estados = ['abierto','en_revision','cerrado'];
const error = (status,message) => { throw Object.assign(new Error(message),{status}); };
const fecha = () => new Date().toISOString();

function init(db) {
  db.exec('CREATE TABLE IF NOT EXISTS soporte_casos (id INTEGER PRIMARY KEY, cliente INTEGER, tipo TEXT NOT NULL, origen TEXT NOT NULL, detalle TEXT NOT NULL, fecha TEXT NOT NULL, prioridad TEXT NOT NULL, autor TEXT NOT NULL);'+
    'CREATE INDEX IF NOT EXISTS soporte_cliente ON soporte_casos(cliente,fecha);'+
    'CREATE TABLE IF NOT EXISTS soporte_historial (id INTEGER PRIMARY KEY, caso TEXT NOT NULL, fecha TEXT NOT NULL, autor TEXT NOT NULL, estado TEXT NOT NULL, prioridad TEXT NOT NULL, responsable TEXT NOT NULL, nota TEXT NOT NULL);'+
    'CREATE INDEX IF NOT EXISTS soporte_por_caso ON soporte_historial(caso,id);'+
    'CREATE TABLE IF NOT EXISTS soporte_smtp (id INTEGER PRIMARY KEY, fecha TEXT NOT NULL, plantilla TEXT NOT NULL, resultado TEXT NOT NULL, causa TEXT NOT NULL)');
  observarCorreo(db);
  salud.init(db);
}
function observarCorreo(db) {
  mail.observar((plantilla,resultado,causa)=>{
    db.prepare('INSERT INTO soporte_smtp(fecha,plantilla,resultado,causa) VALUES (?,?,?,?)').run(fecha(),plantilla,resultado,causa);
    db.prepare("DELETE FROM soporte_smtp WHERE resultado='aceptado' AND fecha<?").run(new Date(Date.now()-30*86400000).toISOString());
  });
}
function texto(v,min,max) {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g,' ') : '';
  if (s.length<min || s.length>max) error(400,'Escribe entre '+min+' y '+max+' caracteres.');
  if (/@|https?:|www\.|(?:\d[\s.-]*){8}|(?:clave|password|token)\s*[:=]/i.test(s)) error(400,'Usa solo el folio y una descripción sin datos personales, claves ni enlaces.');
  return s;
}
function crear(db,u,b,cliente=false) {
  if (cliente && u.rol!=='lector') error(403,'Esta opción es para clientes.');
  const tipo=cliente?'quejas':b.tipo, prioridad=cliente?'media':b.prioridad;
  if (!tipos.includes(tipo)||!prioridades.includes(prioridad)) error(400,'Selecciona categoría y prioridad.');
  const origen=cliente?'Cliente #'+u.id:texto(b.origen,2,80), detalle=texto(b.detalle,8,800);
  if (cliente) {
    const recientes=db.prepare('SELECT detalle FROM soporte_casos WHERE cliente=? AND fecha>=?').all(u.id,new Date(Date.now()-3600000).toISOString());
    if (recientes.some(c=>c.detalle===detalle)) error(409,'Este reclamo ya está registrado. Revisa el listado.');
    if (recientes.length>=5) error(429,'Alcanzaste el límite de cinco reclamos por hora. Intenta más tarde.');
  }
  const r=db.prepare('INSERT INTO soporte_casos(cliente,tipo,origen,detalle,fecha,prioridad,autor) VALUES (?,?,?,?,?,?,?)')
    .run(cliente?u.id:null,tipo,origen,detalle,fecha(),prioridad,cliente?origen:u.usuario);
  return {ok:true,id:'RC-'+r.lastInsertRowid};
}
function reclamos(db,u,b) {
  if (u.rol!=='lector') error(403,'Solo clientes.');
  if (b) return crear(db,u,b,true);
  return db.prepare("SELECT 'RC-'||c.id id,c.detalle,c.fecha,coalesce((SELECT estado FROM soporte_historial WHERE caso='RC-'||c.id ORDER BY id DESC LIMIT 1),'abierto') estado FROM soporte_casos c WHERE cliente=? ORDER BY c.id DESC LIMIT 100").all(u.id);
}
// Retención: los fallos de correo y las caídas registradas se guardan 90 días (los envíos aceptados, 30).
const RETENCION_DIAS=90, POR_PAGINA=25;
const limpiezas=new WeakMap(); // como máximo una limpieza por hora y por base de datos
function limpiar(db) {
  if (Date.now()-(limpiezas.get(db)||0)<3600000) return;
  limpiezas.set(db,Date.now());
  const limite=Date.now()-RETENCION_DIAS*86400000;
  db.prepare('DELETE FROM soporte_smtp WHERE fecha<?').run(new Date(limite).toISOString());
  db.prepare('DELETE FROM soporte_fallas WHERE ultima<?').run(limite);
  // Gestiones de incidencias automáticas que ya no existen (correos y caídas vencidos).
  db.prepare("DELETE FROM soporte_historial WHERE fecha<? AND (caso LIKE 'smtp-%' OR caso LIKE 'tec-%')").run(new Date(limite).toISOString());
  // SQLite puede reutilizar el id de un correo borrado: sin esto, un fallo nuevo heredaría la gestión del antiguo.
  db.prepare("DELETE FROM soporte_historial WHERE caso LIKE 'smtp-%' AND NOT EXISTS (SELECT 1 FROM soporte_smtp s WHERE 'smtp-'||s.id=soporte_historial.caso)").run();
}
const normal=(...v)=>v.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Lista liviana de todos los casos: cada uno con su última gestión, sin el historial completo.
function base(db,u) {
  if (u.rol!=='admin') error(403,'Solo administración.');
  limpiar(db);
  const sistema=salud.resumen(db), comercio=fuentes.resumen(db,u);
  const manual=db.prepare('SELECT id,tipo,origen,detalle,fecha,prioridad,autor FROM soporte_casos').all().map(r=>({
    id:'RC-'+r.id, tipo:r.tipo,origen:r.origen,detalle:r.detalle,fecha:r.fecha,prioridad:r.prioridad,estado:'abierto',acciones:[],
    historial:[{fecha:r.fecha,autor:r.autor,nota:'Registro del caso',estado:'abierto'}]
  }));
  const smtp=db.prepare("SELECT * FROM soporte_smtp WHERE resultado!='aceptado' AND plantilla NOT IN ('solicitud_cliente','solicitud_empresa','cotizacion','pago_confirmado')").all().map(r=>({
    id:'smtp-'+r.id,tipo:'correos',origen:'SMTP · '+r.plantilla,detalle:r.causa+'. Si es un enlace de acceso, solicita al usuario que genere uno nuevo.',fecha:r.fecha,prioridad:'media',estado:'abierto',acciones:[],historial:[]
  }));
  const ultimas=new Map(db.prepare('SELECT h.* FROM soporte_historial h JOIN (SELECT max(id) id FROM soporte_historial GROUP BY caso) u ON u.id=h.id').all().map(n=>[n.caso,n]));
  const casos=[...manual,...smtp,...sistema.casos,...comercio.casos].map(c=>{
    const ultima=ultimas.get(c.id);
    const fijo=c.acciones.includes('automatico') || (c.acciones.includes('pago') && c.estado==='cerrado');
    return {...c,revision:ultima?.id||0,responsable:ultima?.responsable||c.responsable||'',
      prioridad:ultima?.prioridad||c.prioridad,estado:fijo || (c.tipo==='caidas' && ultima?.estado==='cerrado' && c.fecha>ultima.fecha) ? c.estado : ultima?.estado||c.estado};
  }).sort((a,b)=>b.fecha.localeCompare(a.fecha));
  return {sistema,comercio,casos};
}
const sinHistorial=({historial,...c})=>c;
function conHistorial(db,c) {
  const propias=db.prepare('SELECT fecha,autor,estado,prioridad,responsable,nota FROM soporte_historial WHERE caso=? ORDER BY id').all(c.id);
  return {...c,historial:[...c.historial,...propias].sort((a,b)=>a.fecha.localeCompare(b.fecha))};
}
// Bandeja: devuelve solo la página pedida, ya filtrada, más los conteos y las métricas.
function resumen(db,u,q={}) {
  const {sistema,comercio,casos}=base(db,u);
  const admins=db.prepare("SELECT usuario FROM usuarios WHERE rol='admin' AND activo=1 AND registro_pendiente=0 ORDER BY usuario").all().map(a=>a.usuario);
  const tipo=tipos.includes(q.tipo)?q.tipo:'', estado=[...estados,'pendientes'].includes(q.estado)?q.estado:'';
  const prioridad=prioridades.includes(q.prioridad)?q.prioridad:'', buscar=normal(typeof q.buscar==='string'?q.buscar.slice(0,80).trim():'');
  const filtrados=casos.filter(c=>(!tipo||c.tipo===tipo) && (!estado||(estado==='pendientes'?c.estado!=='cerrado':c.estado===estado)) &&
    (!prioridad||c.prioridad===prioridad) && (!buscar||normal(c.id,c.origen,c.detalle,c.responsable).includes(buscar)));
  const paginas=Math.max(1,Math.ceil(filtrados.length/POR_PAGINA));
  const pagina=Math.min(Math.max(0,Number.parseInt(q.pagina,10)||0),paginas-1);
  const conteos=Object.fromEntries(tipos.map(t=>[t,Object.fromEntries(estados.map(e=>[e,0]))]));
  for(const c of casos) conteos[c.tipo][c.estado]++;
  const sinCerrar=casos.filter(c=>c.estado!=='cerrado');
  const envios=db.prepare("SELECT count(*) total,count(*) FILTER(WHERE resultado='aceptado') ok FROM soporte_smtp WHERE fecha>=?").get(new Date(Date.now()-86400000).toISOString());
  return {fecha:fecha(),admins,casos:filtrados.slice(pagina*POR_PAGINA,(pagina+1)*POR_PAGINA).map(sinHistorial),
    total:filtrados.length,pagina,paginas,porPagina:POR_PAGINA,conteos,
    totales:{sinCerrar:sinCerrar.length,alta:sinCerrar.filter(c=>c.prioridad==='alta').length,cerrados:casos.length-sinCerrar.length},
    metricas:{
    'Gestión de soporte':{'Abiertos':casos.filter(c=>c.estado==='abierto').length,'En revisión':casos.filter(c=>c.estado==='en_revision').length,'Cerrados':casos.filter(c=>c.estado==='cerrado').length,'Correos cerrados':casos.filter(c=>c.tipo==='correos'&&c.estado==='cerrado').length},
    ...sistema.metricas,...comercio.metricas,
    'SMTP · últimas 24 h':{'Servicio':mail.configured?'Configurado':'Desactivado','Intentos':envios.total,'Aceptados':envios.ok,'Fallidos o inciertos':envios.total-envios.ok}
  }};
}
// Ficha de un caso con su historial completo (solo los movimientos de ese caso).
function caso(db,u,id) {
  const c=typeof id==='string'&&id.length<=40?base(db,u).casos.find(c=>c.id===id):null;
  if(!c) error(404,'El caso ya no está en la bandeja. Actualízala.');
  return conHistorial(db,c);
}
// Informe CSV: es la única consulta que lee todos los movimientos, y solo cuando el admin lo pide.
function informe(db,u) {
  const {casos}=base(db,u);
  const datos=resumen(db,u);
  return {fecha:datos.fecha,metricas:datos.metricas,casos:casos.map(c=>conHistorial(db,c))};
}
// Casos en proceso, por base: en la muestra cada visitante tiene la suya.
const enProceso=new WeakMap();
function ocupadosDe(db) {
  const real=db.original||db;
  if(!enProceso.has(real)) enProceso.set(real,new Set());
  return enProceso.get(real);
}
async function guardar(db,u,b) {
  if(u.rol!=='admin') error(403,'Solo administración.');
  if(!b||typeof b!=='object') error(400,'Revisa el formulario.');
  if(b.accion==='crear') return crear(db,u,b);
  const ocupados=ocupadosDe(db);
  const c=base(db,u).casos.find(c=>c.id===b.id);
  const admins=db.prepare("SELECT usuario FROM usuarios WHERE rol='admin' AND activo=1 AND registro_pendiente=0").all().map(a=>a.usuario);
  if(!c||c.revision!==b.revision||ocupados.has(b.id)) error(409,'El caso cambió o está en proceso. Actualiza la bandeja.');
  const registrar=(estado,prioridad,responsable,nota)=>db.prepare('INSERT INTO soporte_historial(caso,fecha,autor,estado,prioridad,responsable,nota) VALUES(?,?,?,?,?,?,?)').run(c.id,fecha(),u.usuario,estado,prioridad,responsable,nota);
  ocupados.add(c.id);
  try {
    if(b.accion==='reintentar' && c.acciones.includes('reintentar')){
      const r=await fuentes.ejecutar(db,u,c,b);
      registrar(r.estado==='enviada'?'cerrado':'en_revision',c.prioridad,c.responsable,'Reintento de correo · '+r.estado);
      return {ok:true,estado:r.estado};
    }
    if(b.accion!=='editar'||!estados.includes(b.estado)||!prioridades.includes(b.prioridad)||!['',...admins].includes(b.responsable)) error(400,'Revisa el estado, la prioridad y el responsable.');
    const cierre=b.estado==='cerrado'&&c.estado!=='cerrado';
    const nota=cierre||b.nota?texto(b.nota,3,500):'Cambio de gestión';
    const pago=c.acciones.includes('pago');
    if((c.acciones.includes('automatico')||pago&&c.estado==='cerrado')&&b.estado!==c.estado) error(409,'El estado lo determina el sistema.');
    if(pago&&cierre) await fuentes.ejecutar(db,u,c,{...b,nota});
    registrar(b.estado,b.prioridad,b.responsable,nota);
    return {ok:true};
  } finally { ocupados.delete(c.id); }
}
module.exports={init,observarCorreo,resumen,caso,informe,guardar,reclamos,observar:salud.observar};
