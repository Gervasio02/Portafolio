// Guía de la muestra: una hoja de ruta por cuenta, con una tarea real de principio a fin.
// Cada paso avanza cuando la persona hace la acción. El avance queda en este navegador.
'use strict';
(() => {
  const vacio = () => ({ usuario: null, activo: null, paso: 0, abierta: false, hechos: [], ofrecidos: [], entregado: null });
  let estado = vacio();
  const panel = '/app#/panel', cuenta = '/mi-cuenta', catalogo = '/?seccion=flota&tipo=arriendo#catalogo';
  const hizo = (metodo, patron, extra = () => true) => (a) => a.ok && a.metodo === metodo && patron.test(a.ruta) && extra(a);
  const comprobante = hizo('GET', /\/pedidos\/CF-[a-f0-9]+\/comprobante$/);
  const pagado = hizo('POST', /\/pedidos\/CF-[a-f0-9]+\/simular$/, (a) => a.datos?.estado === 'pagada');

  // hacer: qué hacer. porque: para qué sirve. ver: controles del paso, el primero que esté a la vista.
  // ir: dónde está si no se ve. visto: la pantalla ya muestra el paso hecho. al: una llamada al servidor lo completó.
  const recorridos = {
    nuevo: { usuario: 'cliente.nuevo', titulo: 'Arrendar un auto de principio a fin', pasos: [
      { hacer: 'Elige lugar y fechas, y presiona «Ver autos con el total».', porque: 'Con las fechas puestas, cada auto muestra lo que cuesta el arriendo completo.', ver: ['#searchForm'], ir: ['/', 'Ir a la portada'],
        visto: (q, url) => url.searchParams.get('seccion') === 'flota' && url.searchParams.has('desde') && url.searchParams.has('hasta') },
      { hacer: 'Elige un auto y presiona «Cotizar».', porque: 'Los autos están ordenados por uso, con maletas y licencia, para descartar rápido.', ver: ['#catalogo [data-vehicle]'], ir: [catalogo, 'Ir al catálogo'], visto: (q) => q('#bookingForm') },
      { hacer: 'Revisa el total y envía la cotización.', porque: 'Es el primer papel del arriendo: deja por escrito el auto, las fechas y el valor.', ver: ['#bookingForm button[type="submit"]'], ir: [catalogo, 'Ir al catálogo'], al: hizo('POST', /\/cotizar-invitado$/) },
      { hacer: 'Abre el correo y presiona «Revisar y confirmar».', porque: 'El enlace del correo comprueba que la cotización es tuya. Aquí el correo es simulado.', correo: true, visto: (q) => q('#guestConfirmation') },
      { hacer: 'Escribe un nombre y un teléfono, y continúa al pago.', porque: 'Son los datos de quien retira el auto. Puedes inventarlos.', ver: ['#guestConfirmation'], correo: true, al: hizo('POST', /\/confirmar-invitado$/) },
      { hacer: 'Elige un medio y simula un pago aprobado.', porque: 'El auto queda reservado cuando el pago se confirma. No hay cobro real.', ver: ['#approvePayment', '#checkoutForm button[type="submit"]', '[data-order-pay]'], ir: [cuenta, 'Ir a mi cuenta'], al: pagado },
      { hacer: 'Abre el comprobante.', porque: 'Con él retiras el auto. Queda guardado en tu carpeta, junto a los otros papeles.', ver: ['#dialogBody [data-receipt]', '[data-receipt]'], ir: [cuenta, 'Ir a mi cuenta'], al: comprobante },
    ] },
    cliente: { usuario: 'cliente', titulo: 'Seguir un arriendo y pagar el próximo', pasos: [
      { hacer: 'Abre la carpeta del auto que tienes ahora.', porque: 'Cada arriendo es una carpeta. La tira de papeles dice en qué va y qué falta.', ver: ['.carpeta:has([data-entrega="entregado"]) [data-order]'], ir: [cuenta, 'Ir a mi cuenta'], visto: (q) => q('#dialogBody [data-entrega="entregado"]') },
      { hacer: 'Abre su comprobante.', porque: 'Ahí está lo que pagaste, la garantía y el folio para hablar con la oficina.', ver: ['#dialogBody [data-receipt]', '.carpeta:has([data-entrega="entregado"]) [data-receipt]'], ir: [cuenta, 'Ir a mi cuenta'], al: comprobante },
      { hacer: 'Pasa a «Mis cotizaciones» y abre la que sigue vigente.', porque: 'El precio se mantiene hasta su vencimiento, aunque la tarifa cambie.', ver: ['#quoteForm button[type="submit"]', '[data-quote][data-vigente]', '[data-account-tab="solicitudes"]'], ir: [cuenta + '?tab=solicitudes', 'Ir a mis cotizaciones'], visto: (q) => q('#quoteForm button[type="submit"]') },
      { hacer: 'Confírmala, elige un medio y simula un pago aprobado.', porque: 'Con el pago, la cotización pasa a ser una reserva. No hay cobro real.', ver: ['#approvePayment', '#checkoutForm button[type="submit"]', '#quoteForm button[type="submit"]', '[data-quote][data-vigente]', '[data-order-pay]'], ir: [cuenta + '?tab=solicitudes', 'Ir a mis cotizaciones'], al: pagado },
      { hacer: 'Abre el comprobante del nuevo arriendo.', porque: 'La carpeta nueva queda con la fecha de entrega y lo que falta.', ver: ['#dialogBody [data-receipt]', '[data-receipt]'], ir: [cuenta, 'Ir a mi cuenta'], al: comprobante },
    ] },
    administrador: { usuario: 'administrador', titulo: 'Entregar un auto y recibir otro', pasos: [
      { hacer: 'Revisa la cotización que está en la lista de hoy.', porque: 'Muestra qué pidió el cliente, el total ofrecido y si le llegó el aviso.', ver: ['.pendientes [data-cotizacion]'], ir: [panel, 'Ir a Hoy'], al: hizo('GET', /\/solicitudes\/SA-[a-f0-9]+$/) },
      { hacer: 'Cierra la cotización y presiona «Entregar» en la lista de hoy.', porque: 'Abre el acta de entrega: quién retira, dónde y qué revisar en el auto.', ver: ['.pendientes button[aria-label^="Entregar"]'], ir: [panel, 'Ir a Hoy'], visto: (q) => q('.dialog [data-accion="entregar"]') },
      { hacer: 'Repasa el estado del auto y confirma la entrega.', porque: 'Desde este momento el auto figura afuera y no se puede volver a entregar.', ver: ['.dialog:not([hidden]) [data-ok]', '.dialog:not([hidden]) [data-accion="entregar"]', '.pendientes button[aria-label^="Entregar"]'], ir: [panel, 'Ir a Hoy'],
        al: hizo('POST', /\/entrega$/, (a) => a.cuerpo?.accion === 'entregar') },
      { hacer: 'Cierra el acta y presiona «Recibir» en el auto que vuelve hoy.', porque: 'La devolución de hoy libera el auto para el próximo cliente.', ver: ['.pendientes button[aria-label^="Recibir"]'], ir: [panel, 'Ir a Hoy'],
        al: hizo('GET', /\/pedidos\/CF-[a-f0-9]+$/, (a) => a.datos?.puede_devolver && a.datos.id !== estado.entregado) },
      { hacer: 'Compara el estado del auto y confirma la devolución.', porque: 'Con la devolución se cierra el arriendo y el auto queda disponible.', ver: ['.dialog:not([hidden]) [data-ok]', '.dialog:not([hidden]) [data-accion="devolver"]', '.pendientes button[aria-label^="Recibir"]'], ir: [panel, 'Ir a Hoy'],
        al: hizo('POST', /\/entrega$/, (a) => a.cuerpo?.accion === 'devolver') },
      { hacer: 'Abre el comprobante del arriendo terminado.', porque: 'La carpeta queda completa: cotización, comprobante y las dos actas.', ver: ['.dialog:not([hidden]) [data-comprobante]', '[data-comprobante]'], ir: ['/app#/pedidos', 'Ir a Pedidos'], al: comprobante },
    ] },
  };
  if (typeof module !== 'undefined') { module.exports = { recorridos, estado }; return; }

  const LLAVE = 'rentacar.guia';
  try { estado = { ...estado, ...JSON.parse(localStorage.getItem(LLAVE)) }; } catch { }
  if (!recorridos[estado.activo] || !(estado.paso <= recorridos[estado.activo].pasos.length)) Object.assign(estado, { activo: null, paso: 0 });
  const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(estado)); } catch { } };
  const q = (s) => document.querySelector(s);
  const crear = (etiqueta, clase, texto) => { const el = document.createElement(etiqueta); if (clase) el.className = clase; if (texto) el.textContent = texto; return el; };
  const boton = (texto, accion, clase = 'guia-boton') => { const b = crear('button', clase, texto); b.type = 'button'; b.addEventListener('click', accion); return b; };
  const deUsuario = () => Object.keys(recorridos).find((id) => recorridos[id].usuario === estado.usuario);
  const enIngreso = location.pathname === '/acceso';

  const hoja = crear('section', 'guia');
  hoja.setAttribute('aria-label', 'Guía');
  hoja.hidden = true;
  let vista = '', marcado = null, eligiendo = false;

  // La hoja va en el flujo de la página, o dentro del diálogo abierto: lo de afuera queda inactivo.
  function ubicar() {
    const mercado = q('#marketDialog[open]'), dialogos = document.querySelectorAll('#modal:not([hidden]) > .dialog:not([hidden])');
    const interno = dialogos[dialogos.length - 1];
    if (mercado) { const cuerpo = mercado.querySelector('#dialogBody'); if (cuerpo.previousElementSibling !== hoja) cuerpo.before(hoja); }
    else if (interno) { if (interno.firstElementChild !== hoja) interno.prepend(hoja); }
    else {
      const barra = q('.portal-admin .topbar') || q('.franja');
      if (barra && barra.nextElementSibling !== hoja) barra.after(hoja);
    }
  }
  const aLaVista = (el) => el && !el.closest('[hidden]') && el.getClientRects().length > 0;
  function objetivo(paso) {
    const dialogo = hoja.closest('dialog, .dialog');
    for (const s of paso.ver || []) for (const el of document.querySelectorAll(s)) if (aLaVista(el) && (!dialogo || dialogo.contains(el))) return el;
    return null;
  }
  function marcar(el) {
    if (marcado === el) return;
    marcado?.classList.remove('guia-aqui');
    marcado = el;
    el?.classList.add('guia-aqui');
  }

  function avanzar() {
    const r = recorridos[estado.activo];
    estado.paso++;
    if (estado.paso === r.pasos.length && !estado.hechos.includes(estado.activo)) estado.hechos.push(estado.activo);
    guardar();
    pintar();
  }
  function empezar(id) {
    Object.assign(estado, { activo: id, paso: 0, abierta: true, entregado: null });
    if (!estado.ofrecidos.includes(id)) estado.ofrecidos.push(id);
    eligiendo = false;
    guardar();
    pintar();
    hoja.querySelector('.guia-hacer')?.focus({ preventScroll: true });
  }
  function cerrar() {
    if (estado.activo) estado.abierta = false;
    const propio = deUsuario();
    if (propio && !estado.ofrecidos.includes(propio)) estado.ofrecidos.push(propio);
    eligiendo = false;
    guardar();
    pintar();
    q('#abrirGuia')?.focus({ preventScroll: true });
  }

  function cabecera(texto) {
    const c = crear('div', 'guia-cabeza');
    c.append(crear('p', 'guia-lengueta', texto), boton('Cerrar guía', cerrar, 'guia-cerrar'));
    return c;
  }
  function pintarEleccion() {
    const lista = crear('ul', 'guia-lista'), propio = deUsuario(), aviso = crear('p', 'guia-aviso');
    aviso.setAttribute('role', 'status');
    for (const id of Object.keys(recorridos).sort((a, b) => (b === propio) - (a === propio))) {
      const r = recorridos[id], li = crear('li'), texto = crear('div');
      const avance = estado.hechos.includes(id) ? 'Completada' : estado.activo === id && estado.paso ? `Vas en el paso ${estado.paso + 1} de ${r.pasos.length}` : `${r.pasos.length} pasos`;
      texto.append(crear('b', '', r.titulo), crear('span', '', `Con la cuenta ${r.usuario}. ${avance}.`));
      const accion = estado.hechos.includes(id) ? 'Repetir' : 'Empezar';
      const b = boton(id === propio ? accion : `Entrar y ${accion.toLowerCase()}`, async () => {
        if (id === propio) return empezar(id);
        const cuentaDemo = window.Muestra?.estado?.cuentas.find((c) => c.usuario === r.usuario);
        if (!cuentaDemo) { aviso.textContent = 'Las cuentas aún se están cargando. Prueba en un momento.'; return; }
        Object.assign(estado, { siguiente: id });
        const resultado = await window.Muestra.entrar(cuentaDemo, b);
        if (resultado !== true) aviso.textContent = resultado;
      });
      b.setAttribute('aria-label', b.textContent + ': ' + r.titulo);
      li.append(texto, b);
      lista.append(li);
    }
    hoja.replaceChildren(cabecera('Guía: elige una tarea'), lista, aviso);
  }
  function pintarOferta(id) {
    const r = recorridos[id], cuerpo = crear('div', 'guia-cuerpo'), texto = crear('div'), acciones = crear('div', 'guia-acciones');
    texto.append(crear('p', 'guia-hacer', r.titulo), crear('p', 'guia-porque', `Son ${r.pasos.length} pasos y avanza sola a medida que haces cada cosa.`));
    acciones.append(boton('Empezar la guía', () => empezar(id), 'guia-boton guia-principal'), boton('Ahora no', cerrar));
    cuerpo.append(texto, acciones);
    hoja.replaceChildren(cabecera('Guía para esta cuenta'), cuerpo);
  }
  function pintarPaso(r, paso, el, correo) {
    const cuerpo = crear('div', 'guia-cuerpo'), texto = crear('div', 'guia-texto'), acciones = crear('div', 'guia-acciones');
    texto.setAttribute('role', 'status');
    if (!paso) {
      texto.append(crear('p', 'guia-hacer', 'Guía completa.'), crear('p', 'guia-porque', 'Puedes repetirla o seguir con otra cuenta. Los datos quedan en tu copia hasta que la reinicies.'));
      acciones.append(boton('Ver otras guías', () => { eligiendo = true; pintar(); }, 'guia-boton guia-principal'), boton('Repetir', () => empezar(estado.activo)));
    } else {
      const hacer = crear('p', 'guia-hacer', paso.hacer);
      hacer.tabIndex = -1;
      const porque = crear('p', 'guia-porque', paso.porque);
      porque.id = 'guiaPorque';
      const detalle = boton('Por qué', () => detalle.setAttribute('aria-expanded', String(porque.classList.toggle('abierto'))), 'guia-detalle');
      detalle.setAttribute('aria-expanded', 'false');
      detalle.setAttribute('aria-controls', porque.id);
      texto.append(hacer, porque);
      if (el) acciones.append(boton('Mostrar dónde', () => {
        const actual = objetivo(paso);
        if (!actual) return pintar();
        actual.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        (actual.matches('button, a, input, select') ? actual : actual.querySelector('input, select, button, a'))?.focus({ preventScroll: true });
      }, 'guia-boton guia-principal'));
      else if (paso.correo) {
        const a = crear('a', 'guia-boton guia-principal', correo ? 'Abrir el correo' : 'Buscando el correo…');
        if (correo) a.href = '/demo/correo/' + correo.id;
        acciones.append(a);
      } else if (paso.ir) {
        const a = crear('a', 'guia-boton guia-principal', paso.ir[1]);
        a.href = paso.ir[0];
        // Un enlace a la misma pantalla no la recarga: basta con cerrar el diálogo.
        a.addEventListener('click', () => { if (typeof cerrarTodosLosModales === 'function') cerrarTodosLosModales(); });
        acciones.append(a);
      }
      acciones.append(boton('Ya lo hice', avanzar), detalle);
    }
    const puntos = crear('div', 'guia-avance');
    puntos.setAttribute('aria-hidden', 'true');
    r.pasos.forEach((_, i) => puntos.append(crear('i', i < estado.paso ? 'hecho' : i === estado.paso ? 'ahora' : '')));
    cuerpo.append(texto, acciones);
    hoja.replaceChildren(cabecera(paso ? `Paso ${estado.paso + 1} de ${r.pasos.length}` : r.titulo), puntos, cuerpo);
  }

  let pintando = false;
  function pintar() {
    if (pintando) return;
    pintando = true;
    try {
      const r = recorridos[estado.activo], propio = deUsuario();
      const enCurso = r && estado.abierta && !enIngreso;
      const ofrece = !enCurso && !eligiendo && propio && !estado.ofrecidos.includes(propio) && !enIngreso;
      let paso = null;
      if (enCurso && !eligiendo) {
        while ((paso = r.pasos[estado.paso]) && paso.visto?.(q, new URL(location.href))) {
          estado.paso++;
          guardar();
        }
      }
      hoja.hidden = !(eligiendo || enCurso || ofrece);
      q('#abrirGuia')?.setAttribute('aria-expanded', String(!hoja.hidden));
      if (hoja.hidden) { marcar(null); vista = ''; return; }
      ubicar();
      const el = paso && !eligiendo ? objetivo(paso) : null;
      marcar(el);
      const correo = window.Muestra?.estado?.correos.find((c) => c.tipo === 'cotizacion' || /cotizaci/i.test(c.asunto));
      const nueva = [eligiendo, ofrece, estado.activo, estado.paso, !!el, correo?.id, estado.usuario, estado.hechos.length].join('|');
      if (nueva === vista) return;
      const teniaFoco = hoja.contains(document.activeElement);
      vista = nueva;
      if (eligiendo) pintarEleccion();
      else if (ofrece) pintarOferta(propio);
      else pintarPaso(r, paso, el, correo);
      if (teniaFoco) hoja.querySelector('.guia-hacer[tabindex], button, a')?.focus({ preventScroll: true });
    } finally { pintando = false; }
  }

  document.addEventListener('muestra:accion', ({ detail: a }) => {
    if (a.ok && a.metodo === 'POST' && a.ruta === '/api/login') {
      estado.usuario = a.cuerpo?.usuario || null;
      const elegido = estado.siguiente || null;
      delete estado.siguiente;
      if (elegido) { Object.assign(estado, { activo: elegido, paso: 0, abierta: true, entregado: null }); if (!estado.ofrecidos.includes(elegido)) estado.ofrecidos.push(elegido); }
      else if (estado.activo && recorridos[estado.activo].usuario !== estado.usuario) Object.assign(estado, { activo: null, paso: 0, abierta: false });
      return guardar();
    }
    if (a.ok && a.ruta === '/api/logout') { estado.usuario = null; return guardar(); }
    const paso = estado.abierta && recorridos[estado.activo]?.pasos[estado.paso];
    if (!paso?.al?.(a)) return;
    if (a.cuerpo?.accion === 'entregar') estado.entregado = a.ruta.match(/CF-[a-f0-9]+/)?.[0] || null;
    avanzar();
  });
  // Si el servidor ya no tiene la copia (se apagó o venció), el avance apunta a papeles que no existen.
  document.addEventListener('muestra:estado', () => {
    if (!window.Muestra.estado.copia && estado.usuario) { estado = { ...vacio(), hechos: estado.hechos }; guardar(); }
    pintar();
  });

  let espera = 0;
  new MutationObserver((cambios) => {
    if (espera || cambios.every((c) => hoja.contains(c.target))) return;
    espera = setTimeout(() => { espera = 0; pintar(); }, 60);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
  addEventListener('hashchange', () => setTimeout(pintar, 0));
  addEventListener('storage', (e) => { if (e.key === LLAVE && e.newValue) { try { estado = { ...vacio(), ...JSON.parse(e.newValue) }; } catch { } pintar(); } });

  window.GuiaRentacar = {
    alternar() {
      if (!hoja.hidden) return cerrar();
      if (estado.activo && !enIngreso && estado.paso < recorridos[estado.activo].pasos.length) { estado.abierta = true; guardar(); } else eligiendo = true;
      pintar();
      (hoja.querySelector('.guia-hacer[tabindex]') || hoja.querySelector('li button'))?.focus();
    },
    olvidar() { try { localStorage.removeItem(LLAVE); } catch { } },
  };
  pintar();
})();
