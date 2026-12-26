(() => {
  const root=document.documentElement;
  const title=document.getElementById('heroTitle');
  const original=title?.cloneNode(true);
  // Punto de enganche para la portada 3D y otros módulos:
  //  - <html data-temporada="navidad"> mientras haya temporada (sin atributo si no hay);
  //  - evento 'temporada' en document con detail {clave, colores} cada vez que cambia
  //    (clave null y colores null al volver al diseño normal);
  //  - temporadaActiva() devuelve ese mismo dato, para quien cargue después del primer aviso.
  // colores = {acento, secundario, luz} en hex, sacados de temporadas-catalogo.js.
  const dato=id=>{const theme=id && Object.hasOwn(TEMPORADAS,id) && TEMPORADAS[id];return {clave:theme?id:null,colores:theme?{...theme.colores}:null};};
  globalThis.temporadaActiva=()=>dato(root.dataset.temporada);
  function apply(id) {
    const theme=Object.hasOwn(TEMPORADAS,id) && TEMPORADAS[id];
    if(theme) root.dataset.temporada=id;
    else delete root.dataset.temporada;
    document.dispatchEvent(new CustomEvent('temporada',{detail:dato(theme?id:null)}));
    if(!title) return;
    if(theme){
      const em=document.createElement('em');
      em.textContent=theme.remate;
      title.replaceChildren(theme.titulo+' ',em);
    }else{
      title.replaceChildren(...original.cloneNode(true).childNodes);
    }
  }
  let request=0;
  async function refresh(){
    const token=++request;
    try{
      const res=await fetch('/api/temporada-publica',{cache:'no-store'});
      if(!res.ok) return;
      const {variante,intensidad}=await res.json();
      // Intensidad elegida en Apariencia: la lee la portada (efectos completos, suaves o sin animación).
      if(token===request && ['completa','suave','sin'].includes(intensidad) && root.dataset.intensidad!==intensidad) root.dataset.intensidad=intensidad;
      if(token===request && variante!==(root.dataset.temporada||null)) apply(variante);
    }catch{ /* Sin conexión se conserva la última vista. */ }
  }
  // Avisa a la pantalla de carga cuando ya se sabe si hay temporada activa.
  refresh().finally(()=>document.dispatchEvent(new CustomEvent('temporada:resuelta')));
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  setInterval(()=>{if(!document.hidden)refresh()},60000);
})();
