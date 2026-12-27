'use strict';
// Editor de temas de temporada. Se monta dentro del portal unificado (/app#/apariencia),
// que pinta el marcado con estos ids y luego llama a window.montarApariencia().
window.montarApariencia = () => {
  const cat=globalThis.TEMPORADAS;
  const $=id=>document.getElementById(id);
  const meses='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const fmt=n=>n%100+' de '+meses[Math.floor(n/100)-1];
  const label=id=>id?cat[id].fiesta:'Diseño habitual';
  let state, selected='navidad', editing, busy=false, change;
  async function api(payload) {
    const res=await fetch('/api/admin/temporada',{cache:'no-store',...(payload?{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
    const data=await res.json();
    if(!res.ok) throw Object.assign(new Error(data.error||'No se pudo guardar la programación.'),{status:res.status});
    return data;
  }
  const rangos=p=>(p.tramos||[p]).map(t=>fmt(t.inicio)+' – '+fmt(t.fin)).join(' y ');
  function render(){
    $('fecha').textContent='Santiago, '+state.fecha.split('-').reverse().join('/');
    $('estado').textContent=({auto:'Automático',manual:'Manual',normal:'Calendario suspendido'})[state.modo]+', '+label(state.variante);
    document.querySelectorAll('[data-intensidad]').forEach(b=>{
      b.disabled=busy;
      b.setAttribute('aria-pressed',state.intensidad===b.dataset.intensidad);
    });
    for(const modo of ['auto','normal']) {
      $(modo).disabled=busy||state.modo===modo;
      $(modo).setAttribute('aria-pressed',state.modo===modo);
    }
    $('lista').replaceChildren(...Object.entries(cat).map(([id,t])=>{
      const p=state.periodos[id], row=document.createElement('div');
      const button=document.createElement('button'), edit=document.createElement('button');
      button.textContent=t.fiesta+(id===state.variante?' (activa)':'');
      button.setAttribute('aria-pressed',selected===id);
      const dates=document.createElement('span');
      dates.textContent=(p.habilitado?'':'En pausa, ')+rangos(p);
      button.append(dates);
      button.onclick=()=>{selected=id;render();$('lista').querySelector('[aria-pressed=true]').focus()};
      edit.textContent='Editar fechas';
      edit.setAttribute('aria-label','Editar fechas de '+t.fiesta);
      edit.disabled=busy;
      edit.onclick=()=>openDates(id);
      row.append(button,edit);return row;
    }));
    const t=cat[selected];
    $('preview').dataset.temporada=selected;
    $('fiesta').textContent=t.fiesta;
    $('titulo').textContent=t.titulo+' '+t.remate;
    $('descripcion').textContent=t.nombre+', '+(state.periodos[selected].personalizado?'Fechas personalizadas':t.fechas);
    $('manual').textContent='Activar '+t.fiesta+' manualmente';
    $('manual').disabled=busy||state.modo==='manual'&&state.variante===selected;
  }
  async function save(payload,mensaje){
    if(busy)return;
    busy=true;
    $('guardar').disabled=true;
    $('restaurar').disabled=true;
    $('cancelar').disabled=true;
    $('error').textContent='';
    try{
      state=await api(payload);
      $('editar').close();
      $('aviso').textContent=mensaje||'Cambio guardado. '+(state.modo==='auto'?'El calendario se aplicará automáticamente.':'El calendario automático está suspendido.');
    }catch(e){
      if(e.status===409){$('editar').close();state=await api()}
      ($('editar').open?$('error'):$('aviso')).textContent=e.message;
    }finally{
      busy=false;
      for(const id of ['guardar','restaurar','cancelar'])$(id).disabled=false;
      render();
    }
  }
  function days(key,value){
    const day=$('dia'+key), month=+$('mes'+key).value;
    const count=new Date(Date.UTC(2025,month,0)).getUTCDate();
    const previous=value??+day.value;
    day.replaceChildren(new Option('Día',''),...Array.from({length:count},(_,i)=>new Option(i+1,i+1)));
    day.value=previous<=count?previous:'';
  }
  const read=key=>+$('mes'+key).value*100 + +$('dia'+key).value;
  function summarize(){
    const fines=$('fines').checked;
    document.querySelectorAll('#fechas fieldset').forEach(el=>el.hidden=fines);
    const start=read('Inicio'),end=read('Fin');
    $('error').textContent='';
    const next=new Date(Date.UTC(2025,Math.floor(end/100)-1,end%100+1));
    const stop=fmt((next.getUTCMonth()+1)*100+next.getUTCDate());
    $('resumen').textContent=!$('habilitado').checked?'Esta celebración quedará en pausa.':
      fines?'Solo sábados y domingos. Entre semana se muestra el diseño habitual.':
      start%100&&end%100?'Del '+fmt(start)+' al '+fmt(end)+(start>end?' del año siguiente':'')+'. Se desactiva el '+stop+' a las 00:00 de Santiago.':'Elige un día válido para cada mes.';
  }
  for(const key of ['Inicio','Fin']){
    const m=$('mes'+key);
    m.replaceChildren(...meses.map((v,i)=>new Option(v,i+1)));
    m.onchange=()=>{days(key);summarize()};
    $('dia'+key).onchange=summarize;
  }
  $('habilitado').onchange=summarize;
  $('fines').onchange=summarize;
  function openDates(id){
    editing=id;
    const p=state.periodos[id];
    $('nombre').textContent=label(id);
    $('regla').hidden=id!=='patrimonios';
    $('fines').checked=!!p.tramos;
    $('original').textContent='Original, '+cat[id].fechas+'. '+(id==='patrimonios'?'Desmarca la regla para elegir un intervalo continuo. ':'')+'Los cambios se aplican al guardar en modo automático.';
    for(const [key,val] of [['Inicio',p.inicio],['Fin',p.fin]]){
      $('mes'+key).value=Math.floor(val/100);days(key,val%100);
    }
    $('habilitado').checked=p.habilitado;
    summarize();$('editar').showModal();
  }
  $('editar').oncancel=e=>{if(busy)e.preventDefault()};
  $('cancelar').onclick=()=>$('editar').close();
  $('restaurar').onclick=()=>{
    if(confirm('¿Restaurar la programación original de '+label(editing)+' y habilitarla en el calendario?'))
      save({evento:editing,revision:state.revision,restaurar:true});
  };
  $('fechas').onsubmit=e=>{
    e.preventDefault();
    if($('fines').checked) return save({evento:editing,revision:state.revision,fines:true,habilitado:$('habilitado').checked});
    const inicio=read('Inicio'),fin=read('Fin');
    if(inicio%100===0||fin%100===0){$('error').textContent='Selecciona los dos días antes de guardar.';return}
    save({evento:editing,revision:state.revision,inicio,fin,habilitado:$('habilitado').checked});
  };
  for(const modo of ['auto','manual','normal'])$(modo).onclick=()=>{
    change={modo,variante:modo==='manual'?selected:null,revision:state.revision};
    $('confirmTitle').textContent=$(modo).textContent;
    $('confirmText').textContent=modo==='auto'?'Hoy se mostrará '+label(state.hoy)+'.':'El cambio será visible para todos hasta que vuelvas al modo automático.';
    $('confirmar').returnValue='cancel';$('confirmar').showModal();
  };
  const NIVELES={completa:'completa',suave:'suave',sin:'sin animación'};
  document.querySelectorAll('[data-intensidad]').forEach(b=>b.onclick=()=>{
    const nivel=b.dataset.intensidad;
    if(state.intensidad!==nivel) save({intensidad:nivel,revision:state.revision},'Animación de la portada: '+NIVELES[nivel]+'. Se aplica a los visitantes en menos de un minuto.');
  });
  $('confirmar').onclose=()=>{if($('confirmar').returnValue==='ok')save(change)};
  const raiz=$('lista');
  api().then(data=>{if(!raiz.isConnected)return;state=data;selected=state.variante||state.hoy||selected;render()})
    .catch(()=>{if(raiz.isConnected)$('aviso').textContent='No se pudo cargar la programación. Revisa tu sesión y recarga la página.'});
};
