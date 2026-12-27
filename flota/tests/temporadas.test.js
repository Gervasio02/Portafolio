'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const t=require('../src/temporadas');
const cat=require('../public/js/temporadas-catalogo');

test('Calendario anual en Santiago, medianoche y cambio de año',()=>{
  const dates=[
    ['2026-12-01T02:59:59Z',null],['2026-12-01T03:00:00Z','navidad'],
    ['2026-12-26T02:59:59Z','navidad'],['2026-12-26T03:00:00Z','ano-nuevo'],
    ['2027-01-16T02:59:59Z','ano-nuevo'],['2027-01-16T03:00:00Z',null],
    ['2027-02-14','enamorados'],['2027-02-15',null],['2026-05-30','patrimonios'],
    ['2027-05-29','patrimonios'],['2027-05-31',null],['2026-09-18','patrias'],['2026-10-31','halloween']
  ];
  for(const [date,id] of dates) assert.equal(t.calendario(new Date(date.length===10?date+'T12:00Z':date)),id,date);
});
test('Edición, pausa, persistencia y restauración de fechas',()=>{
  const db=new DatabaseSync(':memory:');t.init(db);
  const date=new Date('2026-12-16T12:00Z');
  const read=()=>t.get(db,date).variante;
  assert.equal(read(),'navidad');
  const cambio={evento:'navidad',inicio:1217,fin:1225,habilitado:true,revision:0};
  for(const bad of [{fin:1226},{inicio:229},{inicio:0},{inicio:1131},{evento:'__proto__'},{habilitado:1}])
    assert.throws(()=>t.update(db,{...cambio,...bad}),e=>e.status===400);
  t.update(db,cambio);t.init(db);assert.equal(read(),null);
  assert.throws(()=>t.update(db,cambio),e=>e.status===409);
  t.update(db,{...cambio,revision:1,inicio:1201,habilitado:false});assert.equal(read(),null);
  t.update(db,{evento:'navidad',revision:2,restaurar:true});assert.equal(read(),'navidad');
  db.close();
});
test('Solo un tema manual, apagado y retorno automático',()=>{
  const db=new DatabaseSync(':memory:');t.init(db);
  let revision=0;
  for(const variante of Object.keys(cat))assert.equal(t.update(db,{modo:'manual',variante,revision:revision++}).variante,variante);
  for(const variante of ['constructor',null,'otra',{}]) assert.throws(()=>t.update(db,{modo:'manual',variante,revision}),e=>e.status===400);
  assert.equal(t.update(db,{modo:'normal',variante:null,revision:revision++}).variante,null);
  t.update(db,{modo:'auto',variante:null,revision});
  assert.equal(t.get(db,new Date('2027-01-02T12:00Z')).variante,'ano-nuevo');
  db.close();
});

test('Fechas aprobadas e intervalos de Patrimonios sin días hábiles',()=>{
  const day=s=>new Date(s+'T12:00Z');
  for(const [id,dates] of Object.entries({
    enamorados:['02-01','02-14'],patrias:['09-01','09-25'],halloween:['10-01','10-31'],
    patrimonios:['05-22','05-23','05-29','05-30']
  }))for(const date of dates)assert.equal(t.calendario(day('2027-'+date)),id,date);
  for(const date of ['01-31','02-15','05-21','05-24','05-25','05-26','05-27','05-28','05-31','08-31','09-26','09-30','11-01'])
    assert.equal(t.calendario(day('2027-'+date)),null,date);
  for(let year=2026;year<2054;year++){
    const days=Array.from({length:31},(_,i)=>new Date(Date.UTC(year,4,i+1,12)));
    const actual=days.filter(d=>t.calendario(d)==='patrimonios');
    const sundays=days.filter(d=>d.getUTCDay()===0).slice(-2);
    assert.deepEqual(actual.map(d=>d.getUTCDate()),sundays.flatMap(d=>[d.getUTCDate()-1,d.getUTCDate()]));
  }
  const db=new DatabaseSync(':memory:');t.init(db);
  const event={evento:'patrimonios',fines:true,habilitado:false};
  t.update(db,{...event,revision:0});
  assert.equal(t.get(db,day('2027-05-22')).variante,null);
  t.update(db,{...event,habilitado:true,revision:1});
  assert.equal(t.get(db,day('2027-05-22')).variante,'patrimonios');
  t.update(db,{evento:'patrimonios',inicio:524,fin:526,revision:2,habilitado:true});
  assert.equal(t.get(db,day('2027-05-25')).variante,'patrimonios');
  t.update(db,{evento:'patrimonios',restaurar:true,revision:3});
  assert.equal(t.get(db,day('2027-05-25')).variante,null);
  db.close();
});

test('Intensidad de la animación: valores válidos, revisión y migración',()=>{
  const db=new DatabaseSync(':memory:');
  // Tabla de una versión anterior, sin la columna de intensidad.
  db.exec(`CREATE TABLE apariencia_temporada (id INTEGER PRIMARY KEY CHECK(id=1), variante TEXT NOT NULL,
    activa INTEGER NOT NULL CHECK(activa IN (0,1)), revision INTEGER NOT NULL DEFAULT 0)`);
  db.exec("INSERT INTO apariencia_temporada(id,variante,activa) VALUES(1,'',0)");
  t.init(db);
  assert.equal(t.get(db).intensidad,'completa');
  for(const intensidad of ['maxima','',null,1,'__proto__'])
    assert.throws(()=>t.update(db,{intensidad,revision:0}),e=>e.status===400);
  assert.throws(()=>t.update(db,{intensidad:'suave',modo:'normal',variante:null,revision:0}),e=>e.status===400);
  assert.equal(t.update(db,{intensidad:'suave',revision:0}).intensidad,'suave');
  assert.throws(()=>t.update(db,{intensidad:'sin',revision:0}),e=>e.status===409);
  const r=t.update(db,{intensidad:'sin',revision:1});
  assert.equal(r.intensidad,'sin');assert.equal(r.revision,2);
  db.close();
});
