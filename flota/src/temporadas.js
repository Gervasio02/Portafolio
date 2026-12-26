'use strict';
const catalogo = require('../public/js/temporadas-catalogo');
const ids = Object.keys(catalogo);
const chile = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
const error = (message,status=400) => Object.assign(new Error(message),{status});
const INTENSIDADES = ['completa','suave','sin'];
const esId = id => typeof id==='string' && Object.hasOwn(catalogo,id);
function periodo(id, ajustes, year) {
  if (ajustes[id] && !ajustes[id].fines) return ajustes[id];
  if (id==='patrimonios') {
    const fin=531-new Date(Date.UTC(year,4,31)).getUTCDay();
    return {inicio:fin-8,fin,habilitado:ajustes[id]?.habilitado ?? true,
      tramos:[{inicio:fin-8,fin:fin-7},{inicio:fin-1,fin}]};
  }
  const {inicio,fin}=catalogo[id];
  return {inicio,fin,habilitado:true};
}
function incluye({inicio,fin,habilitado,tramos},fecha) {
  if(tramos) return habilitado && tramos.some(t=>fecha>=t.inicio && fecha<=t.fin);
  return habilitado && (inicio>fin ? fecha>=inicio || fecha<=fin : fecha>=inicio && fecha<=fin);
}
function calendario(now=new Date(), ajustes={}) {
  const [year,month,day]=chile.format(now).split('-').map(Number);
  return ids.find(id=>incluye(periodo(id,ajustes,year),month*100+day)) || null;
}
function fechaValida(n) {
  const mes=Math.floor(n/100), dia=n%100;
  return Number.isInteger(n) && mes>=1 && mes<=12 && dia>=1 && dia<=[0,31,28,31,30,31,30,31,31,30,31,30,31][mes];
}
function validarCruces(ajustes) {
  // Todos los posibles domingos de cierre de mayo, incluidos años futuros.
  for (let year=2024;year<2052;year++) {
    const periods=ids.flatMap(id=>{
      const p=periodo(id,ajustes,year);
      return (p.tramos || [p]).map(t=>({...t,id,habilitado:p.habilitado}));
    });
    for (const [i,a] of periods.entries()) {
      if(!a.habilitado) continue;
      for(let j=0;j<i;j++){
        const b=periods[j];
        if(b.habilitado && (incluye(a,b.inicio)||incluye(b,a.inicio))){
          throw error('Las fechas de '+catalogo[a.id].fiesta+' y '+catalogo[b.id].fiesta+' se superponen. Ajusta los días o pausa una de las dos temporadas.');
        }
      }
    }
  }
}
function init(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS apariencia_temporada (
    id INTEGER PRIMARY KEY CHECK(id=1), variante TEXT NOT NULL,
    activa INTEGER NOT NULL CHECK(activa IN (0,1)), revision INTEGER NOT NULL DEFAULT 0,
    modo TEXT NOT NULL DEFAULT 'auto' CHECK(modo IN ('auto','manual','normal')),
    ajustes TEXT NOT NULL DEFAULT '{}'
  )`);
  const cols=db.prepare('PRAGMA table_info(apariencia_temporada)').all().map(c=>c.name);
  if(!cols.includes('modo')) db.exec("ALTER TABLE apariencia_temporada ADD COLUMN modo TEXT NOT NULL DEFAULT 'normal'");
  if(!cols.includes('ajustes')) db.exec("ALTER TABLE apariencia_temporada ADD COLUMN ajustes TEXT NOT NULL DEFAULT '{}'");
  // Intensidad de las animaciones de la portada: completa, suave o sin (solo colores y foto).
  if(!cols.includes('intensidad')) db.exec("ALTER TABLE apariencia_temporada ADD COLUMN intensidad TEXT NOT NULL DEFAULT 'completa' CHECK(intensidad IN ('completa','suave','sin'))");
  db.exec("INSERT OR IGNORE INTO apariencia_temporada(id,variante,activa,modo) VALUES(1,'',0,'auto')");
}
function get(db,now=new Date()) {
  const row=db.prepare('SELECT * FROM apariencia_temporada WHERE id=1').get();
  const ajustes=JSON.parse(row.ajustes);
  const hoy=calendario(now,ajustes);
  const fecha=chile.format(now);
  const periodos=Object.fromEntries(ids.map(id=>[id,{...periodo(id,ajustes,Number(fecha.slice(0,4))),personalizado:!!ajustes[id]}]));
  return {modo:row.modo,revision:row.revision,hoy,fecha,periodos,intensidad:row.intensidad||'completa',
    variante:row.modo==='auto'?hoy:row.modo==='manual'&&esId(row.variante)?row.variante:null};
}
function update(db,input) {
  const {modo,variante,revision,evento}=input||{};
  if(!Number.isSafeInteger(revision)||revision<0) throw error('Falta la versión del calendario. Recarga la página.');
  const row=db.prepare('SELECT * FROM apariencia_temporada WHERE id=1').get();
  const conflict=()=>error('Otro administrador cambió la programación. Vuelve a abrir la edición con los datos actualizados.',409);
  if(row.revision!==revision) throw conflict();
  let result;
  if(input.intensidad!==undefined){
    if(!INTENSIDADES.includes(input.intensidad)||evento!==undefined||modo!==undefined) throw error('Elige una intensidad válida.');
    result=db.prepare('UPDATE apariencia_temporada SET intensidad=?,revision=revision+1 WHERE id=1 AND revision=?').run(input.intensidad,revision);
  } else if(evento!==undefined){
    if(!esId(evento)||modo!==undefined) throw error('Elige una temporada válida.');
    const ajustes=JSON.parse(row.ajustes);
    if(input.restaurar===true) delete ajustes[evento];
    else if(input.fines===true) {
      if(evento!=='patrimonios'||typeof input.habilitado!=='boolean') throw error('Regla de fines de semana no válida.');
      if(input.habilitado) delete ajustes[evento];
      else ajustes[evento]={fines:true,habilitado:false};
    }
    else {
      const {inicio,fin,habilitado}=input;
      if(!fechaValida(inicio)||!fechaValida(fin)||typeof habilitado!=='boolean') throw error('Selecciona dos fechas anuales válidas. Febrero admite hasta 28 días.');
      ajustes[evento]={inicio,fin,habilitado};
    }
    validarCruces(ajustes);
    result=db.prepare('UPDATE apariencia_temporada SET ajustes=?,revision=revision+1 WHERE id=1 AND revision=?').run(JSON.stringify(ajustes),revision);
  } else {
    if(!['auto','manual','normal'].includes(modo)||(modo==='manual'?!esId(variante):variante!==null)) throw error('Elige un modo y una temporada válida.');
    result=db.prepare('UPDATE apariencia_temporada SET modo=?,variante=?,activa=?,revision=revision+1 WHERE id=1 AND revision=?')
      .run(modo,variante||'',Number(modo==='manual'),revision);
  }
  if(!result.changes) throw conflict();
  return get(db);
}
module.exports={init,get,update,calendario};
