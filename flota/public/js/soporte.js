// Soporte del portal. Cada visita tiene su propio ciclo de consulta y sus propios filtros.
let detenerSoporte = () => {};
async function viewSoporte() {
  const ruta = '/admin/soporte';
  const tipos = { caidas: 'Caídas y errores del sitio', correos: 'Correos fallidos', quejas: 'Quejas y reclamos', cotizaciones: 'Cotizaciones con problemas', pagos: 'Pagos por revisar' };
  const estados = { abierto: 'Abierto', en_revision: 'En revisión', cerrado: 'Cerrado' };
  const prioridades = { alta: 'Alta', media: 'Media', baja: 'Baja' };
  const opciones = (registro, elegido) => Object.entries(registro).map(([id, texto]) =>
    `<option value="${esc(id)}"${id === elegido ? ' selected' : ''}>${esc(texto)}</option>`).join('');
  const fecha = (iso) => horaChile.format(new Date(iso));
  const rotulo = (estado) => `<span class="badge ${estado === 'cerrado' ? 'b-verde' : estado === 'en_revision' ? 'b-azul' : 'b-amarillo'}">${esc(estados[estado])}</span>`;
  const cantidad = (n) => plural(n, 'caso');
  const valor = (v) => typeof v === 'number' ? nf(v, 2) : String(v ?? '—');
  const grupos = Object.entries(tipos);

  view.innerHTML = `<div id="soporte">${pageHead('Soporte', 'Incidencias del sitio y atención a clientes. Horarios de Santiago.',
    '<button type="button" data-exportar disabled>Descargar informe CSV</button><button type="button" data-nuevo class="btn-primary" disabled>Nuevo caso</button>')}
    <div class="sp-linea mb"><div><strong data-total>Cargando la bandeja…</strong><div class="muted small" data-hora>Actualización automática cada 10 segundos</div></div>
      <button type="button" class="btn-sm" data-refrescar>Actualizar</button></div>
    <div class="form-error mb" role="alert" data-error hidden></div>
    <div data-listo hidden>
      <div class="soporte-cats mb" role="group" aria-label="Filtrar por categoría. Cifras de toda la bandeja">
        ${grupos.map(([id, nombre]) => `<button type="button" class="card soporte-cat cat-${id}" data-tipo="${id}" aria-pressed="false">
          <strong>${nombre}</strong><span class="sp-cuenta"><b class="value"></b> sin cerrar</span><span class="muted small" data-conteo></span></button>`).join('')}
      </div>
      <section class="card mb sp-bandeja">
        <div class="sp-linea"><h2>Bandeja de soporte</h2><button type="button" class="btn-ghost btn-sm" data-limpiar>Limpiar filtros</button></div>
        <div class="sp-filtros">
          <label>Buscar<input type="search" data-buscar placeholder="Folio, origen o detalle" autocomplete="off"></label>
          <label>Categoría<select data-categoria><option value="">Todas</option>${opciones(tipos)}</select></label>
          <label>Estado<select data-estado><option value="">Todos</option><option value="pendientes">Sin cerrar</option>${opciones(estados)}</select></label>
          <label>Prioridad<select data-prioridad><option value="">Todas</option>${opciones(prioridades)}</select></label>
        </div>
        <div class="table-wrap"><table class="tabla-resp" aria-label="Casos de soporte"><thead><tr><th>Fecha y categoría</th><th>Origen y detalle</th><th>Prioridad</th><th>Estado y responsable</th><th>Ficha</th></tr></thead><tbody></tbody></table></div>
        <div class="sp-linea sp-paginas"><span data-resultado role="status"></span><div>
          <button type="button" class="btn-sm" data-anterior>Anterior</button>
          <button type="button" class="btn-sm" data-siguiente>Siguiente</button></div></div>
      </section>
      <section class="card"><h2>Actividad del portal</h2>
        <div class="sp-metricas"></div>
        <p class="form-note"><b>Alcance del monitor:</b> registra solo las solicitudes que llegan al servidor de Rentacar. Si falla el dominio (DNS), el certificado HTTPS, el proxy o la VPS completa, aquí no aparece nada: para eso hace falta una revisión externa. Un “sin señal interna” puede ser un reinicio o una actualización planificada; las respuestas 4xx suelen ser accesos rechazados o páginas inexistentes, no caídas.</p>
        <p class="form-note">La aceptación del correo por el servidor SMTP no confirma su entrega en la bandeja de entrada ni su lectura. El informe incluye los indicadores y todos los casos, sin aplicar los filtros.</p>
      </section>
    </div></div>`;
  const panel = $('#soporte');
  const el = (selector) => $(selector, panel);
  const buscador = el('[data-buscar]'), categoria = el('[data-categoria]'), estado = el('[data-estado]'), prioridad = el('[data-prioridad]');
  let datos, pagina = 0, vigente = true, ciclo = 0, ultimaTabla = '';
  // El servidor filtra y pagina: aquí solo se arma la consulta y se pinta la página recibida.
  function consulta() {
    const p = new URLSearchParams({ pagina: String(pagina) });
    for (const [clave, campo] of [['buscar', buscador], ['tipo', categoria], ['estado', estado], ['prioridad', prioridad]]) {
      if (campo.value.trim()) p.set(clave, campo.value.trim());
    }
    return ruta + '?' + p;
  }
  function filas() {
    if (!datos) return;
    pagina = datos.pagina;
    const hay = datos.totales.sinCerrar + datos.totales.cerrados;
    const html = datos.casos.map(c => `<tr>
      <td>${esc(tipos[c.tipo])}<div class="muted small">${fecha(c.fecha)}</div></td>
      <td><b>${esc(c.origen)}</b><div class="sp-detalle">${esc(c.detalle)}</div></td>
      <td data-label="Prioridad">${nivelBadge(c.prioridad)}</td>
      <td>${rotulo(c.estado)}<div class="muted small">${esc(c.responsable || 'Sin asignar')}</div></td>
      <td class="acciones-fila"><button class="btn-sm" type="button" data-ficha="${esc(c.id)}" aria-label="Ver caso ${esc(c.id)}">Ver caso</button></td></tr>`).join('') ||
      `<tr><td colspan="5">${empty(hay ? 'Sin coincidencias' : 'Aún no hay casos', hay ? 'Pruebe con otros filtros.' : 'Aquí aparecerán las incidencias del portal.')}</td></tr>`;
    const tbody = el('tbody');
    if (ultimaTabla !== html) {
      ultimaTabla = html;
      const foco = document.activeElement?.dataset.ficha;
      tbody.innerHTML = html;
      if (foco) localizar(foco).focus({ preventScroll: true });
    }
    $$('[data-tipo]', panel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tipo === categoria.value)));
    const resultado = `${cantidad(datos.total)}, Página ${datos.pagina + 1} de ${datos.paginas}`;
    if (el('[data-resultado]').textContent !== resultado) el('[data-resultado]').textContent = resultado;
    el('[data-anterior]').disabled = !datos.pagina;
    el('[data-siguiente]').disabled = datos.pagina >= datos.paginas - 1;
  }
  const localizar = id => $$('[data-ficha]', panel).find(b => b.dataset.ficha === id) || buscador;
  function pintar() {
    const { sinCerrar, alta, cerrados } = datos.totales;
    el('[data-total]').textContent = `${cantidad(sinCerrar)} sin cerrar, ${alta} de prioridad alta, ${cerrados} cerrados`;
    $('#navSoporte').textContent = sinCerrar || '';
    el('[data-hora]').textContent = `Actualizado a las ${new Date(datos.fecha).toLocaleTimeString('es-CL', {timeZone: 'America/Santiago'})}, se renueva cada 10 segundos`;
    $$('[data-tipo]', panel).forEach(b => {
      const n = datos.conteos[b.dataset.tipo] || { abierto: 0, en_revision: 0, cerrado: 0 };
      $('.value', b).textContent = n.abierto + n.en_revision;
      $('[data-conteo]', b).textContent = `${n.en_revision} en revisión, ${n.cerrado} cerrados`;
    });
    el('.sp-metricas').innerHTML = Object.entries(datos.metricas).map(([titulo, grupo]) =>
      `<section><h3>${esc(titulo)}</h3><dl>${Object.entries(grupo).map(([k,v]) => `<div><dt>${esc(k)}</dt><dd>${esc(valor(v))}</dd></div>`).join('')}</dl></section>`).join('');
    el('[data-listo]').hidden = false;
    el('[data-nuevo]').disabled = el('[data-exportar]').disabled = false;
    filas();
  }

  async function actualizar() {
    const turno = ++ciclo;
    el('[data-refrescar]').disabled = true;
    try {
      const respuesta = await api(consulta());
      if (!vigente || turno !== ciclo || !panel.isConnected) return;
      if (!Array.isArray(respuesta.casos) || !respuesta.metricas) throw new Error('Respuesta incompleta del portal.');
      datos = respuesta;
      const ficha = $('.sp-modal[data-caso]');
      if (ficha) {
        const actual = datos.casos.find(c => c.id === ficha.dataset.caso);
        // Solo se compara si el caso está en la página visible; al guardar, el servidor igual valida la revisión.
        if (actual && (String(actual.revision) !== ficha.dataset.revision || actual.estado !== ficha.dataset.estado)) {
          $('[data-cambio]', ficha).hidden = false;
          $$('button[type=submit], [data-reintentar]', ficha).forEach(b => { b.disabled = true; });
        }
      }
      pintar();
      el('[data-error]').hidden = true;
    } catch (e) {
      if (!vigente || turno !== ciclo || e.status === 401) return;
      if (!datos) el('[data-total]').textContent = 'Bandeja no disponible';
      el('[data-error]').hidden = false;
      el('[data-error]').textContent = (datos ? 'Se conservan los datos de la última actualización. ' : '') + e.message;
    } finally {
      if (turno === ciclo) el('[data-refrescar]').disabled = false;
    }
  }
  function consultar() {
    if (!document.hidden && panel.isConnected && !el('[data-refrescar]').disabled) actualizar();
  }
  const reloj = setInterval(consultar, 10000);
  document.addEventListener('visibilitychange', consultar);
  detenerSoporte = () => {
    vigente = false;
    clearInterval(reloj);
    document.removeEventListener('visibilitychange', consultar);
    detenerSoporte = () => {};
  };
  let pausa;
  const filtrar = () => { pagina = 0; actualizar(); };
  for (const campo of [categoria, estado, prioridad]) campo.oninput = filtrar;
  buscador.oninput = () => { clearTimeout(pausa); pausa = setTimeout(filtrar, 300); };
  el('[data-limpiar]').onclick = () => { buscador.value = categoria.value = estado.value = prioridad.value = ''; filtrar(); };
  $$('[data-tipo]', panel).forEach(b => b.onclick = () => {
    categoria.value = categoria.value === b.dataset.tipo ? '' : b.dataset.tipo;
    filtrar();
  });
  el('[data-anterior]').onclick = () => { pagina--; actualizar(); };
  el('[data-siguiente]').onclick = () => { pagina++; actualizar(); };
  el('[data-refrescar]').onclick = actualizar;
  el('[data-nuevo]').onclick = () => abrir();
  el('tbody').onclick = e => {
    const boton = e.target.closest('[data-ficha]');
    if (boton) verCaso(boton.dataset.ficha, boton);
  };
  async function verCaso(id, boton) {
    boton.disabled = true;
    try { const c = await api(ruta + '/caso?id=' + encodeURIComponent(id)); if (vigente) abrir(c); }
    catch (e) { toastError(e, 'No se pudo abrir el caso'); }
    finally { boton.disabled = false; }
  }
  function abrir(c) {
    const pago = c?.acciones.includes('pago');
    const automatico = c?.acciones.includes('automatico');
    const final = c?.estado === 'cerrado' && (automatico || pago);
    const responsables = Object.fromEntries(datos.admins.map(nombre => [nombre, nombre]));
    const campos = c ? `
      <label>Responsable<select name="responsable"><option value="">Sin asignar</option>${opciones(responsables, c.responsable)}</select></label>
      <label>Estado<select name="estado" ${automatico ? 'disabled' : ''}>${opciones(estados, c.estado)}</select></label>
      ${automatico ? '<span class="form-note">El sistema actualiza el estado de este caso.</span>' : ''}
      ${pago ? `<label class="full" hidden>Resolución del pago<select name="resolucion" disabled>
        <option value="">Seleccione la resolución</option><option value="sin_cobro">Sin cobro</option>
        <option value="reembolso_gestionado">Reembolso gestionado</option><option value="conciliado">Conciliado</option></select>
        <small>Registre solo gestiones verificadas. Cerrar el caso no ejecuta el reembolso.</small></label>` : ''}
      <label class="full"><span data-label-nota>Nota interna</span><textarea name="nota" rows="3" minlength="3" maxlength="500"></textarea></label>` :
      `<label>Categoría<select name="tipo">${opciones(tipos, categoria.value || 'quejas')}</select></label>
      <label class="full">Origen o folio<input name="origen" placeholder="Ej. Atención en sucursal" minlength="2" maxlength="80" required></label>
      <label class="full">Detalle<textarea name="detalle" rows="4" minlength="8" maxlength="800" required></textarea></label>`;
    const info = c ? `${ficha([['Fecha', fecha(c.fecha)], ['Origen', esc(c.origen)], ['Detalle', esc(c.detalle)], ['Responsable', esc(c.responsable || 'Sin asignar')], ['Prioridad', esc(prioridades[c.prioridad])]])}
      ${c.acciones.includes('reintentar') ? '<button type="button" data-reintentar>Reintentar envío</button>' : ''}` : '';
    const historial = c ? `<section class="sp-historial"><h3>Historial</h3>${c.historial.length ? `<ol>${c.historial.map(h =>
      `<li><b>${esc(h.autor)}</b>, ${fecha(h.fecha)}, ${esc(estados[h.estado] || h.estado)}<div>${esc(h.nota)}</div>
        ${h.prioridad ? `<small>${esc(prioridades[h.prioridad])}, ${esc(h.responsable || 'Sin asignar')}</small>` : ''}</li>`).join('')}</ol>` : '<p>Sin gestiones registradas.</p>'}</section>` : '';
    openModal(`${dlgHead('Soporte', c ? esc(tipos[c.tipo]) : 'Nuevo caso', c ? rotulo(c.estado) : '', c?.id)}
      <p role="alert" class="sp-conflicto" data-cambio hidden>El caso cambió mientras lo revisaba. Copie sus notas y vuelva a abrirlo para ver el estado actual.</p>
      ${info}
      ${final ? '' : `<form>
        <p class="form-note">Use folios o referencias. Omita teléfonos, correos, enlaces, contraseñas y datos personales.</p>
        <div class="form">
          <label>Prioridad<select name="prioridad">${opciones(prioridades, c?.prioridad || 'media')}</select></label>
          ${campos}
        </div>
        <div role="alert" class="form-error"></div>
        <div class="form-actions"><button type="button" data-close>Cancelar</button><button class="btn-primary" type="submit">${c ? 'Guardar cambios' : 'Crear caso'}</button></div>
      </form>`}${historial}`, (d, cerrar) => {
      d.classList.add('sp-modal');
      if (c) Object.assign(d.dataset, { caso:c.id, revision:c.revision, estado:c.estado });
      d.setAttribute('aria-labelledby', 'sp-titulo');
      $('h2', d).id = 'sp-titulo';
      $('.layout').inert = true;
      if (final) return;
      const form = $('form', d);
      const error = $('.form-error', d);
      if (c) {
        const { nota, estado, resolucion } = form.elements;
        estado.onchange = () => {
          const cierre = estado.value === 'cerrado' && c.estado !== 'cerrado';
          nota.required = cierre;
          $('[data-label-nota]', d).textContent = cierre ? 'Resolución del caso (obligatoria)' : 'Nota interna (opcional)';
          if (pago) {
            resolucion.required = cierre;
            resolucion.disabled = resolucion.closest('label').hidden = !cierre;
          }
        };
        estado.onchange();
      }
      async function guardar(body) {
        const modal = modalArriba();
        modal.bloqueado = true;
        d.inert = true;
        try {
          const respuesta = await api(ruta, { method: 'POST', body });
          if (!vigente) return;
          if (d.isConnected) cerrar();
          if (body.accion === 'reintentar') {
            const aviso = { enviada: 'El servidor de correo aceptó el envío.', pendiente: 'El envío sigue pendiente.', enviando: 'El envío está en curso.', omitida: 'No se realizó el envío.', fallida: 'El envío volvió a fallar. Revise la configuración del correo.' };
            toast(aviso[respuesta.estado] || 'Revise el resultado en la bandeja.', respuesta.estado === 'enviada' ? 'exito' : 'aviso', 'Reintento de correo');
          } else toast(c ? 'Se actualizaron los datos del caso.' : 'El caso quedó registrado en la bandeja.');
          await actualizar();
        } finally {
          d.inert = false;
          modal.bloqueado = false;
        }
      }
      bindForm(d, valores => guardar(c ? { accion:'editar', id:c.id, revision:c.revision, estado:c.estado, ...valores } : { accion:'crear', ...valores }));
      const reintentar = $('[data-reintentar]', d);
      if (reintentar) reintentar.onclick = async () => {
        const confirmado = await confirmDialog('¿Reintentar este envío?', 'Solo se reenviará el aviso de este caso. Los cambios sin guardar se perderán.', 'Reintentar', false, { sub:true });
        if (!confirmado || !d.isConnected) return;
        try { await guardar({ accion:'reintentar', id:c.id, revision:c.revision }); }
        catch (e) { error.textContent = e.message; error.focus(); }
      };
    }, { noFocus:true, onClose() {
      $('.layout').inert = false;
      (c ? localizar(c.id) : el('[data-nuevo]')).focus({ preventScroll:true });
    } });
  }
  el('[data-exportar]').onclick = async () => {
    const boton = el('[data-exportar]');
    boton.disabled = true;
    let datos;
    try { datos = await api(ruta + '/informe'); }
    catch (e) { toastError(e, 'No se pudo generar el informe'); return; }
    finally { boton.disabled = false; }
    const filas = [['Rentacar','Informe de soporte', fecha(datos.fecha), 'Santiago'], [], ['Grupo','Indicador','Valor']];
    for (const [grupo, indicadores] of Object.entries(datos.metricas)) {
      for (const [nombre,v] of Object.entries(indicadores)) filas.push([grupo, nombre, v]);
    }
    filas.push([], ['Folio','Fecha','Categoría','Origen','Detalle','Prioridad','Estado','Responsable']);
    for (const c of datos.casos) filas.push([c.id, fecha(c.fecha), tipos[c.tipo], c.origen, c.detalle, prioridades[c.prioridad], estados[c.estado], c.responsable]);
    filas.push([], ['Folio','Fecha','Autor','Estado','Prioridad','Responsable','Nota']);
    for (const c of datos.casos) for (const h of c.historial) filas.push([c.id, fecha(h.fecha), h.autor, estados[h.estado] || h.estado, prioridades[h.prioridad], h.responsable, h.nota]);
    // Los datos libres se tratan como texto también al abrir el archivo en Excel.
    const celda = valor => {
      const s = String(valor ?? '').replace(/[\r\n\t]+/g,' ').trim();
      return '"' + (/^[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"','""') + '"';
    };
    const texto = filas.map(fila => fila.map(celda).join(';')).join('\r\n');
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob(['\uFEFF',texto], { type:'text/csv;charset=utf-8' }));
    enlace.download = 'Rentacar-Soporte-' + new Date(datos.fecha).toLocaleDateString('sv-SE', {timeZone:'America/Santiago'}) + '.csv';
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 30000);
  };
  await actualizar();
}
