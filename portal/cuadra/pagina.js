/* Dibuja el libro. Cada cambio vuelve a dibujar la hoja a la vista y devuelve el foco a donde estaba. */
(function () {
  'use strict';
  const L = window.CuadraLibro, G = window.CuadraGuia, D = L.D;
  const { porId, pesos, fecha } = L;
  const CLAVE = 'cuadra-muestra:v1';
  const $ = (id) => document.getElementById(id);
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const angosto = () => matchMedia('(max-width: 819px)').matches;

  const uiInicial = () => ({ hoja: 'calzar', vista: 'lineas', pagina: 'banco', linea: null, duda: 'b8', suelta: null, soloFalta: false, confirmando: false });
  let e = L.inicial(), g = G.inicial(), ui = uiInicial(), recien = [], aviso = null, reloj = 0;

  // ---------- Guardar ----------

  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify({ libro: e, guia: g })); } catch { /* sin almacenamiento se usa igual */ } }
  (function recordar() {
    try {
      const x = JSON.parse(localStorage.getItem(CLAVE));
      const libro = x && L.leer(JSON.stringify(x.libro));
      if (libro) { e = libro; g = G.leer(x.guia); }
    } catch { /* se parte de cero */ }
  })();

  // ---------- Armar elementos ----------

  /** h('button.clase', { atributos, onclick }, hijos…). El texto entra como texto, nunca como HTML. */
  function h(que, atributos, ...hijos) {
    const [etiqueta, ...clases] = que.split('.');
    const n = document.createElement(etiqueta || 'div');
    if (clases.length) n.className = clases.join(' ');
    for (const [k, v] of Object.entries(atributos || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'clase') n.classList.add(...v.split(' ').filter(Boolean));
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  }
  const boton = (tipo, texto, foco, onclick, mas) => h(`button.${tipo}`, { type: 'button', 'data-foco': foco, onclick, ...mas }, texto);
  const cuantas = (n, una, varias) => `${n} ${n === 1 ? una : varias}`;
  const enFrase = (t) => t[0].toLowerCase() + t.slice(1);

  // ---------- Cambiar ----------

  /** Cambia la pantalla sin tocar el libro. */
  function mirar(cambio, foco) { ui = { ...ui, confirmando: false, ...cambio }; recien = []; pintar(foco); }

  /** Una decisión: se guarda, se dice cuánto falta y se puede deshacer. */
  function decidir(hacer, texto, { tachadas = [], cambio = {}, foco } = {}) {
    const antes = { e, g };
    try { e = hacer(e); } catch (error) { avisar(error.message); return; }
    recien = tachadas;
    g = G.anotar(g, e);
    ui = { ...ui, confirmando: false, ...cambio };
    guardar();
    avisar([texto, h('span.cuanto', null, ` ${falta(L.cuentas(e))}`)], () => { ({ e, g } = antes); recien = []; guardar(); cerrarAviso(); pintar(); });
    pintar(foco);
  }
  const falta = (c) => (c.falta ? `Falta por explicar ${pesos(c.falta)}.` : 'No queda nada por explicar en el banco.');

  function empezarDeNuevo() {
    const antes = { e, g, ui };
    [e, g, ui, recien] = [L.inicial(), { ...G.inicial(), estado: g.estado === 'cerrada' ? 'cerrada' : 'abierta' }, uiInicial(), []];
    guardar();
    avisar('Noviembre quedó como al principio.', () => { ({ e, g, ui } = antes); guardar(); cerrarAviso(); pintar(); });
    pintar();
    scrollTo({ top: 0, behavior: quieto() ? 'auto' : 'smooth' });
  }

  // ---------- Aviso ----------

  function avisar(texto, deshacer) {
    clearTimeout(reloj);
    aviso = { texto, deshacer };
    $('aviso').replaceChildren(h('p', null, ...[texto].flat()), h('div', null, deshacer && boton('sobre-tapa', 'Deshacer', 'deshacer', deshacer), boton('sobre-tapa', 'Cerrar', 'cerrar-aviso', cerrarAviso, { 'aria-label': 'Cerrar el aviso' })));
    $('aviso').classList.add('visible');
    esperar();
  }
  function esperar() {
    clearTimeout(reloj);
    reloj = setTimeout(() => { if ($('aviso').matches(':hover, :focus-within')) esperar(); else cerrarAviso(); }, 9000);
  }
  function cerrarAviso() {
    clearTimeout(reloj);
    const teniaFoco = $('aviso').contains(document.activeElement);
    aviso = null;
    $('aviso').classList.remove('visible');
    $('aviso').replaceChildren();
    if (teniaFoco) $('libro').focus({ preventScroll: true });
  }

  // ---------- Canto: negocio, hojas y lo que falta ----------

  let mostrado = null, animacion = 0;
  function canto(c) {
    const hoja = (id, numero, nombre, resumen) => h('button.pestana', { type: 'button', 'data-foco': `hoja-${id}`, 'data-ancla': `hoja-${id}`, 'aria-current': ui.hoja === id && 'page', onclick: () => mirar({ hoja: id }) },
      h('span.numero', { 'aria-hidden': 'true' }, numero), h('span', null, h('span.nombre', null, nombre), h('span.resumen', null, resumen)));
    const cifra = h('strong.cifra', { 'aria-hidden': 'true' }, pesos(mostrado ?? c.falta));
    const i = G.actual(g, e);
    $('canto').replaceChildren(...[
      h('div.etiqueta', null, h('strong', null, D.negocio), h('span', null, D.mes)),
      h('nav.hojas', { 'aria-label': 'Hojas del mes' },
        hoja('calzar', '1', 'Calzar', c.porDecidir ? `${c.porDecidir} por decidir` : 'Nada por decidir'),
        hoja('explicar', '2', 'Explicar', c.sinPareja ? `${c.sinPareja} sin pareja` : 'Todo explicado'),
        hoja('cerrar', '3', 'Cerrar', e.cerrado ? 'Timbrado' : 'Mes abierto')),
      h('div.falta', { clase: c.falta ? '' : 'cero' }, h('span', null, c.falta ? 'Falta por explicar' : 'Todo explicado'), cifra, h('span.oculto', null, pesos(c.falta))),
      g.estado === 'abierta' && i >= 0 && h('div.guia-corta', null, h('span', null, `Paso ${i + 1} de ${G.pasos.length}`, h('strong', null, G.pasos[i].titulo)), boton('escrito', 'Muéstrame', 'muestrame-corto', mostrarDonde, { 'aria-label': `Muéstrame dónde: ${G.pasos[i].titulo}` }))].filter(Boolean));
    contar(cifra, c.falta);
  }
  function contar(cifra, hasta) {
    cancelAnimationFrame(animacion);
    const desde = mostrado ?? hasta;
    if (desde === hasta || quieto()) { mostrado = hasta; cifra.textContent = pesos(hasta); return; }
    let inicio;
    const cuadro = (t) => {
      inicio ??= t;
      const a = Math.min(1, (t - inicio) / 600);
      mostrado = a === 1 ? hasta : Math.round(desde + (hasta - desde) * (1 - (1 - a) ** 3));
      cifra.textContent = pesos(mostrado);
      if (a < 1) animacion = requestAnimationFrame(cuadro);
    };
    animacion = requestAnimationFrame(cuadro);
  }

  // ---------- Una línea del libro ----------

  const tachada = (id) => ['unida', 'explicada'].includes(L.estado(e, id));
  function notaDe(l) {
    const p = L.pareja(e, l.id);
    if (e.explicadas[l.id]) return `Explicada: ${enFrase(e.explicadas[l.id].motivo)}`;
    if (p) return l.lado === 'papeles' ? `Con el banco, ${fecha(porId.get(p.banco))}` : p.docs.length > 1 ? `Con ${p.docs.length} ventas` : `Con ${enFrase(porId.get(p.docs[0]).documento)}`;
    if (L.estado(e, l.id) === 'por-decidir') return 'Por decidir';
    return l.detalle;
  }
  const contenido = (l, nota) => [h('span.fecha', null, fecha(l)), h('span.cuerpo', null, h('span.titulo', null, l.titulo), nota && h('span.nota', null, nota)), h('span.monto', null, pesos(l.monto))];

  function renglon(l, { elegida, unidaA, nota = notaDe(l), abre, detalle, rojo }) {
    const est = L.estado(e, l.id);
    return h('li.renglon', { clase: [tachada(l.id) && 'tachado', recien.includes(l.id) && 'recien', (elegida || unidaA) && 'elegido', rojo && ['suelta', 'por-decidir'].includes(est) && 'pendiente', est].filter(Boolean).join(' '), 'data-linea': l.id },
      h('button.linea', { type: 'button', 'data-foco': `linea-${l.id}`, 'data-ancla': `linea-${l.id}`, 'aria-expanded': detalle === undefined ? null : String(Boolean(elegida)), 'aria-pressed': detalle === undefined ? String(Boolean(elegida)) : null, onclick: abre },
        contenido(l, nota), tachada(l.id) && h('span.oculto', null, est === 'unida' ? 'Tachada' : 'Tachada con una explicación')),
      elegida && detalle && h('div.detalle', null, detalle));
  }

  const pagina = (nombre, titulo, ...hijos) => h(`section.pagina.${nombre}`, { 'aria-label': titulo }, hijos);
  const vistas = () => h('div.vistas', { role: 'group', 'aria-label': 'Cómo ver esta hoja' },
    boton('vista', 'Línea a línea', 'vista-lineas', () => mirar({ vista: 'lineas' }), { 'data-ancla': 'vista-lineas', 'aria-pressed': String(ui.vista === 'lineas') }),
    boton('vista', ['Por decidir', h('b', null, String(L.cuentas(e).porDecidir))], 'vista-decidir', () => mirar({ vista: 'decidir' }), { 'data-ancla': 'vista-decidir', 'aria-pressed': String(ui.vista === 'decidir') }));
  const cerradoNota = () => h('p.suave', null, 'El mes está timbrado. Para cambiar algo, reábrelo en Cerrar.');

  // ---------- 1. Calzar, línea a línea ----------

  function hojaLineas() {
    const par = ui.linea && L.pareja(e, ui.linea);
    const juntas = par ? [par.banco, ...par.docs] : [];
    const lista = (lineas) => {
      const alaVista = lineas.filter((l) => !ui.soloFalta || L.pendiente(e)(l));
      return alaVista.length ? h('ul.renglones', null, alaVista.map((l) => renglon(l, { elegida: ui.linea === l.id, unidaA: juntas.includes(l.id), rojo: true, detalle: detalleLinea(l), abre: () => elegirLinea(l) }))) : h('p.vacio', null, 'Nada pendiente en esta página.');
    };
    return [
      h('div.sobre-paginas', null, vistas(),
        h('label.casilla', null, h('input', { type: 'checkbox', 'data-foco': 'solo-falta', checked: ui.soloFalta, onchange: (x) => mirar({ soloFalta: x.target.checked, linea: null }) }), 'Solo lo que falta'),
        h('div.cual-pagina', { role: 'group', 'aria-label': 'Página' },
          boton('vista', 'Banco', 'pagina-banco', () => mirar({ pagina: 'banco' }), { 'data-ancla': 'pagina-banco', 'aria-pressed': String(ui.pagina === 'banco') }),
          boton('vista', 'Ventas y facturas', 'pagina-papeles', () => mirar({ pagina: 'papeles' }), { 'aria-pressed': String(ui.pagina === 'papeles') }))),
      pagina('banco', 'El banco', h('h2', null, 'El banco'), lista(D.banco)),
      pagina('papeles', 'Ventas y facturas', h('h2', null, 'Ventas y facturas'), lista(D.papeles)),
    ];
  }

  function elegirLinea(l) {
    const abre = ui.linea !== l.id;
    if (abre && L.estado(e, l.id) === 'unida' && !g.miro) { g = G.anotar({ ...g, miro: true }, e); guardar(); }
    mirar({ linea: abre ? l.id : null });
  }

  function detalleLinea(l) {
    const est = L.estado(e, l.id), par = L.pareja(e, l.id);
    if (est === 'unida') {
      const auto = D.automaticas[par.banco];
      const otras = (l.lado === 'banco' ? par.docs : [par.banco]).map((id) => porId.get(id));
      return [h('ul.pareja', { 'aria-label': 'Su pareja' }, otras.map((o) => h('li', null, contenido(o)))),
        h('p', null, auto ? `Se unió sola. ${auto[1]}` : 'La uniste tú.'),
        !auto && !e.cerrado && botonSeparar(par.banco)];
    }
    if (est === 'explicada') return [h('p', null, textoExplicacion(l.id)), !e.cerrado && botonQuitar(l.id)];
    if (est === 'efectivo') return h('p', null, 'Las ventas en efectivo no pasan por el banco: no se espera un abono.');
    if (est === 'por-decidir') return [h('p', null, `${D.dudas[l.id].motivo}.`), boton('principal', 'Comparar', 'comparar', () => mirar({ vista: 'decidir', duda: l.id }, `linea-${l.id}`))];
    return [h('p', null, l.lado === 'banco' ? 'No hay una venta ni una factura que le corresponda.' : l.monto < 0 ? 'Todavía no sale del banco.' : 'Todavía no llega al banco.'),
      boton('escrito', 'Explicar', 'ir-explicar', () => mirar({ hoja: 'explicar', suelta: l.id }, `linea-${l.id}`))];
  }
  const textoExplicacion = (id) => { const x = e.explicadas[id]; return `${x.motivo}.${x.nota ? ` ${x.nota}` : ''}`; };
  const botonSeparar = (b) => boton('escrito.rojo', 'Separar', 'separar', () => decidir((x) => L.separar(x, b), 'Líneas separadas.', { foco: `linea-${b}` }));
  const botonQuitar = (id) => boton('escrito.rojo', 'Quitar la explicación', 'quitar', () => decidir((x) => L.quitar(x, id), 'Explicación quitada.', { foco: `linea-${id}` }));

  // ---------- 1. Calzar, por decidir ----------

  function hojaDecidir() {
    const b = ui.duda, l = porId.get(b), quedan = L.opciones(e, b), est = L.estado(e, b);
    const siguiente = Object.keys(D.dudas).find((x) => L.estado(e, x) === 'por-decidir');
    const seguir = siguiente && boton('principal', `Seguir con ${pesos(porId.get(siguiente).monto)}`, 'seguir', () => { mirar({ duda: siguiente }, `linea-${siguiente}`); alaVista(document.querySelector('.papeles')); });
    let derecha;
    if (est === 'unida') {
      const docs = L.pareja(e, b).docs;
      derecha = [h('h2', null, 'Unidas y tachadas'), h('div.opcion.firme', { 'data-opcion': true }, h('ul.renglones', null, docs.map((d) => h('li.renglon.tachado', { clase: recien.includes(d) ? 'recien' : '' }, h('div.linea', null, contenido(porId.get(d), porId.get(d).detalle)))))),
        h('div.acciones', null, seguir || boton('principal', 'Ir a Explicar', 'seguir', () => mirar({ hoja: 'explicar' }, 'hoja-explicar')), !e.cerrado && botonSeparar(b))];
    } else if (est === 'por-decidir') {
      derecha = [h('p.de-que', null, h('strong', null, pesos(l.monto)), ` llegaron el ${fecha(l)} como «${l.titulo}».`), h('h2', null, D.dudas[b].motivo), quedan.map((o, n) => opcion(l, o, n, quedan.length)),
        !e.cerrado && h('p.ninguna', null, '¿No viene de una venta? ', boton('escrito', 'Explicar', 'explicar-duda', () => mirar({ hoja: 'explicar', suelta: b }, `linea-${b}`)))];
    } else {
      const explicada = est === 'explicada';
      derecha = [h('h2', null, explicada ? 'Quedó explicada' : 'Quedó sin pareja'),
        h('p', null, explicada ? textoExplicacion(b) : (e.descartadas[b] || []).length ? 'Dijiste que ninguna era. Hasta que se explique, sigue faltando.' : 'La venta que le correspondía ya está unida con otro abono. Hasta que se explique, sigue faltando.'),
        h('div.acciones', null, !explicada && !e.cerrado && boton('principal', 'Explicar', 'explicar-duda', () => mirar({ hoja: 'explicar', suelta: b }, `linea-${b}`)), explicada && seguir,
          !explicada && !e.cerrado && (e.descartadas[b] || []).length > 0 && boton('escrito', 'Volver a ver las opciones', 'recuperar', () => decidir((x) => L.recuperar(x, b), 'Volvieron las opciones.', { foco: `linea-${b}` })))];
    }
    if (e.cerrado) derecha.push(cerradoNota());
    return [
      h('div.sobre-paginas', null, vistas()),
      pagina('banco', 'Llegó al banco', h('h2', null, 'Llegó al banco'), h('ul.renglones', null, Object.keys(D.dudas).map((x) => renglon(porId.get(x), { elegida: x === b, rojo: true, abre: () => { mirar({ duda: x }); if (angosto()) alaVista(document.querySelector('.papeles')); } })))),
      pagina('papeles', 'Con qué podría calzar', derecha),
    ];
  }

  function opcion(l, o, n, total) {
    const nombre = o.docs.map((d) => porId.get(d).titulo).join(' y ');
    return h('article.opcion', { 'data-opcion': true, 'aria-label': `${total > 1 ? `Opción ${n + 1} de ${total}: ` : ''}${nombre}` },
      h('ul.renglones', null, o.docs.map((d) => h('li.renglon', null, h('div.linea', null, contenido(porId.get(d), porId.get(d).detalle))))),
      h('dl.comparada', null, h('div', null, h('dt', null, 'Día'), h('dd', null, o.dia)), h('div', null, h('dt', null, 'Monto'), h('dd', { clase: o.igual ? '' : 'rojo' }, o.monto)), h('div', null, h('dt', null, 'Glosa del banco'), h('dd', null, o.glosa))),
      o.nota && h('p.nota-opcion', null, o.nota),
      !e.cerrado && h('div.acciones', null,
        boton('principal', 'Es esta', `opcion-${n}`, () => decidir((x) => L.unir(x, l.id, o.i), 'Unidas y tachadas.', { tachadas: [l.id, ...o.docs], cambio: { linea: l.id }, foco: 'seguir' }), { 'data-ancla': n === 0 ? 'opcion' : null, 'aria-label': `Es esta: ${nombre}` }),
        boton('escrito', 'No es esta', `no-opcion-${n}`, () => decidir((x) => L.descartar(x, l.id, o.i), 'Opción descartada.', { foco: total > 1 ? 'opcion-0' : 'explicar-duda' }), { 'aria-label': `No es esta: ${nombre}` })));
  }

  // ---------- 2. Explicar ----------

  function hojaExplicar() {
    const falta = L.pendiente(e);
    const grupo = (titulo, lineas) => lineas.length > 0 && [h('div.grupo', null, h('h2', null, `${titulo} (${lineas.length})`), h('strong', null, pesos(lineas.reduce((t, l) => t + l.monto, 0)))),
      h('ul.renglones', null, lineas.map((l) => renglon(l, { elegida: ui.suelta === l.id, detalle: formulario(l), abre: () => mirar({ suelta: ui.suelta === l.id ? null : l.id }) })))];
    const explicadas = (lineas) => grupo('Ya explicadas', lineas.filter((l) => e.explicadas[l.id]));
    const banco = [grupo('Entró y no se sabe de qué', D.banco.filter((l) => l.monto > 0 && falta(l))), grupo('Salió y no hay documento', D.banco.filter((l) => l.monto < 0 && falta(l))), explicadas(D.banco)];
    const papel = (si) => D.papeles.filter((l) => falta(l) && si(l));
    return [
      pagina('banco', 'El banco', banco.some((x) => x) ? banco : h('p.vacio', null, 'El banco quedó completo.')),
      pagina('papeles', 'Ventas y facturas', grupo('Ventas que no llegaron al banco', papel((l) => !l.detalle.startsWith('Por '))), grupo('Facturas por cobrar', papel((l) => l.detalle === 'Por cobrar')), grupo('Facturas por pagar', papel((l) => l.detalle === 'Por pagar')), explicadas(D.papeles)),
    ];
  }

  function formulario(l) {
    if (e.explicadas[l.id]) return [h('p', null, textoExplicacion(l.id)), !e.cerrado && botonQuitar(l.id)];
    if (e.cerrado) return cerradoNota();
    if (ui.suelta !== l.id) return null;
    const error = h('p.error', { id: 'error-motivo', role: 'alert' });
    const nota = h('input', { type: 'text', id: 'nota', maxlength: 140, autocomplete: 'off', 'data-foco': 'nota' });
    return h('form', { novalidate: true, onsubmit: (x) => {
      x.preventDefault();
      const motivo = x.target.querySelector('input[name=motivo]:checked')?.value;
      try { L.explicar(e, l.id, motivo, nota.value); } catch (fallo) { error.textContent = fallo.message; (motivo ? nota : x.target.querySelector('input[name=motivo]')).focus(); return; }
      decidir((y) => L.explicar(y, l.id, motivo, nota.value), 'Quedó explicada.', { tachadas: [l.id], foco: `linea-${l.id}` });
    } },
    h('fieldset', { 'aria-describedby': 'error-motivo' }, h('legend', null, '¿Por qué no calza?'), h('div.motivos', { 'data-ancla': 'motivos' }, L.motivosDe(l.id).map((m, i) => h('label', null, h('input', { type: 'radio', name: 'motivo', value: m, 'data-foco': `motivo-${i}` }), h('span', null, m))))),
    h('label.campo', { for: 'nota' }, 'Nota'), nota, error,
    h('div.acciones', null, h('button.principal', { type: 'submit', 'data-foco': 'guardar' }, 'Guardar'),
      L.estado(e, l.id) === 'por-decidir' && boton('escrito', 'Ver sus opciones', 'ver-opciones', () => mirar({ hoja: 'calzar', vista: 'decidir', duda: l.id }, `linea-${l.id}`))));
  }

  // ---------- 3. Cerrar ----------

  function hojaCerrar(c) {
    const fila = (texto, monto, clase) => h('div', { clase }, h('dt', null, texto), h('dd', null, monto));
    const porCerrar = [h('h2', null, 'Cierre del mes'), h('p', null, 'Las cifras quedan fijas. Lo pendiente pasa al mes siguiente.'),
      ui.confirmando
        ? h('div.confirmar', { role: 'group', 'aria-label': '¿Timbrar noviembre?' }, h('p', null, c.sinPareja ? `Quedan ${cuantas(c.sinPareja, 'línea', 'líneas')} sin pareja. No se pierden: pasan a diciembre.` : 'No queda nada pendiente.'),
          h('div.acciones', null, boton('principal', 'Timbrar noviembre', 'timbrar-si', timbrar, { 'data-ancla': 'timbrar' }), boton('escrito', 'Cancelar', 'timbrar-no', () => mirar({}, 'timbrar'))))
        : boton('principal', 'Cerrar y timbrar', 'timbrar', () => mirar({ confirmando: true }, 'timbrar-si'), { 'data-ancla': 'timbrar' })];
    const cerrado = [h('h2', null, `Cerrado el ${e.cerrado}`), h('p', null, 'Nadie puede cambiar este mes sin reabrirlo. En la app, eso queda anotado.'), boton('escrito', 'Reabrir el mes', 'reabrir', () => decidir(L.reabrir, 'El mes quedó abierto.', { foco: 'timbrar' }))];
    return [
      pagina('banco', `Suma de ${D.mes}`, h('h2.grande', null, `Suma de ${D.mes}`),
        h('dl.suma', null, fila('Entró al banco', pesos(c.entro)), fila('Menos lo unido con ventas o facturas', pesos(c.unido)), fila('Menos lo explicado', pesos(c.explicado)), fila('Queda por explicar', pesos(c.falta), `total ${c.falta ? 'rojo' : ''}`)),
        h('dl.suma.menor', null, fila('Ventas que no llegaron al banco', pesos(c.sinLlegar)), fila('Ventas en efectivo, que no pasan por el banco', pesos(c.efectivo)), fila('Comisiones que descontaron las tarjetas', pesos(c.comisiones)))),
      pagina('papeles', 'Cierre', h('div.cierre', null, e.cerrado ? timbre() : h('div.hueco', { 'aria-hidden': 'true' }, 'Aquí va el timbre'), h('div', null, e.cerrado ? cerrado : porCerrar)),
        h('div.entrega', null, h('h2', null, 'Para quien lleva la contabilidad'), h('p', null, 'En la app se guarda un Excel con esta suma y todo lo que la respalda:'),
          h('dl.suma.menor', null, fila('Uniones, con su razón', c.uniones), fila('Líneas sin pareja, del banco y de los papeles', c.sinPareja), fila('Diferencias explicadas', c.explicadas)))),
    ];
  }

  function timbrar() {
    const hoy = new Date(), dos = (n) => String(n).padStart(2, '0');
    decidir((x) => L.cerrar(x, `${dos(hoy.getDate())}-${dos(hoy.getMonth() + 1)}-${hoy.getFullYear()}`), 'Noviembre quedó timbrado.', { tachadas: ['timbre'], foco: 'reabrir' });
  }

  const NS = 'http://www.w3.org/2000/svg';
  function s(que, atributos, ...hijos) {
    const n = document.createElementNS(NS, que);
    for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v);
    n.append(...hijos);
    return n;
  }
  function timbre() {
    const enArco = (camino, texto) => s('text', { 'font-size': 16, 'font-weight': 700, 'text-anchor': 'middle', 'letter-spacing': 0.8 }, s('textPath', { href: `#${camino}`, startOffset: '50%' }, texto));
    const n = s('svg', { viewBox: '0 0 200 200', class: `timbre${recien.includes('timbre') ? ' recien' : ''}`, role: 'img', 'aria-label': `Timbre: ${D.negocio}, cerrado el ${e.cerrado}, ${D.mes}` },
      s('path', { id: 'arco-alto', stroke: 'none', d: 'M 24 100 A 76 76 0 0 1 176 100', fill: 'none' }), s('path', { id: 'arco-bajo', stroke: 'none', d: 'M 13 100 A 87 87 0 0 0 187 100', fill: 'none' }),
      s('circle', { cx: 100, cy: 100, r: 96, fill: 'none', 'stroke-width': 4 }), s('circle', { cx: 100, cy: 100, r: 67, fill: 'none', 'stroke-width': 1.6 }),
      enArco('arco-alto', D.negocio), enArco('arco-bajo', D.mes),
      s('text', { x: 100, y: 91, 'font-size': 29, 'font-weight': 700, 'text-anchor': 'middle' }, 'Cerrado'), s('path', { d: 'M56 102h88', 'stroke-width': 1.4 }), s('text', { x: 100, y: 124, 'font-size': 19, 'font-weight': 700, 'text-anchor': 'middle' }, e.cerrado));
    return n;
  }

  // ---------- Guía ----------

  function huincha() {
    const cuerpo = $('guia');
    cuerpo.className = `guia ${g.estado}`;
    const abrir = boton('unero', 'Guía', 'guia', () => { g = { ...g, estado: 'abierta' }; guardar(); pintar('cerrar-guia'); });
    const cerrar = () => { g = { ...g, estado: 'cerrada' }; guardar(); pintar('guia'); };
    if (g.estado === 'cerrada') { cuerpo.replaceChildren(abrir); return; }
    const cabeza = (texto) => h('div.cabeza', null, h('h2', null, 'Guía'), boton('escrito', texto, 'cerrar-guia', cerrar, { 'aria-label': `${texto}: cerrar la guía` }));
    if (g.estado === 'ofrecida') {
      cuerpo.replaceChildren(h('div.huincha', null, cabeza('Ahora no'), h('p', null, `Te acompaño a cuadrar ${D.mes.split(' ')[0]}, de la cartola al mes timbrado, en ${G.pasos.length} pasos.`),
        boton('principal', 'Empezar', 'empezar', () => { g = { ...g, estado: 'abierta' }; guardar(); pintar('muestrame'); }, { 'data-ancla': 'empezar' })));
      return;
    }
    const i = G.actual(g, e);
    cuerpo.replaceChildren(h('div.huincha', null, cabeza('Cerrar'),
      h('ol.pasos', null, G.pasos.map((p, n) => h('li', { clase: G.listo(g, e, n) ? 'hecho' : n === i ? 'ahora' : '', 'aria-current': n === i && 'step' }, h('span', null, `${n + 1} ${p.titulo}`), p.hecho(e, g) ? h('span.va', null, h('span.oculto', null, 'Hecho. Faltaban '), pesos(g.montos[n] ?? L.cuentas(e).falta)) : G.listo(g, e, n) && h('span.va', null, 'Saltado')))),
      h('div.paso', { 'aria-live': 'polite' }, i < 0
        ? [h('p', null, e.cerrado ? 'Noviembre quedó cuadrado y timbrado.' : 'Llegaste al final de la guía.'), h('p.suave', null, L.cuentas(e).sinPareja ? 'Puedes reabrir el mes y seguir con lo que quedó sin pareja, o empezar de nuevo.' : 'No quedó nada sin explicar.'), boton('secundario', 'Empezar de nuevo', 'de-nuevo', empezarDeNuevo)]
        : [h('p', null, G.pasos[i].hacer), h('p.suave', null, G.pasos[i].porque), h('div.acciones', null, boton('secundario', 'Muéstrame dónde', 'muestrame', mostrarDonde), boton('escrito', 'Saltar', 'saltar', () => { g = { ...g, saltados: [...g.saltados, i] }; guardar(); pintar('muestrame'); }, { 'aria-label': `Saltar el paso ${i + 1}` }))])));
  }

  function mostrarDonde() {
    const i = G.actual(g, e);
    if (i < 0) return;
    if (e.cerrado && i < G.pasos.length - 1) { avisar('El mes está timbrado. Reábrelo en Cerrar para seguir con este paso.'); return; }
    ui = { ...G.pasos[i].ir(ui), confirmando: false };
    recien = [];
    pintar();
    const n = document.querySelector('.senalado');
    if (!n) return;
    // En el teléfono se muestra desde el abono, para comparar con él a la vista.
    alaVista(n, angosto() && n.dataset.ancla === 'opcion' ? n.closest('.papeles') : n);
    (n.matches('button') ? n : n.querySelector('input, button')).focus({ preventScroll: true });
  }

  /** La marca amarilla alrededor del control que toca. */
  function senalar() {
    document.querySelectorAll('.senalado').forEach((n) => n.classList.remove('senalado'));
    const i = g.estado === 'abierta' ? G.actual(g, e) : -1;
    if (i >= 0) document.querySelector(`[data-ancla="${G.pasos[i].ancla(e, ui)}"]`)?.classList.add('senalado');
  }

  /** Deja a la vista el elemento, partiendo si se puede desde otro más arriba. Solo se mueve si hace falta. */
  function alaVista(n, desde = n) {
    if (!n) return;
    const r = n.getBoundingClientRect(), d = desde.getBoundingClientRect(), alto = getComputedStyle($('canto')).position === 'sticky' ? $('canto').offsetHeight : 0;
    const piso = aviso && angosto() ? $('aviso').getBoundingClientRect().top : innerHeight;
    if (d.top >= alto + 8 && r.bottom <= piso - 8) return;
    const sube = d.top - alto - (desde === n ? Math.min(90, innerHeight * 0.12) : 6);
    scrollBy({ top: Math.max(sube, Math.min(r.bottom - piso + 16, r.top - alto - 16)), behavior: quieto() ? 'auto' : 'smooth' });
  }

  // ---------- El hilo entre las páginas ----------

  function hilo() {
    const libro = $('libro');
    libro.querySelector('.hilos')?.remove();
    if (angosto() || ui.hoja !== 'calzar') return;
    const base = libro.getBoundingClientRect();
    const banco = libro.querySelector('.banco .renglon.elegido > .linea');
    const otros = [...libro.querySelectorAll(ui.vista === 'decidir' ? '[data-opcion]' : '.papeles .renglon.elegido > .linea')];
    if (!banco || !otros.length) return;
    const firme = ui.vista === 'lineas' || Boolean(libro.querySelector('.opcion.firme'));
    const r = banco.getBoundingClientRect(), x1 = r.right - base.left, y1 = r.top + r.height / 2 - base.top;
    const n = s('svg', { class: `hilos${firme ? ' firme' : ''}`, 'aria-hidden': 'true', width: base.width, height: base.height });
    n.append(s('circle', { cx: x1, cy: y1, r: 4 }));
    for (const o of otros) {
      const c = (o.querySelector('.renglones') || o).getBoundingClientRect(), x2 = c.left - base.left, y2 = c.top + c.height / 2 - base.top, m = (x1 + x2) / 2;
      n.append(s('path', { d: `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}` }), s('circle', { cx: x2, cy: y2, r: 4 }));
    }
    libro.append(n);
  }

  // ---------- Dibujar ----------

  function pintar(foco) {
    const antes = foco || document.activeElement?.dataset?.foco;
    const c = L.cuentas(e);
    canto(c);
    huincha();
    const libro = $('libro');
    libro.className = `libro ${ui.hoja} ${ui.hoja === 'calzar' ? `${ui.vista} ve-${ui.pagina}` : ''}`;
    libro.replaceChildren(...(ui.hoja === 'cerrar' ? hojaCerrar(c) : ui.hoja === 'explicar' ? hojaExplicar() : ui.vista === 'decidir' ? hojaDecidir() : hojaLineas()));
    senalar();
    if (antes) document.querySelector(`[data-foco="${antes}"]`)?.focus({ preventScroll: true });
    if (foco) alaVista(document.activeElement);
    hilo();
  }

  // Flechas: arriba y abajo recorren la página; izquierda y derecha pasan a la de al lado, a la misma altura.
  $('libro').addEventListener('keydown', (x) => {
    const l = x.target.closest?.('button.linea');
    if (!l || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(x.key) || x.altKey || x.ctrlKey || x.metaKey) return;
    const de = (n) => [...n.querySelectorAll('button.linea')].filter((b) => b.offsetParent);
    const mia = l.closest('.pagina');
    let va;
    if (x.key === 'ArrowUp' || x.key === 'ArrowDown') { const t = de(mia); va = t[t.indexOf(l) + (x.key === 'ArrowDown' ? 1 : -1)]; }
    else {
      const otra = $('libro').querySelector(x.key === 'ArrowRight' ? '.papeles' : '.banco');
      const y = l.getBoundingClientRect().top;
      if (otra !== mia) va = de(otra).sort((p, q) => Math.abs(p.getBoundingClientRect().top - y) - Math.abs(q.getBoundingClientRect().top - y))[0];
    }
    if (!va) return;
    x.preventDefault();
    va.focus({ preventScroll: true });
    alaVista(va);
  });
  $('reiniciar').addEventListener('click', empezarDeNuevo);
  new ResizeObserver(hilo).observe($('libro'));
  pintar();
})();
