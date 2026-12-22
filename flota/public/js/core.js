// Control de Flota — núcleo: utilidades, API, sesión, modales, ayudas y tema.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');

// ---------- formato ----------
const esc = (s) => s == null ? '' : String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const money = (n) => n == null ? '—' : '$' + nf(Math.round(n));
const moneyC = (n) => {
  if (n == null) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return '$' + nf(n / 1e9, 2) + ' mil M';
  if (a >= 999_500) return '$' + nf(n / 1e6, 1) + ' M';
  if (a >= 1e3) return '$' + nf(n / 1e3, 0) + ' mil';
  return '$' + nf(n);
};
const km = (n) => n == null ? '—' : nf(n) + ' km';
const fdate = (s) => s ? s.slice(0, 10).split('-').reverse().join('/') : '—';
const iso = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
// "Hoy" es la fecha del servidor (Chile): desde otro huso el navegador puede ir un día adelante.
let HOY = null;
const hoyLocal = () => { const [y, m, d] = (HOY || iso(new Date())).split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => HOY || iso(new Date());
const monthStart = (o = 0) => { const d = hoyLocal(); return iso(new Date(d.getFullYear(), d.getMonth() + o, 1)); };
const monthEnd = (o = 0) => { const d = hoyLocal(); return iso(new Date(d.getFullYear(), d.getMonth() + o + 1, 0)); };
const parseNum = (s) => { const n = FlotaValidacion.numero(s); return Number.isFinite(n) ? n : null; };
const hace = (dias) => dias == null ? 'nunca' : dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
const plural = (n, s, p) => `${nf(n)} ${n === 1 ? s : (p || s + 's')}`;
const sinDato = (x) => !x || /^(sin datos|desconocid[oa])$/i.test(x);
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- piezas visuales reutilizables ----------
const ICONOS = {
  mas: '<path d="M12 5v14M5 12h14"/>',
  odometro: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="m12 14 4-4.5"/><circle cx="12" cy="14" r="1.2"/>',
  alerta: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  lapiz: '<path d="m4 20 1-4.5L16.5 4 20 7.5 8.5 19z"/><path d="m14 6.5 3.5 3.5"/>',
  basura: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.2 11v5.5M13.8 11v5.5"/>',
  bajar: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  llave: '<path d="M14.8 6.2a4.3 4.3 0 0 0-5.6 5.6L3.8 17.200a2 2 0 0 0 3 3l5.400-5.400a4.300 4.300 0 0 0 5.600-5.600l-2.700 2.700-2.700-.700-.700-2.700z"/>',
  documento: '<path d="M6 3.500h8.500L18.500 7.500v13H6z"/><path d="M14 3.500V8h4.500M9 12h6.500M9 15.500h6.500"/>',
  persona: '<circle cx="12" cy="8" r="3.800"/><path d="M4.500 20c.600-4 3.600-5.800 7.500-5.800s6.900 1.800 7.500 5.800"/>',
  auto: '<path d="M3.500 16.500v-3.700L6 8h9l3.500 4.300 2 .700v3.500zM11 8v4.300M4.500 12.300h14"/><circle cx="7.500" cy="17" r="1.800"/><circle cx="16.500" cy="17" r="1.800"/>',
  calendario: '<path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500V8M15.500 3.500V8"/>',
  lista: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  pesos: '<path d="M15.800 8.300c-.500-1.500-2-2.200-3.800-2.200-2.200 0-3.900 1-3.900 2.900 0 4.200 8 1.900 8 6 0 1.900-1.800 3-4.100 3-2.100 0-3.700-.900-4.200-2.600M12 3.500v17"/>',
  ok: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8v.1"/>',
  volver: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  repetir: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4h-4"/>',
};
const ico = (n) => `<svg class="ico-linea" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONOS[n]}</svg>`;
// Patente dibujada como placa: las dos primeras parejas separadas y la tercera aparte.
const placa = (p, clase = '') => `<span class="patente ${clase}">${esc(/^[A-Z0-9]{6}$/.test(p) ? p.replace(/(..)(..)(..)/, '$1·$2·$3') : p)}</span>`;
const enlacePlaca = (id, p) => `<a class="enlace-placa" href="#/vehiculos/${id}" aria-label="Abrir ficha de ${esc(p)}">${placa(p)}</a>`;
const CAT_COLOR = { Combustible: 'var(--s1)', Mantenimiento: 'var(--s2)', Reparaciones: 'var(--s3)', 'Neumáticos': 'var(--s4)', 'Seguros y permisos': 'var(--s5)', Otros: 'var(--s6)' };
const CATS = Object.keys(CAT_COLOR);
const catTag = (c) => `<span class="cat"><i style="background:${CAT_COLOR[c] || 'var(--muted)'}"></i>${esc(c)}</span>`;
const NIVELES = { critica: ['Crítica', '!'], alta: ['Alta', '!'], media: ['Media', 'i'], baja: ['Baja', '·'] };
const nivelBadge = (n) => `<span class="lvl lvl-${n}"><i>${NIVELES[n][1]}</i>${NIVELES[n][0]}</span>`;
const SEM = {
  rojo: ['Requiere acción', 'Tiene al menos un problema crítico: mantención o documento vencido, licencia vencida…'],
  amarillo: ['Revisar pronto', 'Algo está por vencer o fuera de lo normal: documento por vencer, km desactualizado, consumo alto…'],
  verde: ['Al día', 'Sin problemas pendientes.'],
  gris: ['Inactivo', 'Vehículo dado de baja temporal o definitivamente. No genera alertas de mantención ni de documentos.'],
};
const semBadge = (s) => `<span class="sem sem-${s}" data-tip="${esc(SEM[s][1])}"><span class="dot dot-${s}"></span>${SEM[s][0]}</span>`;
const estadoBadge = (e) => `<span class="badge ${e === 'Activo' ? 'b-verde' : e === 'Inactivo' ? 'b-gris' : 'b-amarillo'}">${esc(e)}</span>`;
const nombreVeh = (v) => sinDato(v.marca) ? '<span class="missing">Marca sin registrar</span>' : `${esc(v.marca)} ${v.modelo ? esc(v.modelo) : '<span class="missing">modelo s/d</span>'}`;
const help = (texto) => `<span class="help" tabindex="0" role="img" aria-label="Ayuda" data-tip="${esc(texto)}">?</span>`;
function diasBadge(dias, fecha) {
  if (dias == null) return '<span class="badge b-gris">Sin fecha</span>';
  const f = fecha ? ` · ${fdate(fecha)}` : '';
  if (dias < 0) return `<span class="badge b-rojo">Vencido hace ${plural(-dias, 'día')}${f}</span>`;
  if (dias <= 30) return `<span class="badge b-amarillo">Vence ${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`}${f}</span>`;
  return `<span class="badge b-verde">Vigente${f}</span>`;
}
function empty(titulo, texto = '', accion = '') { return `<div class="empty"><b>${titulo}</b>${texto}${accion ? `<div style="margin-top:12px">${accion}</div>` : ''}</div>`; }
// Recuadro de ayuda que el usuario puede cerrar (se recuerda en este navegador)
function callout(id, html, icono = 'info', cls = '') {
  try { if (localStorage.getItem('oculto:' + id)) return ''; } catch { }
  return `<div class="callout ${cls}" data-callout="${id}">${ico(icono)}<div>${html}</div><button type="button" class="btn-sm btn-ghost close" aria-label="Ocultar esta ayuda" data-dismiss-callout>✕</button></div>`;
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-dismiss-callout]');
  if (!button) return;
  const callout = button.closest('[data-callout]');
  try { localStorage.setItem('oculto:' + callout.dataset.callout, '1'); } catch { }
  callout.remove();
});

// ---------- notificación breve ----------
function toast(detalle, variante = 'exito', titulo = 'Confirmación') {
  const caja = $('#toast');
  clearTimeout(caja._t);
  escribirAviso(caja, { detalle, titulo, variante });
  if (variante === 'exito') caja._t = setTimeout(() => { caja.hidden = true; }, 6500);
}

function toastError(error, contexto = 'No se pudo completar la acción') {
  if (error.status === 401) return;
  toast(error.message, error.status === 403 ? 'aviso' : 'error',
    error.codigo === 'SIN_PERMISO' ? 'Permiso insuficiente' : contexto);
}

$('#dismissToast').addEventListener('click', () => { $('#toast').hidden = true; });

window.addEventListener('unhandledrejection', (event) => {
  if (!event.reason?.apiError) return;
  event.preventDefault();
  toastError(event.reason);
});

// ---------- tooltips (data-tip) ----------
(function tooltips() {
  const tip = $('#tip');
  const show = (el, x, y) => {
    tip.innerHTML = esc(el.dataset.tip); tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let left = x + 12, top = y + 14;
    if (left + r.width > innerWidth - 8) left = innerWidth - r.width - 8;
    if (top + r.height > innerHeight - 8) top = y - r.height - 10;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  };
  document.addEventListener('mouseover', (e) => { const el = e.target.closest('[data-tip]'); if (el) show(el, e.clientX, e.clientY); });
  document.addEventListener('mouseout', (e) => { if (e.target.closest('[data-tip]')) tip.hidden = true; });
  document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left, r.bottom); } });
  document.addEventListener('focusout', (e) => { if (e.target.closest('[data-tip]')) tip.hidden = true; });
  document.addEventListener('click', (e) => { const el = e.target.closest('.help[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left, r.bottom); } });
})();

// ---------- API ----------
async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: opts.raw ? { 'Content-Type': 'text/plain' } : { 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : opts.raw ? opts.body : JSON.stringify(opts.body),
    });
  } catch { throw Object.assign(new Error('No pudimos conectar con el portal. Revise su conexión y vuelva a intentarlo.'), { apiError: true }); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !opts.noAuthRedirect) mostrarLogin();
  if (!res.ok) throw Object.assign(new Error(data.error || 'El servidor no completó la operación. Intente nuevamente.'), { status: res.status, codigo: data.codigo, apiError: true });
  return data;
}
let OPC = null, OPC_T = 0;
// Se renueva cada 20 s: así un formulario ve los vehículos y conductores que otro usuario acaba de crear.
async function opciones(force) {
  if (!OPC || force || Date.now() - OPC_T > 20_000) { OPC = await api('/opciones'); HOY = OPC.hoy; OPC_T = Date.now(); }
  return OPC;
}
async function refrescarDatos() {
  OPC = null;
  await opciones();
  actualizarBuscador();
  refreshBadge();
}
async function refreshBadge() {
  try { const a = await api('/alertas'); const n = a.filter((x) => x.nivel === 'critica').length; $('#navAlertas').textContent = n || ''; $('#navAlertas').setAttribute('aria-label', plural(n, 'alerta crítica', 'alertas críticas')); } catch { }
}

// ---------- sesión y permisos ----------
let ME = null;
const puede = (p) => !!ME && ME.permisos.includes(p);
const ROL_NOMBRE = { admin: 'Administrador', editor: 'Operador', lector: 'Consulta' };
function aplicarUsuario() {
  for (const p of ['editar', 'eliminar', 'admin']) document.body.classList.toggle('no-' + p, !puede(p));
  $('#uNombre').textContent = ME.nombre;
  $('#uRol').textContent = `${ME.usuario} · ${ROL_NOMBRE[ME.rol]}`;
  $('#uAvatar').textContent = ME.nombre.trim().charAt(0).toUpperCase();
  $('#bPass').hidden = !!ME.demo;
  $('#bLogout').textContent = ME.demo ? 'Salir de la demostración' : 'Cerrar sesión';
  $('#demoBarra').hidden = !ME.demo;
  if (!ME.demo) return;
  $$('#demoBarra [data-perfil]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.perfil === ME.rol)));
  $('#demoPuede').textContent = {
    admin: 'Ve todo: registra, elimina, administra usuarios y revisa quién hizo qué.',
    editor: 'Registra y corrige el trabajo diario. No elimina ni administra usuarios.',
    lector: 'Mira y descarga reportes, sin cambiar datos. Pensado para gerencia.',
  }[ME.rol];
}
function mostrarLogin(causa = 'sesion-vencida') { location.replace('/acceso#' + causa); }

// ---------- modal ----------
// Deja el foco dentro de la ventana abierta y lo devuelve al cerrarla.
function atraparFoco(e, caja) {
  if (e.key !== 'Tab') return;
  const focos = $$('a[href], button, input, select, textarea, summary, [tabindex="0"]', caja).filter((x) => !x.disabled && x.offsetParent !== null);
  if (!focos.length) return;
  const primero = focos[0], ultimo = focos.at(-1);
  if (!caja.contains(document.activeElement)) { e.preventDefault(); primero.focus(); }
  else if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
  else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
}
let modalOnKey = null, modalOrigen = null, modalEditado = false;
function cerrarModal() {
  const m = $('#modal');
  if (m.hidden) return;
  m.hidden = true; m.innerHTML = ''; modalEditado = false;
  document.removeEventListener('keydown', modalOnKey);
  $('.layout').inert = false;
  if (modalOrigen?.isConnected) modalOrigen.focus();
  modalOrigen = null;
}
async function intentarCerrarModal() {
  if (modalEditado && !(await confirmDialog('¿Descartar lo que escribió?', 'Los datos de este formulario todavía no se guardan.', 'Descartar'))) return;
  cerrarModal();
}
function openModal(html, onMount, opts = {}) {
  const origen = $('#modal').hidden ? document.activeElement : modalOrigen;
  cerrarModal();
  modalOrigen = origen;
  const m = $('#modal');
  m.innerHTML = `<div class="dialog ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modalTitulo" tabindex="-1">${html}</div>`;
  $('h2', m).id = 'modalTitulo';
  m.hidden = false;
  $('.layout').inert = true;
  modalOnKey = (e) => {
    if (!$('#confirma').hidden) return;
    if (e.key === 'Escape') void intentarCerrarModal();
    atraparFoco(e, m.firstElementChild);
  };
  document.addEventListener('keydown', modalOnKey);
  m.oninput = () => { modalEditado = !!$('form', m); };
  m.onmousedown = (e) => { if (e.target === m) void intentarCerrarModal(); };
  $$('[data-close]', m).forEach((b) => b.addEventListener('click', cerrarModal));
  const first = $('.dialog input:not([type=hidden]):not([disabled]), .dialog select, .dialog textarea', m);
  if (!opts.noFocus) setTimeout(() => (first || m.firstElementChild)?.focus(), 40);
  onMount && onMount(m.firstElementChild, cerrarModal);
}
// Pregunta encima de lo que haya abierto: un formulario a medio llenar no se pierde al responder.
function confirmDialog(title, msg, okLabel = 'Eliminar', peligro = true) {
  return new Promise((resolve) => {
    const c = $('#confirma'), origen = document.activeElement;
    c.innerHTML = `<div class="dialog confirma" role="alertdialog" aria-modal="true" aria-labelledby="confirmaTitulo" aria-describedby="confirmaTexto">
      <h2 id="confirmaTitulo">${esc(title)}</h2><p class="lead" id="confirmaTexto">${msg}</p>
      <div class="form-actions"><button type="button" data-no>Cancelar</button><button type="button" class="${peligro ? 'btn-peligro' : 'btn-primary'}" data-si>${esc(okLabel)}</button></div></div>`;
    c.hidden = false;
    const fin = (valor) => {
      c.hidden = true; c.innerHTML = '';
      document.removeEventListener('keydown', tecla, true);
      if (origen?.isConnected) origen.focus();
      resolve(valor);
    };
    const tecla = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); return; }
      atraparFoco(e, c.firstElementChild);
    };
    document.addEventListener('keydown', tecla, true);
    $('[data-no]', c).onclick = () => fin(false);
    $('[data-si]', c).onclick = () => fin(true);
    c.onmousedown = (e) => { if (e.target === c) fin(false); };
    $('[data-no]', c).focus();
  });
}
// En pantallas angostas cada fila se muestra como tarjeta: la celda necesita el nombre de su columna.
function etiquetarTablas() {
  for (const tabla of $$('.table-wrap table')) {
    const titulos = $$('thead th', tabla).map((th) => (th.dataset.titulo || th.textContent).replace(/[▲▼]/g, '').trim());
    tabla.setAttribute('role', 'table');
    for (const tr of $$('tbody tr:not([role])', tabla)) {
      tr.setAttribute('role', 'row');
      [...tr.cells].forEach((td, i) => { td.setAttribute('role', 'cell'); if (titulos[i]) td.dataset.label = titulos[i]; });
    }
  }
}
new MutationObserver(etiquetarTablas).observe(view, { childList: true, subtree: true });
function formData(form) { const o = {}; for (const [k, v] of new FormData(form)) o[k] = v; return o; }
// Envía un formulario mostrando errores en línea; si el servidor pide confirmación (422) pregunta al usuario
function bindForm(d, submit) {
  const form = $('form', d);
  const err = $('.form-error', d);
  err.tabIndex = -1;
  form.addEventListener('invalid', (event) => {
    if (event.target === form.querySelector(':invalid')) err.textContent = mensajeCampo(event.target);
  }, true);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', form);
    if (btn.disabled) return;
    btn.disabled = true;
    err.textContent = '';
    try { await submit(formData(form)); }
    catch (ex) { err.textContent = ex.message; err.focus(); }
    finally { btn.disabled = false; }
  });
}
async function conConfirmacion(fn) {
  try { return await fn(false); }
  catch (e) {
    if (e.status !== 422) throw e;
    const ok = await confirmDialog('¿El kilometraje es correcto?', esc(e.message), 'Sí, guardar', false);
    if (!ok) throw new Error('Revise el kilometraje ingresado.');
    return fn(true);
  }
}

// ---------- buscador global ----------
function actualizarBuscador() {
  if (!OPC) return;
  $('#dl-global').innerHTML = OPC.vehiculos.map((v) => `<option value="${esc(v.patente)}">${esc(sinDato(v.marca) ? 'Sin marca' : v.marca + ' ' + (v.modelo || ''))}</option>`).join('')
    + OPC.conductores.filter((c) => c.activo).map((c) => `<option value="${esc(c.nombre)}">Conductor</option>`).join('');
}
function buscarGlobal(texto) {
  texto = texto.trim(); if (!texto || !OPC) return;
  const t = texto.toUpperCase().replace(/[\s.-]+/g, '');
  const v = OPC.vehiculos.find((x) => x.patente === t);
  if (v) { location.hash = '#/vehiculos/' + v.id; $('#gSearch').value = ''; return; }
  const c = OPC.conductores.find((x) => x.nombre.toLowerCase() === texto.toLowerCase());
  if (c) { location.hash = '#/conductores?q=' + encodeURIComponent(c.nombre); $('#gSearch').value = ''; return; }
  location.hash = '#/vehiculos?q=' + encodeURIComponent(texto); $('#gSearch').value = '';
}
$('#gSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') buscarGlobal(e.target.value); });
$('#gSearch').addEventListener('change', (e) => { if (OPC && OPC.vehiculos.some((v) => v.patente === e.target.value)) buscarGlobal(e.target.value); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $('#modal').hidden) { e.preventDefault(); $('#gSearch').focus(); }
});
