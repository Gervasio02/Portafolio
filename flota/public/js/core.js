// Rentacar — núcleo: utilidades, API, sesión, modales, ayudas y tema.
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
  if (a >= 1e6) return '$' + nf(n / 1e6, 1) + ' M';
  if (a >= 1e3) return '$' + nf(n / 1e3, 0) + ' mil';
  return '$' + nf(n);
};
const km = (n) => n == null ? '—' : nf(n) + ' km';
const fdate = (s) => s ? s.slice(0, 10).split('-').reverse().join('/') : '—';
const iso = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const todayISO = () => iso(new Date());
const monthStart = (o = 0) => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + o, 1)); };
const monthEnd = (o = 0) => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + o + 1, 0)); };
const parseNum = (s) => { const n = FlotaValidacion.numero(s); return Number.isFinite(n) ? n : null; };
const hace = (dias) => dias == null ? 'nunca' : dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
const plural = (n, s, p) => `${nf(n)} ${n === 1 ? s : (p || s + 's')}`;
const sinDato = (x) => !x || /^(sin datos|desconocid[oa])$/i.test(x);
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- piezas visuales reutilizables ----------
const CAT_COLOR = { Combustible: 'var(--s1)', Mantenimiento: 'var(--s2)', Reparaciones: 'var(--s3)', 'Neumáticos': 'var(--s4)', 'Seguros y permisos': 'var(--s5)', Otros: 'var(--s6)' };
const CATS = Object.keys(CAT_COLOR);
const catTag = (c) => `<span class="cat"><i data-fondo="${CAT_COLOR[c] || 'var(--muted)'}"></i>${esc(c)}</span>`;
// La CSP del panel no permite atributos style: los anchos y colores calculados viajan en data-ancho,
// data-fondo y data-relleno, y aquí se aplican por CSSOM (permitido) solo si el valor es válido.
const COLOR_SEGURO = /^(#[\da-f]{3,8}|var\(--[a-z\d-]+\))$/i;
function aplicarEstilos(raiz) {
  const nodos = raiz.matches?.('[data-ancho],[data-fondo],[data-relleno]') ? [raiz] : [];
  nodos.push(...raiz.querySelectorAll('[data-ancho],[data-fondo],[data-relleno]'));
  for (const el of nodos) {
    const { ancho, fondo, relleno } = el.dataset;
    if (ancho !== undefined) {
      const n = Number.parseFloat(ancho);
      el.style.width = (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0) + '%';
    }
    if (fondo && COLOR_SEGURO.test(fondo)) el.style.background = fondo;
    if (relleno && COLOR_SEGURO.test(relleno)) el.style.fill = relleno;
    el.removeAttribute('data-ancho'); el.removeAttribute('data-fondo'); el.removeAttribute('data-relleno');
  }
}
new MutationObserver((cambios) => {
  for (const c of cambios) for (const n of c.addedNodes) if (n.nodeType === 1) aplicarEstilos(n);
}).observe(document.documentElement, { childList: true, subtree: true });
const NIVELES = { critica: ['Crítica', '!'], alta: ['Alta', '!'], media: ['Media', 'i'], baja: ['Baja', '·'] };
const nivelBadge = (n) => `<span class="lvl lvl-${n}"><i>${NIVELES[n][1]}</i>${NIVELES[n][0]}</span>`;
const SEM = {
  rojo: ['Requiere acción', 'Tiene al menos un problema crítico: mantención o documento vencido, licencia vencida…'],
  amarillo: ['Revisar pronto', 'Algo está por vencer o fuera de lo normal: documento por vencer, km desactualizado, consumo alto…'],
  verde: ['Al día', 'Sin problemas pendientes.'],
  gris: ['Inactivo', 'Vehículo dado de baja temporal o definitivamente; no genera alertas.'],
};
const semBadge = (s) => `<span class="sem sem-${s}" data-tip="${esc(SEM[s][1])}"><span class="dot dot-${s}"></span>${SEM[s][0]}</span>`;
const estadoBadge = (e) => `<span class="badge ${e === 'Activo' ? 'b-verde' : e === 'Inactivo' ? 'b-gris' : 'b-amarillo'}">${esc(e)}</span>`;
const nombreVeh = (v) => sinDato(v.marca) ? '<span class="missing">Marca sin registrar</span>' : `${esc(v.marca)} ${v.modelo ? esc(v.modelo) : '<span class="missing">modelo s/d</span>'}`;
const help = (texto) => `<span class="help" tabindex="0" role="img" aria-label="Ayuda" data-tip="${esc(texto)}">?</span>`;
function diasBadge(dias, fecha) {
  if (dias == null) return '<span class="badge b-gris">Sin fecha</span>';
  const f = fecha ? `, ${fdate(fecha)}` : '';
  if (dias < 0) return `<span class="badge b-rojo">Vencido hace ${-dias} d${f}</span>`;
  if (dias <= 30) return `<span class="badge b-amarillo">Vence en ${dias} d${f}</span>`;
  return `<span class="badge b-verde">Vigente${f}</span>`;
}
function empty(titulo, texto = '', accion = '') { return `<div class="empty"><b>${titulo}</b>${texto}${accion ? `<div class="m-t12">${accion}</div>` : ''}</div>`; }
// Recuadro de ayuda que el usuario puede cerrar (se recuerda en este navegador)
function callout(id, html, cls = '') {
  try { if (localStorage.getItem('oculto:' + id)) return ''; } catch { }
  return `<div class="callout ${cls}" data-callout="${id}"><div>${html}</div><button type="button" class="btn-sm btn-ghost close" title="Ocultar esta ayuda" data-dismiss-callout>Ocultar</button></div>`;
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
  if (!OPC || force || Date.now() - OPC_T > 20_000) { OPC = await api('/opciones'); OPC_T = Date.now(); }
  return OPC;
}
async function refrescarDatos() {
  OPC = null;
  await opciones();
  actualizarBuscador();
  refreshBadge();
}
async function refreshBadge() {
  try { const a = await api('/alertas'); const n = a.filter((x) => x.nivel === 'critica').length; $('#navAlertas').textContent = n || ''; } catch { }
}

// ---------- sesión y permisos ----------
let ME = null;
const puede = (p) => !!ME && ME.permisos.includes(p);
const ROL_NOMBRE = { admin: 'Administrador', editor: 'Vendedor', lector: 'Cliente' };
function aplicarUsuario() {
  for (const p of ['editar', 'eliminar', 'admin']) document.body.classList.toggle('no-' + p, !puede(p));
  $('#uNombre').textContent = ME.nombre;
  $('#uRol').textContent = `${ME.usuario}, ${ROL_NOMBRE[ME.rol]}`;
  $('#uAvatar').textContent = ME.nombre.trim().charAt(0).toUpperCase();
}
function mostrarLogin(causa = 'sesion-vencida') { location.replace('/acceso#' + causa); }

// ---------- modal (con submodales apilados) ----------
// openModal(html, onMount, { sub: true }) abre un submodal encima del actual; al cerrarlo vuelve el anterior.
// Sin `sub`, cierra todo lo abierto y abre un modal nuevo (comportamiento original).
const modalPila = [];
function modalArriba() { return modalPila[modalPila.length - 1] || null; }
function cerrarTodosLosModales() {
  const m = $('#modal');
  while (modalPila.length) {
    const item = modalPila.pop();
    item.el.remove();
    item.onClose?.();
  }
  m.hidden = true; m.innerHTML = '';
}
function cerrarModal() {
  const top = modalPila.pop();
  if (top) {
    top.el.remove();
    top.onClose?.();
  }
  const previo = modalArriba();
  if (previo) {
    previo.el.hidden = false;
    (previo.foco?.isConnected ? previo.foco : previo.el).focus?.({ preventScroll: true });
    return;
  }
  const m = $('#modal'); m.hidden = true; m.innerHTML = '';
}
document.addEventListener('keydown', (e) => {
  const top = modalArriba();
  if (e.key === 'Escape' && top && !top.bloqueado && !$('#modal').hidden) { e.preventDefault(); cerrarModal(); }
});
function openModal(html, onMount, opts = {}) {
  const m = $('#modal');
  // `reemplazar`: vuelve a pintar el diálogo superior en el mismo nivel (p. ej. tras una acción).
  if (opts.reemplazar && modalPila.length) {
    const top = modalPila.pop();
    top.el.remove();
    top.onClose?.();
    opts = { ...opts, sub: modalPila.length > 0 };
  }
  if (!opts.sub || !modalPila.length) cerrarTodosLosModales();
  else {
    const previo = modalArriba();
    previo.foco = document.activeElement;
    previo.el.hidden = true;
  }
  const el = document.createElement('div');
  el.className = 'dialog' + (opts.wide ? ' wide' : '') + (opts.sub ? ' subdialog' : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.tabIndex = -1;
  el.innerHTML = (opts.sub && modalPila.length ? '<button type="button" class="btn-sm btn-ghost dlg-back" data-close>← Volver</button>' : '') + html;
  m.append(el);
  m.hidden = false;
  modalPila.push({ el, bloqueado: !!opts.bloqueado, onClose: opts.onClose });
  m.onmousedown = (e) => { const top = modalArriba(); if (e.target === m && top && !top.bloqueado) cerrarModal(); };
  $$('[data-close]', el).forEach((b) => b.addEventListener('click', cerrarModal));
  const first = $('input:not([type=hidden]):not([disabled]), select, textarea', el);
  if (first && !opts.noFocus) setTimeout(() => first.focus(), 40);
  else setTimeout(() => el.focus({ preventScroll: true }), 40);
  onMount && onMount(el, cerrarModal);
}
function confirmDialog(title, msg, okLabel = 'Eliminar', peligro = true, opts = {}) {
  return new Promise((resolve) => {
    let resuelto = false;
    const fin = (v) => { if (!resuelto) { resuelto = true; resolve(v); } };
    openModal(`<h2>${esc(title)}</h2><p class="lead">${msg}</p><div class="form-actions"><button data-close>Cancelar</button><button class="${peligro ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel)}</button></div>`,
      (d) => {
        $('[data-ok]', d).onclick = () => { fin(true); cerrarModal(); };
      }, { noFocus: false, sub: !!opts.sub, onClose: () => fin(false) });
  });
}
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
    const ok = window.confirm(e.message + '\n\n¿Está seguro de que el número es correcto?');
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
