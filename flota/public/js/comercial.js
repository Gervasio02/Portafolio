// Rentacar — área comercial del portal unificado: publicaciones, cotizaciones, pedidos,
// entregas y devoluciones, empresas y apariencia. Reutiliza los endpoints /api/mercado/*;
// los permisos se validan en el servidor (ensureAdmin y rol en src/market.js y src/companies.js).

const M = (ruta) => '/mercado' + ruta;
const ESTADOS_PEDIDO = { reservada: 'Reserva temporal', pago_pendiente: 'Pago pendiente', pagada: 'Pagado', vencida: 'Reserva vencida',
  cancelada: 'Cancelado', revision: 'En revisión', reembolsada: 'Reembolsado', rechazada: 'Pago rechazado' };
const COLOR_PEDIDO = { pagada: 'b-verde', pago_pendiente: 'b-amarillo', reservada: 'b-amarillo', revision: 'b-amarillo',
  rechazada: 'b-rojo', vencida: 'b-gris', cancelada: 'b-gris', reembolsada: 'b-azul' };
const ENTREGA = { pendiente: 'Pendiente de entrega', entregado: 'Entregado', devuelto: 'Devuelto' };
const TIPOS_ENTREGA = { retiro_sucursal: 'Retiro en sucursal', entrega_domicilio: 'Entrega a domicilio' };
const PROVEEDORES = { mercadopago: 'Mercado Pago', flow: 'Flow' };
const TRANSMISIONES = ['Manual', 'Automática', 'Semiautomática', 'No aplica', 'Por confirmar'];
const COMBUSTIBLES_MERCADO = ['Bencina', 'Gasolina', 'Diésel', 'Híbrido', 'Eléctrico', 'Gas', 'No aplica', 'Por confirmar'];
const FOTOS_EJEMPLO = [['compacto', 'Auto compacto'], ['suv', 'SUV'], ['camioneta', 'Camioneta'], ['van', 'Van'], ['electrico', 'Eléctrico'], ['moto', 'Moto']];
const AVISOS = { solicitud_cliente: 'Aviso para el cliente', solicitud_empresa: 'Aviso para la empresa', cotizacion: 'Oferta para el cliente', pago_confirmado: 'Confirmación de pago' };

const horaChile = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' });
const fts = (ms) => ms && Number.isFinite(Number(ms)) ? horaChile.format(new Date(Number(ms))) : '—';
const clp = (n) => money(Number(n) || 0) + ' CLP';
const operacion = (o) => o.tipo === 'arriendo' ? 'Arriendo' : 'Compra';
const nombrePub = (p) => [p.marca, p.modelo].filter(Boolean).join(' ') || 'Vehículo sin nombre';
const estadoPedido = (o) => `<span class="badge ${COLOR_PEDIDO[o.estado] || ''}">${esc(ESTADOS_PEDIDO[o.estado] || o.estado)}</span>`;
const fdateEsc = (s) => esc(fdate(s));
const fechasPedido = (o) => o.tipo === 'arriendo' && o.desde ? `${fdateEsc(o.desde)} al ${fdateEsc(o.hasta)}${o.dias ? ` (${plural(o.dias, 'día')})` : ''}` : '';
const textoBusqueda = (...partes) => partes.filter((x) => x != null).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ficha = (pares) => `<dl class="ficha">${pares.filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
// Los folios (CF-…, SA-…, OF-…) distinguen mayúsculas: van en .folio para no transformarlos.
const folio = (id) => `<span class="folio">${esc(id)}</span>`;
const dlgHead = (kicker, titulo, extra = '', id = '') => `<div class="dlg-head"><div><h2>${titulo}</h2>${kicker ? `<p class="dlg-papel">${esc(kicker)}${id ? ' ' + folio(id) : ''}</p>` : ''}${extra}</div><button type="button" class="btn-sm btn-ghost dlg-x" data-close aria-label="Cerrar">Cerrar</button></div>`;

function estadoCotizacion(row) {
  if (row.pedido_estado === 'pagada') return ['Pagada', 'b-verde', 'pagada'];
  if (['vencida', 'cancelada'].includes(row.pedido_estado)) return ['Requiere nueva cotización', 'b-rojo', 'pendiente'];
  if (row.pedido_id) return ['Con pedido', 'b-azul', 'pedido'];
  if (!row.oferta) return row.cotizacion_total ? ['Requiere una nueva oferta', 'b-amarillo', 'pendiente'] : ['Pendiente de cotización', 'b-amarillo', 'pendiente'];
  return row.oferta.vence > Date.now() ? ['Cotización enviada', 'b-verde', 'enviada'] : ['Cotización vencida', 'b-gris', 'vencida'];
}
function estadoPublicacion(p) {
  if (p.retirado) return ['Vendido y retirado', 'b-gris', 'retirado'];
  if (p.arrendado) return ['Arrendado', 'b-azul', 'arrendado'];
  if (p.publicado && p.catalogo_activo === 0) return ['Empresa inactiva', 'b-amarillo', 'borrador'];
  if (p.publicado) return ['Publicado', 'b-verde', 'publicado'];
  if (p.revision_pendiente) return ['Pendiente de revisión', 'b-amarillo', 'borrador'];
  return ['Borrador', 'b-gris', 'borrador'];
}

// ---------- filtros de lista (chips + buscador) sin re-renderizar la vista ----------
function listado(cont, { items, chips, filtro = 'todos', buscar, fila, cabecera, vacio, columnas }) {
  let actual = chips.some(([id]) => id === filtro) ? filtro : 'todos', texto = '';
  cont.innerHTML = `<div class="toolbar list-tools"><div class="chips" role="group" aria-label="Filtrar">${chips.map(([id, label, fn]) =>
    `<button type="button" class="chip" data-f="${esc(id)}" aria-pressed="false">${esc(label)} <span class="c">${items.filter(fn).length}</span></button>`).join('')}</div>
    <input type="search" placeholder="Buscar…" aria-label="Buscar en la lista" autocomplete="off"></div>
    <div class="card pad-0"><div class="table-wrap"><table class="tabla-resp"><thead><tr>${cabecera}</tr></thead><tbody></tbody></table></div></div>`;
  const tbody = $('tbody', cont);
  const pintar = () => {
    const fn = chips.find(([id]) => id === actual)[2];
    const q = textoBusqueda(texto);
    const filas = items.filter(fn).filter((x) => !q || buscar(x).includes(q));
    tbody.innerHTML = filas.map(fila).join('') || `<tr><td colspan="${columnas}">${empty(vacio[0], vacio[1] || '')}</td></tr>`;
    $$('[data-f]', cont).forEach((b) => { b.classList.toggle('on', b.dataset.f === actual); b.setAttribute('aria-pressed', String(b.dataset.f === actual)); });
  };
  $$('[data-f]', cont).forEach((b) => b.onclick = () => { actual = b.dataset.f; pintar(); });
  $('input[type=search]', cont).addEventListener('input', debounce((e) => { texto = e.target.value; pintar(); }, 120));
  pintar();
}

// Acciones con data-* dentro de la vista y de los modales (una sola delegación).
document.addEventListener('click', async (event) => {
  const b = event.target.closest('[data-pedido],[data-cotizacion],[data-publicacion],[data-pub-editar],[data-empresa],[data-comprobante],[data-reenviar]');
  if (!b || !b.closest('#view, #modal')) return;
  const sub = !!b.closest('#modal');
  const d = b.dataset;
  try {
    if (d.pedido) await abrirPedido(d.pedido, { sub });
    else if (d.cotizacion) await abrirCotizacion(d.cotizacion, { sub });
    else if (d.publicacion) await abrirPublicacion(Number(d.publicacion), { sub });
    else if (d.pubEditar !== undefined) await editarPublicacion(d.pubEditar ? Number(d.pubEditar) : null, { sub });
    else if (d.empresa !== undefined) await editarEmpresa(d.empresa ? Number(d.empresa) : null, { sub });
    else if (d.comprobante) await abrirComprobante(d.comprobante, { sub });
    else if (d.reenviar) await reenviarAviso(b);
  } catch (error) { toastError(error); }
});

async function despuesDeAccion(msg, variante = 'exito') {
  if (msg) toast(msg, variante, variante === 'exito' ? 'Confirmación' : 'Atención');
  refrescarInsigniasComerciales();
  if (/^#\/(publicaciones|cotizaciones|pedidos|entregas|empresas|panel)\b/.test(location.hash || '#/panel')) await router();
}

// =====================================================================
// RESUMEN COMERCIAL (Panel) e insignias de la barra lateral
// =====================================================================
async function datosComerciales() {
  const [pedidos, publicaciones, solicitudes, operaciones] = await Promise.all([
    api(M('/pedidos')), api(M('/mis-publicaciones')), api(M('/solicitudes')), api(M('/operaciones'))]);
  return { pedidos, publicaciones, solicitudes, operaciones };
}
let insigniasT = 0;
async function refrescarInsigniasComerciales(datos) {
  if (!puede('admin')) return;
  try {
    if (!datos) {
      if (Date.now() - insigniasT < 1500) return;
      insigniasT = Date.now();
      const [solicitudes, operaciones] = await Promise.all([api(M('/solicitudes')), api(M('/operaciones'))]);
      datos = { solicitudes, operaciones };
    }
    const set = (id, n, t) => { const el = $('#' + id); if (el) { el.textContent = n || ''; el.title = n ? t : ''; } };
    set('navCotizaciones', datos.solicitudes.filter((r) => estadoCotizacion(r)[2] === 'pendiente').length, 'Cotizaciones por responder');
    set('navEntregas', datos.operaciones.length, 'Entregas y devoluciones pendientes');
  } catch { /* las insignias son informativas */ }
}
// Lo de hoy: cada fila es un papel que falta. Atrasados primero, después por fecha.
function papelesPendientes({ pedidos, solicitudes, operaciones }) {
  const hoy = Papeles.hoy();
  const filas = operaciones.map((o) => {
    const recibir = o.entrega === 'entregado';
    const dia = (recibir ? o.hasta : o.desde) || hoy;
    return { dia, papel: recibir ? 'Acta de devolución' : o.tipo === 'arriendo' ? 'Acta de entrega' : 'Entrega', titulo: `${recibir ? 'Recibir' : 'Entregar'} ${o.vehiculo}`,
      detalle: `${o.comprador}, ${o.tipo_entrega === 'entrega_domicilio' ? 'a domicilio en ' + o.comuna : 'en la sucursal de ' + o.comuna}`,
      nota: o.revision_operativa ? 'El auto sigue afuera: falta recibir el arriendo anterior.' : '', boton: recibir ? 'Recibir' : 'Entregar', attr: 'data-pedido', id: o.id };
  });
  for (const r of solicitudes.filter((x) => estadoCotizacion(x)[2] === 'pendiente')) filas.push({ dia: hoy, papel: 'Cotización', titulo: `Revisar la cotización de ${r.vehiculo}`,
    detalle: `${r.nombre}, recibida el ${fts(r.creado)}`, nota: '', boton: 'Revisar', attr: 'data-cotizacion', id: r.id });
  for (const o of pedidos.filter((x) => x.estado === 'revision')) filas.push({ dia: hoy, papel: 'Comprobante', titulo: `Revisar el pago de ${o.vehiculo}`,
    detalle: `${o.comprador}, ${money(o.total)}`, nota: '', boton: 'Abrir', attr: 'data-pedido', id: o.id });
  return filas.sort((x, y) => x.dia.localeCompare(y.dia));
}
async function montarResumenComercial() {
  if (!puede('admin')) return;
  const head = $('#view .page-head');
  if (!head) return;
  const caja = document.createElement('section');
  caja.className = 'pendientes';
  caja.setAttribute('aria-busy', 'true');
  caja.innerHTML = '<p class="muted">Buscando los papeles pendientes…</p>';
  head.after(caja);
  try {
    const d = await datosComerciales();
    if (!caja.isConnected) return;
    refrescarInsigniasComerciales(d);
    const hoy = Papeles.hoy(), filas = papelesPendientes(d);
    const deHoy = filas.filter((f) => f.dia <= hoy), despues = filas.filter((f) => f.dia > hoy);
    const fila = (f) => `<li class="${f.dia < hoy ? 'atrasado' : ''}"><span class="cuando">${f.dia < hoy ? 'Atrasado, ' + Papeles.dia(f.dia) : f.dia === hoy ? 'Hoy' : Papeles.dia(f.dia)}</span>
      <span class="que"><b>${esc(f.titulo)}</b><span>${esc(f.detalle)}</span>${f.nota ? `<span class="nota">${esc(f.nota)}</span>` : ''}</span>
      <span class="papel-nombre">${esc(f.papel)}</span>
      <button type="button" class="${f.dia <= hoy ? 'btn-primary' : ''}" ${f.attr}="${esc(f.id)}" aria-label="${esc(f.boton + ': ' + f.titulo)}">${esc(f.boton)}</button></li>`;
    const publicados = d.publicaciones.filter((p) => p.publicado && !p.retirado).length;
    caja.removeAttribute('aria-busy');
    caja.innerHTML = `<div class="carpeta-lengueta">Papeles por completar</div><div class="hoja">
      ${deHoy.length ? `<ul>${deHoy.map(fila).join('')}</ul>` : '<p class="nada">Nada pendiente para hoy. Lo próximo aparece abajo.</p>'}
      ${despues.length ? `<h2>Los próximos días</h2><ul>${despues.map(fila).join('')}</ul>` : ''}
      <p class="pie">${plural(d.pedidos.length, 'pedido')} en total y ${plural(publicados, 'auto publicado', 'autos publicados')}. <a href="#/pedidos">Ver pedidos</a> <a href="#/publicaciones">Ver publicaciones</a></p></div>`;
  } catch (error) {
    if (caja.isConnected) caja.innerHTML = `<p class="muted">No se pudieron cargar los arriendos. ${esc(error.message)}</p>`;
  }
}

// =====================================================================
// PUBLICACIONES
// =====================================================================
let PUBS = [], EMPRESAS = [];
async function viewPublicaciones(params) {
  [PUBS, EMPRESAS] = await Promise.all([api(M('/mis-publicaciones')), api(M('/empresas'))]);
  const empresaId = params.get('empresa');
  const items = empresaId ? PUBS.filter((p) => String(p.empresa_id || '') === empresaId) : PUBS;
  const empresa = empresaId && EMPRESAS.find((e) => String(e.id) === empresaId);
  view.innerHTML = pageHead('Publicaciones', 'Vehículos ofrecidos en el catálogo para arriendo, venta o ambos. Las tarifas son referenciales y en CLP.',
    '<button type="button" class="btn-primary" data-pub-editar="">Publicar vehículo</button>',
    empresa ? `Empresa: <b>${esc(empresa.razon_social)}</b>, <a href="#/publicaciones">ver todas</a>` : '') + '<div id="lista"></div>';
  const st = (p) => estadoPublicacion(p)[2];
  listado($('#lista'), {
    items, filtro: params.get('estado') || 'todos', columnas: 6,
    chips: [['todos', 'Todas', () => true], ['publicado', 'Publicadas', (p) => st(p) === 'publicado'], ['arrendado', 'Arrendadas', (p) => st(p) === 'arrendado'],
      ['borrador', 'Borradores', (p) => st(p) === 'borrador'], ['retirado', 'Vendidas', (p) => st(p) === 'retirado'],
      ['arriendo', 'En arriendo', (p) => p.renta], ['venta', 'En venta', (p) => p.venta]],
    buscar: (p) => textoBusqueda(p.marca, p.modelo, p.anio, p.patente, p.categoria, p.comuna, p.empresa_nombre),
    cabecera: '<th>Vehículo</th><th>Empresa</th><th>Modalidad y tarifa</th><th>Estado</th><th></th>',
    vacio: ['Sin publicaciones con ese filtro', 'Agregue un vehículo para publicarlo en arriendo, venta o ambas modalidades.'],
    fila: (p) => {
      const [txt, cls] = estadoPublicacion(p);
      return `<tr><td data-label="Vehículo"><div class="pub-cell"><img class="thumb" src="${esc(p.foto)}" alt="" loading="lazy" width="64" height="44"><span><b>${esc(nombrePub(p))}</b> <span class="muted">${esc(p.anio || '')}</span><span class="sub">${esc(p.categoria)}, ${esc(p.comuna)}${p.patente ? ', ' + esc(p.patente) : ''}</span></span></div></td>
        <td data-label="Empresa">${p.empresa_nombre ? esc(p.empresa_nombre) : '<span class="muted">Sin empresa</span>'}</td>
        <td data-label="Tarifa">${p.renta ? `<span class="nowrap">${money(p.tarifa)} / día</span>` : ''}${p.renta && p.venta ? '<br>' : ''}${p.venta ? `<span class="nowrap">${money(p.precio)} venta</span>` : ''}</td>
        <td data-label="Estado"><span class="badge ${cls}">${esc(txt)}</span></td>
        <td class="num acciones-fila"><button type="button" class="btn-sm" data-publicacion="${Number(p.id)}">Ver</button>${p.retirado ? '' : `<button type="button" class="btn-sm" data-pub-editar="${Number(p.id)}">Editar</button>`}</td></tr>`;
    },
  });
}

async function abrirPublicacion(id, { sub } = {}) {
  if (!PUBS.some((p) => p.id === id)) PUBS = await api(M('/mis-publicaciones'));
  const p = PUBS.find((x) => x.id === id);
  if (!p) throw new Error('La publicación ya no está disponible.');
  const [txt, cls] = estadoPublicacion(p);
  openModal(dlgHead('Publicación', esc(nombrePub(p)) + (p.anio ? ` <span class="muted">${esc(p.anio)}</span>` : ''), `<span class="badge ${cls}">${esc(txt)}</span>`) + `
    <div class="pub-detalle"><figure><img src="${esc(p.foto)}" alt="Foto de ${esc(nombrePub(p))}">${p.foto_referencial ? '<figcaption>Foto referencial</figcaption>' : ''}</figure>
    ${ficha([['Categoría', esc(p.categoria)], ['Comuna', esc(p.comuna)], ['Empresa', esc(p.empresa_nombre || 'Sin empresa')], ['Patente', esc(p.patente || '')],
      ['Transmisión', esc(p.transmision)], ['Combustible', esc(p.combustible)], ['Asientos', p.asientos ? esc(p.asientos) : 'Por confirmar'],
      ['Arriendo', p.renta ? `${clp(p.tarifa)} por día${p.tarifa_usd ? `, US$ ${nf(p.tarifa_usd)} informativo` : ''}` : 'No'],
      ['Km incluidos', p.renta ? nf(p.kilometros) + ' por día' : ''], ['Garantía', p.renta ? clp(p.garantia) + ' (aparte del arriendo)' : ''],
      ['Venta', p.venta ? clp(p.precio) : 'No'], ['Vendedor', esc(p.vendedor || 'Rentacar')]])}</div>
    ${p.descripcion ? `<p class="lead">${esc(p.descripcion)}</p>` : ''}
    ${p.foto_credito ? `<p class="small muted">Créditos de la foto: ${esc(p.foto_credito)}</p>` : ''}
    <div class="form-actions">
      <a class="btn" href="#/pedidos?publicacion=${Number(p.id)}" data-close>Pedidos de esta unidad</a>
      ${p.publicado && !p.retirado ? `<a class="btn" href="/?vehiculo=${Number(p.id)}" target="_blank" rel="noopener">Ver en catálogo</a>` : ''}
      ${p.retirado ? '' : `<button type="button" class="btn-primary" data-pub-editar="${Number(p.id)}">Editar publicación</button>`}
    </div>`, null, { wide: true, sub, noFocus: true });
}

function reducirFoto(file) {
  if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) return Promise.reject(new Error('Use una imagen JPEG, PNG o WebP de hasta 12 MB.'));
  return createImageBitmap(file).then((bitmap) => {
    try {
      const escala = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * escala));
      canvas.height = Math.max(1, Math.round(bitmap.height * escala));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return new Promise((resolve, reject) => canvas.toBlob((blob) => blob && blob.size <= 1_000_000 ? resolve(blob)
        : reject(new Error('No se pudo preparar la foto. Elija una imagen más pequeña.')), 'image/jpeg', 0.82));
    } finally { bitmap.close(); }
  });
}
async function subirFoto(id, blob) {
  let res;
  try { res = await fetch('/api' + M('/vehiculos/' + id + '/foto'), { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob }); }
  catch { throw new Error('No pudimos conectar con el portal para subir la foto.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'La foto no se pudo guardar.');
}

async function editarPublicacion(id, { sub } = {}) {
  const [lista, empresas, catalogo] = await Promise.all([id ? api(M('/mis-publicaciones')) : Promise.resolve(PUBS), api(M('/empresas')), api(M('/catalogo'))]);
  if (id) PUBS = lista;
  const p = id ? PUBS.find((x) => x.id === id) : {};
  if (!p) throw new Error('La publicación ya no está disponible.');
  const anioMax = new Date().getFullYear() + 2;
  const emp = empresas.filter((e) => e.activo || e.id === p.empresa_id).map((e) => [e.id, e.razon_social + (e.activo ? '' : ' (inactiva)')]);
  const chk = (name, label, on) => `<label class="check"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
  openModal(dlgHead(id ? 'Editar publicación' : 'Nueva publicación', id ? esc(nombrePub(p)) : 'Publicar vehículo') + `
    <form class="form" autocomplete="off" novalidate>
      <details class="form-sec" open><summary>1. Vehículo <span>marca, modelo, categoría</span></summary><div class="form">
        ${campo('Empresa propietaria', `<select name="empresa_id">${opt(emp, p.empresa_id, 'Sin empresa asociada')}</select>`, 'Opcional. Las unidades de una empresa inactiva no se muestran.')}
        ${campo('Marca <span class="req">*</span>', `<input name="marca" maxlength="40" required value="${esc(p.marca || '')}">`)}
        ${campo('Modelo <span class="req">*</span>', `<input name="modelo" maxlength="60" required value="${esc(p.modelo || '')}">`)}
        ${campo('Año <span class="req">*</span>', `<input name="anio" type="number" min="1900" max="${anioMax}" required value="${esc(p.anio ?? new Date().getFullYear())}">`)}
        ${campo('Categoría <span class="req">*</span>', `<select name="categoria" required>${opt(catalogo.categorias || [], p.categoria, '— Elegir —')}</select>`)}
        ${campo('Ciudad o comuna <span class="req">*</span>', `<input name="comuna" minlength="2" maxlength="65" required value="${esc(p.comuna || '')}" list="dl-comunas-com">`)}
        ${campo('Patente privada', `<input name="patente" maxlength="10" value="${esc(p.patente || '')}" class="mayus">`, 'No se muestra en el catálogo.')}
        ${campo('Transmisión <span class="req">*</span>', `<select name="transmision" required>${opt(TRANSMISIONES, p.transmision, '— Elegir —')}</select>`)}
        ${campo('Combustible <span class="req">*</span>', `<select name="combustible" required>${opt(COMBUSTIBLES_MERCADO, p.combustible, '— Elegir —')}</select>`)}
        ${campo('Asientos', `<input name="asientos" type="number" min="0" max="90" required value="${esc(p.asientos ?? 5)}">`, '0 si falta confirmar.')}
        <datalist id="dl-comunas-com">${(catalogo.comunas || []).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      </div></details>
      <details class="form-sec" open><summary>2. Oferta y tarifas <span>arriendo, venta, CLP</span></summary><div class="form">
        <fieldset class="span2 seg-checks"><legend>Modalidad</legend>${chk('renta', 'Arriendo', p.renta ?? true)}${chk('venta', 'Venta', p.venta)}${chk('publicado', 'Mostrar en el catálogo', p.publicado || !id)}${chk('arrendado', 'Arrendado (ocupado, sin cotizaciones)', p.arrendado)}</fieldset>
        ${campo('Tarifa referencial por día (CLP)', `<input name="tarifa" type="number" min="500" max="3000000" step="1" value="${esc(p.tarifa || '')}">`, '', 'f-renta')}
        ${campo('Tarifa informativa por día (USD)', `<input name="tarifa_usd" type="number" min="0" max="100000" step="1" value="${esc(p.tarifa_usd || '')}">`, 'Opcional.', 'f-renta')}
        ${campo('Garantía informativa (CLP)', `<input name="garantia" type="number" min="0" max="5000000" step="1" value="${esc(p.garantia ?? 0)}">`, 'Se informa aparte del arriendo.', 'f-renta')}
        ${campo('Km incluidos por día', `<input name="kilometros" type="number" min="0" max="3000" step="1" value="${esc(p.kilometros ?? 0)}">`, '', 'f-renta')}
        ${campo('Precio referencial de venta (CLP)', `<input name="precio" type="number" min="1000" max="500000000" step="1" value="${esc(p.precio || '')}">`, '', 'f-venta')}
      </div></details>
      <details class="form-sec" ${id ? '' : 'open'}><summary>3. Foto y descripción <span>imagen, créditos</span></summary><div class="form">
        ${campo('Foto referencial por defecto', `<select name="foto_ejemplo" required>${opt(FOTOS_EJEMPLO, p.foto_ejemplo, '— Elegir —')}</select>`)}
        ${campo('Foto del vehículo', '<input name="archivo_foto" type="file" accept="image/jpeg,image/png,image/webp">', 'Opcional. Se reduce a JPEG de hasta 1 MB.')}
        <div class="span2">${chk('foto_referencial', 'La foto cargada es referencial', p.foto?.startsWith('/fotos-renta/') && p.foto_referencial)}</div>
        ${campo('Créditos de la foto', `<input name="foto_credito" maxlength="1000" value="${esc(p.foto_credito || '')}">`, 'Opcional.', 'span2')}
        ${campo('Descripción del modelo', `<textarea name="descripcion" maxlength="1600" rows="3" placeholder="Una o dos frases sobre características verificadas.">${esc(p.descripcion || '')}</textarea>`, '', 'span2')}
      </div></details>
      <div class="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" data-close>Cancelar</button><button type="submit" class="btn-primary">Guardar publicación</button></div>
    </form>`, (d) => {
    const form = $('form', d);
    const precios = () => {
      const renta = form.elements.renta.checked, venta = form.elements.venta.checked, ocupado = form.elements.arrendado.checked;
      $$('.f-renta', form).forEach((l) => { l.hidden = !renta; $('input', l).disabled = !renta; });
      $$('.f-venta', form).forEach((l) => { l.hidden = !venta; $('input', l).disabled = !venta; });
      form.elements.tarifa.required = renta && !ocupado;
      form.elements.tarifa.min = ocupado ? '0' : '500';
      form.elements.precio.required = venta;
    };
    form.addEventListener('change', precios);
    precios();
    bindForm(d, async (data) => {
      if (!form.reportValidity()) throw new Error('Revise los campos marcados.');
      const archivo = data.archivo_foto;
      const foto = archivo?.size ? await reducirFoto(archivo) : null;
      delete data.archivo_foto;
      for (const f of ['renta', 'venta', 'publicado', 'arrendado', 'foto_referencial']) data[f] = form.elements[f].checked;
      if (!data.renta && !data.venta) throw new Error('Seleccione Arriendo, Venta o ambas modalidades.');
      for (const f of ['tarifa', 'tarifa_usd', 'precio', 'garantia', 'kilometros', 'asientos', 'anio']) data[f] = Number(data[f] || 0);
      if ((data.renta && !data.arrendado && data.tarifa <= 0) || (data.venta && data.precio <= 0)) throw new Error('Ingrese un precio mayor a cero para cada modalidad seleccionada.');
      const guardada = await api(M('/vehiculos' + (id ? '/' + id : '')), { method: id ? 'PUT' : 'POST', body: data });
      let aviso = '';
      if (foto) { try { await subirFoto(guardada.id || id, foto); } catch (e) { aviso = 'Guardamos la publicación, pero la foto no se pudo guardar: ' + e.message; } }
      cerrarTodosLosModales();
      await despuesDeAccion(aviso || (id ? 'Publicación actualizada.' : 'Publicación guardada.'), aviso ? 'aviso' : 'exito');
    });
  }, { wide: true, sub, noFocus: !!id });
}

// =====================================================================
// COTIZACIONES
// =====================================================================
async function viewCotizaciones(params, id) {
  const filas = await api(M('/solicitudes'));
  view.innerHTML = pageHead('Cotizaciones', 'Solicitudes de arriendo y compra. Revise cada una, su oferta vigente (48 horas) y sus avisos por correo.') + '<div id="lista"></div>';
  const st = (r) => estadoCotizacion(r)[2];
  listado($('#lista'), {
    items: filas, filtro: params.get('estado') || 'todos', columnas: 6,
    chips: [['todos', 'Todas', () => true], ['pendiente', 'Por responder', (r) => st(r) === 'pendiente'], ['enviada', 'Enviadas', (r) => st(r) === 'enviada'],
      ['pedido', 'Con pedido', (r) => st(r) === 'pedido'], ['pagada', 'Pagadas', (r) => st(r) === 'pagada'], ['vencida', 'Vencidas', (r) => st(r) === 'vencida']],
    buscar: (r) => textoBusqueda(r.id, r.vehiculo, r.nombre, r.correo, r.telefono, r.comuna),
    cabecera: '<th>Recibida</th><th>Cliente</th><th>Vehículo y fechas</th><th>Estado</th><th class="num">Total</th><th></th>',
    vacio: ['Sin cotizaciones con ese filtro', 'Las solicitudes de los clientes aparecerán aquí.'],
    fila: (r) => {
      const [txt, cls] = estadoCotizacion(r);
      return `<tr><td data-label="Recibida" class="small nowrap">${fts(r.creado)}</td>
        <td data-label="Cliente"><b>${esc(r.nombre)}</b><span class="sub">${esc(r.correo)}</span></td>
        <td data-label="Vehículo"><b>${esc(r.vehiculo)}</b><span class="sub">${esc(operacion(r))}, ${esc(r.comuna)}${r.tipo === 'arriendo' || r.desde ? ', ' + fdateEsc(r.desde) + ' al ' + fdateEsc(r.hasta) : ''}</span></td>
        <td data-label="Estado"><span class="badge ${cls}">${esc(txt)}</span></td>
        <td data-label="Total" class="num">${r.oferta ? money(r.oferta.total) : r.cotizacion_total ? money(r.cotizacion_total) : '—'}</td>
        <td class="num acciones-fila"><button type="button" class="btn-sm ${st(r) === 'pendiente' ? 'btn-primary' : ''}" data-cotizacion="${esc(r.id)}">Ver</button></td></tr>`;
    },
  });
  // Se limpia el folio del hash para que un router() posterior no vuelva a abrir el modal.
  if (id) { history.replaceState(null, '', '#/cotizaciones'); await abrirCotizacion(id); }
}

function avisosHTML(notificaciones, folio) {
  if (!notificaciones?.length) return '<p class="muted small">Sin avisos registrados.</p>';
  return `<div class="list">${notificaciones.map((n) => `<div class="item"><span class="grow"><b>${esc(AVISOS[n.tipo] || n.tipo)}</b>
    <span class="sub">${esc(n.folio || folio)}, ${esc(n.estado)}, ${plural(n.intentos || 0, 'intento')}${n.causa === 'ENVIO_SIN_CONFIRMACION' ? ', Envío sin confirmación: revise el registro del proveedor de correo' : ''}</span></span>
    ${n.puede_reintentar ? `<button type="button" class="btn-sm" data-reenviar="${esc(n.folio || folio)}" data-tipo="${esc(n.tipo)}" data-version="${esc(n.version)}">Reenviar</button>` : ''}</div>`).join('')}</div>`;
}

async function abrirCotizacion(id, { sub, reemplazar } = {}) {
  const r = await api(M('/solicitudes/' + encodeURIComponent(id)));
  const [txt, cls] = estadoCotizacion(r);
  const o = r.oferta;
  // La emisión manual de ofertas queda fuera de esta versión: el portal solo muestra la oferta emitida.
  openModal(dlgHead('Cotización', esc(r.vehiculo), `<span class="badge ${cls}">${esc(txt)}</span>`, r.id) + `
    <div class="grid cols-2e">
      <section><h3>Solicitud</h3>${ficha([['Operación', esc(operacion(r))], ['Comuna de entrega', esc(r.comuna)],
        ['Retiro', r.desde ? fdateEsc(r.desde) : ''], ['Devolución', r.hasta ? fdateEsc(r.hasta) : ''], ['Entrega', esc(TIPOS_ENTREGA[o?.tipo_entrega || r.tipo_entrega] || '')],
        ['Recibida', fts(r.creado)]])}</section>
      <section><h3>Cliente</h3>${ficha([['Nombre', esc(r.nombre)], ['Correo', r.correo ? `<a href="mailto:${esc(r.correo)}">${esc(r.correo)}</a>` : ''],
        ['Teléfono', r.telefono ? `<a href="tel:${esc(r.telefono)}">${esc(r.telefono)}</a>` : '']])}</section>
    </div>
    ${o ? `<section class="oferta"><h3>Oferta vigente ${folio(o.id)}</h3>${ficha([['Total', `<b>${clp(o.total)}</b>`],
      ['Extras', esc(o.extras || 'Sin extras') + (o.extras_total ? ', ' + clp(o.extras_total) + ' incluidos' : '')], ['Garantía separada', clp(o.garantia)],
      ['Entrega a domicilio', o.cargo_entrega ? `${clp(o.cargo_entrega)}, ${esc(o.calle)} ${esc(o.numero)}` : ''], ['Vigencia', 'hasta ' + fts(o.vence)]])}</section>` : ''}
    ${o ? '' : '<p class="form-note">Esta solicitud no tiene una oferta vigente. La emisión manual de cotizaciones no está disponible en esta versión del portal.</p>'}
    <section class="mt"><h3>Avisos por correo</h3>${avisosHTML(r.notificaciones, r.id)}</section>
    <div class="form-actions">${r.pedido_id ? `<button type="button" class="btn" data-pedido="${esc(r.pedido_id)}">Ver pedido</button>` : ''}<button type="button" data-close>Cerrar</button></div>`,
  null, { wide: true, sub, reemplazar, noFocus: true });
}

async function reenviarAviso(b) {
  b.disabled = true;
  try {
    const n = await api(M('/solicitudes/' + encodeURIComponent(b.dataset.reenviar) + '/reenviar'), { method: 'POST', body: { tipo: b.dataset.tipo, version: Number(b.dataset.version) } });
    toast(n?.estado === 'enviada' ? 'Aviso reenviado.' : 'El aviso sigue pendiente. Revise el proveedor de correo.', n?.estado === 'enviada' ? 'exito' : 'aviso');
    const enModal = b.closest('#modal');
    if (enModal) await abrirCotizacion(b.dataset.reenviar, { reemplazar: true });
    refrescarInsigniasComerciales();
    if (!enModal) await router();
  } finally { b.disabled = false; }
}

// =====================================================================
// PEDIDOS / ENTREGAS Y DEVOLUCIONES
// =====================================================================
function filaPedido(o) {
  return `<tr class="${o.revision_operativa ? 'fila-alerta' : ''}"><td data-label="Creado" class="small nowrap">${fts(o.creado)}</td>
    <td data-label="Cliente"><b>${esc(o.comprador)}</b>${o.folio ? `<span class="sub">Folio ${esc(o.folio)}</span>` : ''}</td>
    <td data-label="Vehículo"><b>${esc(o.vehiculo)}</b><span class="sub">${esc(operacion(o))}, ${esc(o.comuna)}${fechasPedido(o) ? ', ' + fechasPedido(o) : ''}</span>${o.revision_operativa ? '<span class="sub tag-warn">Revisión operativa: devolución anterior pendiente</span>' : ''}</td>
    <td data-label="Estado">${estadoPedido(o)}${o.estado === 'pagada' && ENTREGA[o.entrega] ? `<span class="sub">${esc(ENTREGA[o.entrega])}</span>` : ''}</td>
    <td data-label="Total" class="num">${money(o.total)}</td>
    <td class="num acciones-fila"><button type="button" class="btn-sm ${o.puede_entregar || o.puede_devolver ? 'btn-primary' : ''}" data-pedido="${esc(o.id)}">${o.puede_entregar ? 'Entregar' : o.puede_devolver ? 'Recibir' : 'Ver'}</button>${o.estado === 'pagada' ? `<button type="button" class="btn-sm" data-comprobante="${esc(o.id)}">Comprobante</button>` : ''}</td></tr>`;
}
const CAB_PEDIDOS = '<th>Creado</th><th>Cliente</th><th>Vehículo</th><th>Estado</th><th class="num">Total</th><th></th>';

async function viewPedidos(params, id) {
  let pedidos = await api(M('/pedidos'));
  const pub = params.get('publicacion');
  if (pub) pedidos = pedidos.filter((o) => String(o.publicacion_id) === pub);
  view.innerHTML = pageHead('Pedidos', 'Pedidos generados desde cotizaciones confirmadas. El monto mostrado es el emitido en la oferta.', '',
    pub ? `Filtrado por publicación #${esc(pub)}, <a href="#/pedidos">ver todos</a>` : '') + '<div id="lista"></div>';
  listado($('#lista'), {
    items: pedidos, filtro: params.get('estado') || 'todos', columnas: 6, cabecera: CAB_PEDIDOS, fila: filaPedido,
    chips: [['todos', 'Todos', () => true], ['pagada', 'Pagados', (o) => o.estado === 'pagada'],
      ['pendiente', 'Por pagar', (o) => ['reservada', 'pago_pendiente'].includes(o.estado)], ['revision', 'En revisión', (o) => ['revision', 'rechazada'].includes(o.estado)],
      ['cerrado', 'Vencidos o cancelados', (o) => ['vencida', 'cancelada', 'reembolsada'].includes(o.estado)],
      ['arriendo', 'Arriendos', (o) => o.tipo === 'arriendo'], ['venta', 'Ventas', (o) => o.tipo === 'venta']],
    buscar: (o) => textoBusqueda(o.id, o.folio, o.comprador, o.vehiculo, o.comuna, o.solicitud_id),
    vacio: ['Sin pedidos con ese filtro', 'Los pedidos de los clientes aparecerán aquí.'],
  });
  if (id) { history.replaceState(null, '', '#/pedidos'); await abrirPedido(id); }
}

let entregasTimer = 0;
async function viewEntregas() {
  const pedidos = await api(M('/operaciones'));
  view.innerHTML = pageHead('Entregas y devoluciones', 'Pedidos pagados por entregar y arriendos por recibir. La lista se actualiza cada 30 segundos.',
    '<button type="button" id="bRecargarEntregas">Actualizar</button>') + '<div id="lista"></div>';
  listado($('#lista'), {
    items: pedidos, columnas: 6, cabecera: CAB_PEDIDOS, fila: filaPedido,
    chips: [['todos', 'Todas', () => true], ['entregar', 'Por entregar', (o) => o.entrega === 'pendiente'], ['devolver', 'Por recibir', (o) => o.entrega === 'entregado'],
      ['revision', 'Revisión operativa', (o) => o.revision_operativa]],
    buscar: (o) => textoBusqueda(o.id, o.folio, o.comprador, o.vehiculo, o.comuna),
    vacio: ['Sin entregas pendientes', 'Los pedidos con pago confirmado aparecerán aquí hasta completar su entrega o devolución.'],
  });
  $('#bRecargarEntregas').onclick = () => router();
  clearInterval(entregasTimer);
  entregasTimer = setInterval(() => {
    if (!location.hash.startsWith('#/entregas')) { clearInterval(entregasTimer); return; }
    if (!document.hidden && $('#modal').hidden && !view.contains(document.activeElement)) router();
  }, 30_000);
}

async function abrirPedido(id, { sub, reemplazar } = {}) {
  const o = await api(M('/pedidos/' + encodeURIComponent(id)));
  const acciones = [
    o.puede_entregar ? `<button type="button" class="btn-primary" data-accion="entregar">Confirmar entrega</button>` : '',
    o.puede_devolver ? `<button type="button" class="btn-primary" data-accion="devolver">Confirmar devolución</button>` : '',
    o.estado === 'pago_pendiente' ? '<button type="button" data-accion="actualizar">Consultar pago</button>' : '',
    o.puede_cancelar ? '<button type="button" class="btn-danger" data-accion="cancelar">Cancelar pedido</button>' : '',
    o.estado === 'pagada' ? `<button type="button" data-comprobante="${esc(o.id)}">Ver comprobante</button>` : '',
    o.solicitud_id ? `<button type="button" data-cotizacion="${esc(o.solicitud_id)}">Ver cotización</button>` : '',
  ].join('');
  const notas = [
    o.revision_operativa ? '<div class="aviso" data-variante="aviso"><strong>Revisión operativa</strong><p>El vehículo sigue pendiente de devolución del arriendo anterior. Confirme esa devolución antes de entregar.</p></div>' : '',
    o.estado === 'revision' ? '<p class="form-note">El pago quedó en revisión manual. El vehículo aún no quedó reservado.</p>' : '',
    o.estado === 'rechazada' ? '<p class="form-note">La pasarela rechazó el pago. Mientras el pedido esté vigente, el cliente puede reintentar.</p>' : '',
    o.estado === 'vencida' && o.proveedor ? '<p class="form-note">Venció el plazo de pago. Si el cliente ve un cargo, verifíquelo en la pasarela de pago.</p>' : '',
  ].join('');
  const papel = o.puede_devolver ? 'Acta de devolución' : o.puede_entregar && o.tipo === 'arriendo' ? 'Acta de entrega' : 'Carpeta del pedido';
  openModal(dlgHead(papel, esc(o.vehiculo), estadoPedido(o) + (o.estado === 'pagada' && ENTREGA[o.entrega] ? ` <span class="badge b-azul">${esc(ENTREGA[o.entrega])}</span>` : ''), o.id) + `
    ${Papeles.tira(o)}
    <p class="sigue">${esc(Papeles.sigue(o, false))}</p>
    ${notas}${revisionAuto(o)}
    <div class="grid cols-2e">
      <section><h3>Arriendo</h3>${ficha([['Operación', esc(operacion(o))], ['Comuna', esc(o.comuna)], ['Fechas', fechasPedido(o)], ['Entrega', esc(TIPOS_ENTREGA[o.tipo_entrega] || '')],
        ['Dirección', o.cargo_entrega ? `${esc(o.calle)} ${esc(o.numero)}, ${esc(o.comuna)}` : ''], ['Cargo por entrega', o.cargo_entrega ? clp(o.cargo_entrega) : ''],
        ['Extras', o.extras ? esc(o.extras) + (o.extras_total ? ', ' + clp(o.extras_total) : '') : ''],
        ['Total', `<b>${clp(o.total)}</b>`], ['Garantía separada', o.garantia ? clp(o.garantia) : '']])}</section>
      <section><h3>Cliente y pago</h3>${ficha([['Cliente', esc(o.comprador)], ['Correo', o.correo_comprador ? `<a href="mailto:${esc(o.correo_comprador)}">${esc(o.correo_comprador)}</a>` : ''],
        ['Teléfono', o.telefono_comprador ? `<a href="tel:${esc(o.telefono_comprador)}">${esc(o.telefono_comprador)}</a>` : ''],
        ['Medio de pago', esc(PROVEEDORES[o.proveedor] || o.proveedor || '')], ['Referencia', esc(o.referencia || '')], ['Folio', esc(o.folio || '')],
        ['Creado', fts(o.creado)], ['Pago confirmado', o.pagado ? fts(o.pagado) : ''], ['Vence', o.vence && !o.pagado ? fts(o.vence) : '']])}</section>
    </div>
    ${o.oferta_id ? `<p class="small muted">Solicitud ${esc(o.solicitud_id)}, oferta ${esc(o.oferta_id)}, pedido ${esc(o.id)}</p>` : ''}
    <div class="form-actions">${acciones}<button type="button" data-close>Cerrar</button></div>`, (d) => {
    $$('[data-accion]', d).forEach((b) => b.onclick = () => accionPedido(o, b.dataset.accion, b));
  }, { wide: true, sub, reemplazar, noFocus: true });
}

// Lista para recorrer el auto junto al cliente. Es una ayuda en pantalla: no se guarda ni bloquea la confirmación.
function revisionAuto(o) {
  if (o.tipo !== 'arriendo' || !(o.puede_entregar || o.puede_devolver)) return '';
  const puntos = o.puede_entregar ? ['Rayas y golpes que ya tiene', 'Combustible y kilómetros', 'Luces, neumáticos y rueda de repuesto', 'Documentos del auto', 'Licencia del conductor']
    : ['Rayas o golpes nuevos', 'Combustible y kilómetros', 'Luces y neumáticos', 'Documentos y llaves', 'Objetos olvidados'];
  return `<fieldset class="revision"><legend>${o.puede_entregar ? 'Estado del auto al salir' : 'Estado del auto al volver'}</legend>
    ${puntos.map((p) => `<label class="check"><input type="checkbox"> ${p}</label>`).join('')}
    <p class="form-note">Lista para revisar el auto con el cliente. Las marcas no se guardan.</p></fieldset>`;
}

async function accionPedido(o, accion, boton) {
  const textos = {
    entregar: ['Confirmar entrega', `¿Confirma que el vehículo <b>${esc(o.vehiculo)}</b> ya fue entregado a <b>${esc(o.comprador)}</b>?`, 'Confirmar entrega'],
    devolver: ['Confirmar devolución', `¿Confirma que el vehículo <b>${esc(o.vehiculo)}</b> ya fue devuelto?`, 'Confirmar devolución'],
    cancelar: ['Cancelar pedido', `¿Cancelar este pedido de <b>${esc(o.vehiculo)}</b>? El vehículo quedará disponible para otras personas.`, 'Cancelar pedido'],
  };
  try {
    if (accion === 'actualizar') {
      boton.disabled = true;
      try { await api(M('/pedidos/' + encodeURIComponent(o.id) + '/actualizar'), { method: 'POST', body: {} }); }
      finally { boton.disabled = false; }
    } else {
      const [t, msg, ok] = textos[accion];
      if (!(await confirmDialog(t, msg, ok, accion === 'cancelar', { sub: true }))) return;
      await api(M('/pedidos/' + encodeURIComponent(o.id) + (accion === 'cancelar' ? '/cancelar' : '/entrega')), { method: 'POST', body: accion === 'cancelar' ? {} : { accion } });
    }
    await abrirPedido(o.id, { reemplazar: true });
    await despuesDeAccion({ entregar: 'Entrega registrada.', devolver: 'Devolución registrada.', cancelar: 'Pedido cancelado.', actualizar: 'Estado del pago consultado.' }[accion]);
  } catch (error) { toastError(error, 'No se pudo actualizar el pedido'); }
}

// Modo de la pasarela (live, sandbox, demo…). Si la consulta falla no se guarda: se reintenta la próxima vez.
let MODO_PAGOS = null;
async function modoPagos() {
  if (MODO_PAGOS === null) { try { MODO_PAGOS = (await api(M('/catalogo'))).modo || ''; } catch { return ''; } }
  return MODO_PAGOS;
}
// Todo comprobante que no sea de modo `live` lleva el aviso, también al imprimir o guardar PDF.
function avisoModoPago(modo) {
  if (modo === 'live') return '';
  return modo ? `<p class="form-note aviso-prueba"><b>Comprobante de prueba.</b> Generado en modo ${esc(modo)}, sin cobro real.</p>`
    : '<p class="form-note aviso-prueba"><b>Modo de pago no confirmado.</b> No use este documento como constancia de cobro hasta verificarlo en la pasarela.</p>';
}
async function abrirComprobante(id, { sub } = {}) {
  const [o, modo] = await Promise.all([api(M('/pedidos/' + encodeURIComponent(id) + '/comprobante')), modoPagos()]);
  const campos = [['Comprobante', o.folio], ['Pedido', o.id], ['Solicitud', o.solicitud_id], ['Oferta', o.oferta_id], ['Vehículo', o.vehiculo], ['Operación', operacion(o)],
    ['Comuna', o.comuna], ['Entrega', TIPOS_ENTREGA[o.tipo_entrega]], ['Dirección de entrega', o.cargo_entrega ? o.calle + ' ' + o.numero : ''],
    ['Cargo por entrega', o.cargo_entrega ? clp(o.cargo_entrega) : ''], ['Cliente', o.comprador], ['Atención', 'Rentacar'],
    ['Fechas', o.tipo === 'arriendo' && o.desde ? `${fdate(o.desde)} a ${fdate(o.hasta)}` : ''], ['Medio de pago', PROVEEDORES[o.proveedor]],
    ['Referencia', o.referencia], ['Confirmación', fts(o.pagado)], ['Total pagado', clp(o.total)], ['Garantía separada', o.garantia ? clp(o.garantia) : '']];
  const html = avisoModoPago(modo) + `<dl class="ficha comprobante">${campos.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  openModal(dlgHead('Comprobante de pago', esc(o.folio || o.id)) + html +
    '<div class="form-actions"><button type="button" data-close>Cerrar</button><button type="button" class="btn-primary" data-imprimir>Imprimir o guardar PDF</button></div>', (d) => {
    $('[data-imprimir]', d).onclick = () => {
      let area = $('#printArea');
      if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.append(area); }
      area.innerHTML = '<h2>Comprobante de pago de Rentacar</h2>' + html;
      requestAnimationFrame(() => window.print());
    };
  }, { sub, noFocus: true });
}
window.addEventListener('afterprint', () => { $('#printArea')?.remove(); });

// =====================================================================
// EMPRESAS
// =====================================================================
async function viewEmpresas() {
  [EMPRESAS, PUBS] = await Promise.all([api(M('/empresas')), api(M('/mis-publicaciones'))]);
  const unidades = (e) => PUBS.filter((p) => p.empresa_id === e.id && !p.retirado).length;
  view.innerHTML = pageHead('Empresas', 'Empresas dueñas de flota. Las unidades de una empresa inactiva dejan de mostrarse en el catálogo.',
    '<button type="button" class="btn-primary" data-empresa="">Agregar empresa</button>') + '<div id="lista"></div>';
  listado($('#lista'), {
    items: EMPRESAS, columnas: 5,
    chips: [['todos', 'Todas', () => true], ['activa', 'Activas', (e) => e.activo], ['inactiva', 'Inactivas', (e) => !e.activo]],
    buscar: (e) => textoBusqueda(e.razon_social, e.rut, e.email, e.telefono, e.direccion),
    cabecera: '<th>Razón social</th><th>Contacto</th><th class="num">Unidades</th><th>Estado</th><th></th>',
    vacio: ['Aún no hay empresas', 'Agregue una empresa para asociarla al inventario.'],
    fila: (e) => `<tr><td data-label="Empresa"><b>${esc(e.razon_social)}</b><span class="sub">RUT ${esc(e.rut)}</span></td>
      <td data-label="Contacto">${esc(e.email || 'Correo no informado')}<span class="sub">${esc(e.telefono || 'Teléfono no informado')}${e.direccion ? ', ' + esc(e.direccion) : ''}</span></td>
      <td data-label="Unidades" class="num"><a href="#/publicaciones?empresa=${Number(e.id)}">${nf(unidades(e))}</a></td>
      <td data-label="Estado">${e.activo ? '<span class="badge b-verde">Activa</span>' : '<span class="badge b-gris">Inactiva</span>'}</td>
      <td class="num acciones-fila"><button type="button" class="btn-sm" data-empresa="${Number(e.id)}">Editar</button></td></tr>`,
  });
}

async function editarEmpresa(id, { sub } = {}) {
  if (id && !EMPRESAS.some((e) => e.id === id)) EMPRESAS = await api(M('/empresas'));
  const e = id ? EMPRESAS.find((x) => x.id === id) : {};
  if (!e) throw new Error('La empresa ya no está disponible.');
  openModal(dlgHead(id ? 'Editar empresa' : 'Nueva empresa', id ? esc(e.razon_social) : 'Agregar empresa') + `
    <form class="form" autocomplete="off">
      ${campo('Razón social <span class="req">*</span>', `<input name="razon_social" minlength="3" maxlength="140" required value="${esc(e.razon_social || '')}">`, '', 'span2')}
      ${campo('RUT de empresa <span class="req">*</span>', `<input name="rut" maxlength="12" placeholder="88.888.888-8" required value="${esc(e.rut || '')}">`)}
      ${campo('Teléfono', `<input name="telefono" type="tel" maxlength="20" value="${esc(e.telefono || '')}">`, 'Opcional.')}
      ${campo('Correo de contacto', `<input name="email" type="email" maxlength="254" value="${esc(e.email || '')}">`, 'Opcional.')}
      ${campo('Dirección', `<input name="direccion" maxlength="200" value="${esc(e.direccion || '')}">`, 'Opcional.')}
      <label class="check span2"><input type="checkbox" name="activo" ${e.activo ?? true ? 'checked' : ''}> Empresa activa</label>
      <div class="form-error span2" role="alert"></div>
      <div class="form-actions span2">${id ? `<a class="btn" href="#/publicaciones?empresa=${Number(e.id)}" data-close>Ver sus publicaciones</a>` : ''}<button type="button" data-close>Cancelar</button><button type="submit" class="btn-primary">Guardar empresa</button></div>
    </form>`, (d) => {
    bindForm(d, async (data) => {
      data.activo = $('[name=activo]', d).checked;
      await api(M('/empresas' + (id ? '/' + id : '')), { method: id ? 'PUT' : 'POST', body: data });
      cerrarTodosLosModales();
      await despuesDeAccion(id ? 'Empresa actualizada.' : 'Empresa creada.');
    });
  }, { wide: true, sub });
}

// =====================================================================
// APARIENCIA (temas de temporada) — la lógica vive en /js/apariencia.js
// =====================================================================
function viewApariencia() {
  view.innerHTML = pageHead('Apariencia', 'Temas de temporada del sitio público. El calendario se repite cada año y cambia a medianoche, hora de Santiago. Fuera de temporada se muestra el diseño habitual.') + `
    <div class="apariencia-vista">
      <div class="card editor-toolbar"><div><span id="fecha" class="muted small">Estado actual</span><strong id="estado">Cargando…</strong></div>
        <div class="actions"><button type="button" id="auto" disabled>Usar calendario automático</button><button type="button" id="normal" disabled>Volver al diseño habitual</button></div></div>
      <p id="aviso" role="status" class="ap-aviso"></p>
      <section class="card intensidad-card"><div><h2>Animación de la portada</h2>
        <p class="hint">Efectos animados de la temporada activa (nieve, fuegos, pétalos…). Quien tenga activado “reducir movimiento” en su equipo siempre la verá sin animación.</p></div>
        <div class="intensidad-opciones" role="group" aria-label="Intensidad de la animación">
          <button type="button" data-intensidad="completa" disabled><strong>Completa</strong><span>Todos los efectos</span></button>
          <button type="button" data-intensidad="suave" disabled><strong>Suave</strong><span>Menos partículas y estallidos</span></button>
          <button type="button" data-intensidad="sin" disabled><strong>Sin animación</strong><span>Solo colores, foto y adornos</span></button>
        </div></section>
      <div class="grid cols-2e">
        <section class="card"><h2>Programación anual</h2><div id="lista"></div></section>
        <section class="card"><h2>Vista previa</h2>
          <div id="preview" class="preview"><div class="preview-brand">Rentacar</div><div class="preview-client"><div class="preview-copy"><strong id="titulo"></strong><small id="fiesta"></small></div></div></div>
          <p id="descripcion" class="hint"></p><button type="button" class="btn-primary" id="manual" disabled>Activar manualmente</button>
          <p class="hint">La activación manual suspende el calendario hasta que vuelva a elegir el modo automático.</p></section>
      </div>
      <dialog id="editar" class="ap-dialog" aria-labelledby="nombre"><form id="fechas">
        <h2 id="nombre"></h2><p id="original" class="hint"></p>
        <label id="regla" class="check" hidden><input type="checkbox" id="fines"> Usar los dos últimos fines de semana completos de mayo cada año</label>
        <fieldset><legend>Activar desde las 00:00</legend><select aria-label="Día inicial" id="diaInicio"></select><select aria-label="Mes inicial" id="mesInicio"></select></fieldset>
        <fieldset><legend>Último día activo, incluido</legend><select aria-label="Día final" id="diaFin"></select><select aria-label="Mes final" id="mesFin"></select></fieldset>
        <p id="resumen"></p><label class="check"><input type="checkbox" id="habilitado"> Incluir en el calendario automático</label>
        <p><button type="button" id="restaurar" class="btn-sm">Restaurar fechas originales</button></p>
        <p role="alert" id="error" class="form-error"></p>
        <div class="form-actions"><button type="button" id="cancelar">Cancelar</button><button class="btn-primary" id="guardar">Guardar fechas</button></div>
      </form></dialog>
      <dialog id="confirmar" class="ap-dialog" aria-labelledby="confirmTitle"><form method="dialog"><h2 id="confirmTitle"></h2><p id="confirmText"></p>
        <div class="form-actions"><button value="cancel">Cancelar</button><button value="ok" class="btn-primary">Confirmar cambio</button></div></form></dialog>
    </div>`;
  if (typeof window.montarApariencia !== 'function' || !globalThis.TEMPORADAS) {
    $('#aviso').textContent = 'No se pudo cargar el editor de temporadas. Recargue la página.';
    return;
  }
  window.montarApariencia();
}
