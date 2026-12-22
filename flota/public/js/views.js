// Control de Flota — pantallas

const pageHead = (titulo, desc, acciones = '', crumbs = '') => `
  <div class="page-head"><div>${crumbs ? `<div class="crumbs">${crumbs}</div>` : ''}<h1>${titulo}</h1>${desc ? `<p>${desc}</p>` : ''}</div>
  ${acciones ? `<div class="actions">${acciones}</div>` : ''}</div>`;

// =====================================================================
// PANEL
// =====================================================================
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Los mismos números del gráfico, para lectores de pantalla o para copiarlos.
const tablaSerie = (serie) => `<details class="serie-tabla"><summary>Ver estos montos en una tabla</summary><div class="table-wrap"><table><thead><tr><th>Mes</th>${CATS.map((c) => `<th class="num">${c}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${serie.map((m) => `<tr><td>${m.label}</td>${CATS.map((c) => `<td class="num">${money(m[c])}</td>`).join('')}<td class="num"><b>${money(m.total)}</b></td></tr>`).join('')}</tbody></table></div></details>`;
async function viewPanel() {
  const p = await api('/panel');
  const k = p.kpis;
  const accessLinks = ME.rol === 'admin'
    ? '<a class="btn" href="#/usuarios">Gestionar usuarios</a>'
    : ME.rol === 'editor' ? ''
    : '<a class="btn" href="#/datos">Descargar reportes</a>';
  if (!k.vehiculos) {
    const description = puede('editar')
      ? 'Agregue su primer vehículo o importe una planilla para comenzar.'
      : 'Los indicadores se mostrarán cuando su equipo registre vehículos.';
    view.innerHTML = pageHead('Panel de flota', description, accessLinks) +
      '<section class="card"><h2>Sin vehículos registrados</h2>' +
      (puede('editar') ? '<div class="actions"><button type="button" class="btn-primary" id="primerVehiculo">Agregar vehículo</button><a class="btn" href="#/datos">Importar vehículos</a></div>'
        : '<p class="muted">Desde aquí podrá consultar el estado y los costos de la flota.</p>') + '</section>';
    if (puede('editar')) $('#primerVehiculo').onclick = () => vehiculoForm();
    return;
  }
  const delta = k.gasto_tramo_ant ? (k.gasto_mes - k.gasto_tramo_ant) / k.gasto_tramo_ant : null;
  const pctComp = Math.round((k.completos / Math.max(1, k.vehiculos)) * 100);
  const sem = p.semaforo, totSem = Object.values(sem).reduce((a, b) => a + b, 0) || 1;
  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';

  // Tareas sugeridas, de lo más urgente a lo menos
  const tareas = [
    [k.mantencion_vencida, 'rojo', 'Mantenciones vencidas', 'Vehículos que pasaron su km o fecha de mantención. Riesgo de falla y pérdida de garantía.', '#/alertas?tipo=Mantención&nivel=critica'],
    [k.docs_vencidos, 'rojo', 'Documentos vencidos', 'Permiso, SOAP, revisión técnica o seguro vencido: el vehículo no debería circular.', '#/alertas?tipo=Documentos&nivel=critica'],
    [k.licencias_vencidas, 'rojo', 'Licencias de conducir vencidas', 'Conductores con la licencia vencida: no deberían manejar.', '#/conductores?licencia=vencida'],
    [k.licencias - k.licencias_vencidas, 'amarillo', 'Licencias por vencer (30 días)', 'Avise a los conductores para que la renueven.', '#/conductores?licencia=por_vencer'],
    [k.docs_por_vencer, 'amarillo', 'Documentos por vencer (30 días)', 'Agende la renovación con tiempo.', '#/alertas?tipo=Documentos&nivel=alta'],
    [k.mantencion_proxima, 'amarillo', 'Mantenciones próximas', 'Reserve hora en el taller antes de que se cumplan.', '#/alertas?tipo=Mantención&nivel=media'],
    [k.consumo_anomalo, 'amarillo', 'Consumo de combustible alto', 'Rinden al menos 20% menos de lo esperado: revise fallas o uso indebido de la tarjeta.', '#/alertas?tipo=Consumo de combustible'],
    [k.km_desactualizado, 'amarillo', 'Kilometraje sin actualizar', 'Sin lectura en más de 45 días. Sin km no se puede calcular mantención ni costo por km.', '#/kilometraje'],
    [k.incidentes_abiertos, 'amarillo', 'Incidentes abiertos', 'Multas, choques o fallas pendientes de cerrar.', '#/incidentes?estado=Abierto'],
    [k.vehiculos - k.completos, 'azul', 'Fichas incompletas', 'Vehículos sin marca, modelo, año o km. Complételas de a poco.', '#/vehiculos?incompletos=1'],
    [k.sin_conductor, 'azul', 'Vehículos activos sin conductor', 'Asigne un responsable a cada vehículo.', '#/vehiculos?sin_conductor=1'],
  ].filter((t) => t[0] > 0);

  view.innerHTML = `
    ${pageHead(ME.demo ? saludo : `${saludo}, ${esc(ME.nombre.split(' ')[0])}`, `Así está su flota al ${fdate(p.hoy)}. ${puede('editar') ? 'Empiece por “¿Qué hago hoy?”, ordenada de lo más urgente a lo menos.' : 'Su perfil es de consulta: puede revisar todo y descargar reportes.'}`,
      `${accessLinks}<button data-perm="editar" id="bGasto">${ico('mas')}Registrar gasto</button><button data-perm="editar" class="btn-primary" id="bKm">${ico('odometro')}Cargar kilometraje</button>`)}
    ${callout('panel-intro', '<b>¿Primera vez aquí?</b> <p>El <b>semáforo</b> muestra el estado de cada vehículo y la lista <b>¿Qué hago hoy?</b> le dice qué resolver. Toque los íconos <span class="help" aria-hidden="true">?</span> para ver qué significa cada número. La guía completa está en <a href="#/ayuda">Ayuda</a>.</p>')}

    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h2>${puede('editar') ? '¿Qué hago hoy?' : 'Pendientes de la flota'} ${help('Tareas sugeridas a partir de las alertas. Haga clic en una para ver los vehículos y resolverlas.')}</h2><span class="muted small">${tareas.length ? plural(tareas.length, 'tema') + ' pendiente' + (tareas.length > 1 ? 's' : '') : ''}</span></div>
        <div class="tasks">${tareas.length ? tareas.map(([n, c, t, d, href]) => `<a class="task ${c}" href="${href}"><span class="n">${n}</span><span class="t"><b>${t}</b><span>${d}</span></span><span class="muted" aria-hidden="true">→</span></a>`).join('')
          : '<div class="task ok"><span class="n">✓</span><span class="t"><b>Todo al día</b><span>No hay tareas pendientes.</span></span></div>'}</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Semáforo de la flota ${help('Cada vehículo toma el color de su problema más grave. Rojo: acción inmediata. Amarillo: revisar pronto. Verde: al día. Gris: inactivo.')}</h2><span class="muted small">${k.vehiculos} vehículos</span></div>
        <div class="sem-bar">${['rojo', 'amarillo', 'verde', 'gris'].filter((s) => sem[s]).map((s) => `<a href="#/vehiculos?semaforo=${s}" style="width:${(sem[s] / totSem) * 100}%;background:var(--st-${s})" tabindex="-1" aria-hidden="true" data-tip="${plural(sem[s], 'vehículo')}: ${SEM[s][0]}"></a>`).join('')}</div>
        <div class="sem-legend">${['rojo', 'amarillo', 'verde', 'gris'].map((s) => `<a href="#/vehiculos?semaforo=${s}"><b>${sem[s]}</b><span class="sem sem-${s}"><span class="dot dot-${s}"></span>${SEM[s][0]}</span></a>`).join('')}</div>
        <div class="agenda"><h3>Próximos 60 días ${help('Documentos, licencias y mantenciones que se cumplen pronto. La fecha de una mantención por km se estima con lo que el vehículo recorre al mes.')}</h3>
          ${p.agenda.length ? `<ol>${p.agenda.slice(0, 6).map((x) => `<li><time datetime="${x.fecha}"><b>${Number(x.fecha.slice(8))}</b>${MES_CORTO[Number(x.fecha.slice(5, 7)) - 1]}</time><span><a href="${x.vehiculo_id ? '#/vehiculos/' + x.vehiculo_id : '#/conductores?q=' + encodeURIComponent(x.quien)}">${esc(x.quien)}</a> ${esc(x.que)}${x.estimada ? ' <span class="muted">(estimada)</span>' : ''}</span><span class="muted small">${x.dias === 0 ? 'hoy' : x.dias === 1 ? 'mañana' : x.dias + ' días'}</span></li>`).join('')}</ol>${p.agenda.length > 6 ? `<p class="muted small">Y ${plural(p.agenda.length - 6, 'vencimiento')} más en este período.</p>` : ''}` : '<p class="muted small">Nada vence en los próximos 60 días.</p>'}
        </div>
      </div>
    </div>

    <div class="grid kpis mt">
      <div class="card kpi"><div class="label">Gasto de este mes ${help(`Suma de todos los gastos registrados en el mes en curso (día ${p.dia_mes} de ${p.dias_mes}). Se compara con los mismos días del mes anterior.`)}</div><div class="value">${moneyC(k.gasto_mes)}</div>
        <div class="sub">${delta == null ? 'Sin gastos en el mismo tramo del mes anterior' : Math.abs(delta) < .005 ? `Igual que en los mismos días del mes anterior (${moneyC(k.gasto_tramo_ant)})` : `<span class="${delta > 0 ? 'delta-up' : 'delta-down'}">${delta > 0 ? '▲' : '▼'} ${nf(Math.abs(delta) * 100, 0)}%</span> frente a los mismos días del mes anterior (${moneyC(k.gasto_tramo_ant)})`}</div></div>
      <div class="card kpi"><div class="label">Gasto promedio mensual ${help('Promedio de los últimos 12 meses, contando desde el primero con gastos. Es el mejor número para presupuestar.')}</div><div class="value">${moneyC(k.prom_mensual)}</div>
        <div class="sub">${money(k.prom_por_vehiculo)} por vehículo al mes</div></div>
      <div class="card kpi"><div class="label">Costo por kilómetro ${help('Todo lo gastado en 12 meses dividido por los km recorridos. Sirve para comparar vehículos y decidir cuándo conviene reemplazar uno.')}</div><div class="value">${money(k.costo_km)}</div>
        <div class="sub">${nf(k.km_mes)} km recorridos al mes</div></div>
      <div class="card kpi"><div class="label">Rendimiento de combustible ${help('Compara lo que rinden los vehículos (últimos 90 días) con lo esperado. 100% = rinden lo que deberían.')}</div><div class="value">${k.cumplimiento_rend ? nf(k.cumplimiento_rend * 100, 0) + '%' : '—'}</div>
        <div class="sub">${k.consumo_anomalo ? `<a href="#/alertas?tipo=Consumo de combustible">${plural(k.consumo_anomalo, 'vehículo')} con consumo alto</a>` : 'del rendimiento esperado'}</div></div>
      <a class="card kpi" href="#/vehiculos?incompletos=1"><div class="label">Fichas completas ${help('Vehículos con marca, modelo, año y kilometraje registrados.')}</div><div class="value">${k.completos} <small>/ ${k.vehiculos}</small></div>
        <div class="meter ${pctComp > 90 ? 'verde' : pctComp > 70 ? 'amarillo' : 'rojo'}"><div style="width:${pctComp}%"></div></div></a>
    </div>

    <div class="grid cols-2 mt">
      <div class="card"><div class="card-head"><h2>Gasto mensual por categoría</h2><span class="muted small">Toque un mes para ver el detalle</span></div>
        <div class="chart" id="chMes"></div><div class="legend" id="lgMes"></div>${tablaSerie(p.serie)}</div>
      <div class="card"><div class="card-head"><h2>¿En qué se gasta?</h2><span class="muted small">12 meses · ${moneyC(k.gasto_12m)}</span></div><div id="chCat"></div></div>
    </div>
    <div class="grid cols-3 mt">
      <div class="card"><div class="card-head"><h2>Vehículos por marca</h2></div><div id="chMarca"></div></div>
      <div class="card"><div class="card-head"><h2>Gasto mensual por sede</h2></div><div id="chSede"></div></div>
      <div class="card"><div class="card-head"><h2>Costo mensual por tipo ${help('Gasto promedio de un vehículo de cada tipo en un mes.')}</h2></div><div id="chTipo"></div></div>
    </div>
    <div class="grid cols-2e mt">
      <div class="card"><div class="card-head"><h2>Los que más gastaron este mes</h2><a href="#/vehiculos?sort=gasto_mes&dir=desc" class="small">Ver todos →</a></div>
        <div class="table-wrap"><table><thead><tr><th>Patente</th><th>Vehículo</th><th class="num">Este mes</th><th class="num">Su promedio</th></tr></thead><tbody>
        ${p.top.map((t) => `<tr class="clickable" data-id="${t.id}"><td>${enlacePlaca(t.id, t.patente)}</td><td>${nombreVeh(t)}<span class="sub">${esc(t.sede || '')}</span></td><td class="num">${money(t.gasto_mes)}</td><td class="num muted">${money(t.prom_mensual)}</td></tr>`).join('')}
        </tbody></table></div></div>
      <div class="card"><div class="card-head"><h2>Alertas críticas</h2><a href="#/alertas?nivel=critica" class="small">Ver todas →</a></div>
        <div class="list" id="urgentes">${p.alertasTop.map((a, i) => `<div class="item"><a class="grow" href="${a.vehiculo_id ? '#/vehiculos/' + a.vehiculo_id : '#/conductores'}">${nivelBadge(a.nivel)} &nbsp;<b>${esc(a.patente || a.conductor)}</b> · ${esc(a.mensaje)}</a>${botonAccion(a, i)}</div>`).join('') || empty('Sin alertas críticas')}</div></div>
    </div>`;

  $('#bGasto').onclick = () => gastoForm();
  $('#bKm').onclick = () => (location.hash = '#/kilometraje');
  enlazarAcciones($('#urgentes'), p.alertasTop);
  filasNavegables(view);
  const keys = CATS.map((c) => ({ key: c, name: c, color: CAT_COLOR[c] }));
  Charts.stackedBars($('#chMes'), p.serie, keys, { format: money, axisFormat: moneyC, label: 'Gasto mensual por categoría' });
  $('#lgMes').innerHTML = keys.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('');
  const tot = p.porCategoria.reduce((a, c) => a + c.total, 0) || 1;
  Charts.hBars($('#chCat'), p.porCategoria.map((c) => ({ name: c.categoria, value: c.total, color: CAT_COLOR[c.categoria] })),
    { format: (v) => `${moneyC(v)} · ${nf((v / tot) * 100, 0)}%`, tip: (it) => `<b>${esc(it.name)}</b><div class="row"><span>12 meses</span><span class="num">${money(it.value)}</span></div><div class="row"><span>Al mes</span><span class="num">${money(it.value / 12)}</span></div>` });
  Charts.hBars($('#chMarca'), p.porMarca.slice(0, 10).map((m) => ({ name: m.nombre === 'Sin datos' ? 'Sin marca' : m.nombre, value: m.cantidad, extra: m, href: '#/vehiculos?marca=' + encodeURIComponent(m.nombre === 'Sin datos' ? '__sin__' : m.nombre) })),
    { format: nf, tip: (it) => `<b>${esc(it.name)}</b><div class="row"><span>Vehículos</span><span class="num">${it.value}</span></div><div class="row"><span>Gasto por vehículo al mes</span><span class="num">${money(it.extra.prom_por_vehiculo)}</span></div>` });
  Charts.hBars($('#chSede'), p.porSede.map((m) => ({ name: m.nombre, value: m.prom_mensual, extra: m })).sort((a, b) => b.value - a.value),
    { format: moneyC, tip: (it) => `<b>${esc(it.name)}</b><div class="row"><span>Vehículos</span><span class="num">${it.extra.cantidad}</span></div><div class="row"><span>Gasto al mes</span><span class="num">${money(it.value)}</span></div>` });
  Charts.hBars($('#chTipo'), p.porTipo.map((m) => ({ name: m.nombre, value: m.prom_por_vehiculo, extra: m })).sort((a, b) => b.value - a.value),
    { format: moneyC, tip: (it) => `<b>${esc(it.name)}</b><div class="row"><span>Vehículos</span><span class="num">${it.extra.cantidad}</span></div><div class="row"><span>Por vehículo al mes</span><span class="num">${money(it.value)}</span></div>` });
}

// =====================================================================
// VEHÍCULOS
// =====================================================================
// Con mouse sirve toda la fila; con teclado, la patente es un enlace.
function filasNavegables(raiz) {
  $$('tr[data-id]', raiz).forEach((tr) => { if (tr.dataset.id) tr.onclick = (e) => { if (!e.target.closest('a, button')) location.hash = '#/vehiculos/' + tr.dataset.id; }; });
}
// Al escribir rápido, una respuesta vieja no debe pisar a la última.
function turno() { let n = 0; return () => { const mio = ++n; return () => mio === n; }; }
const VF0 = { q: '', semaforo: '', marca: '', tipo: '', estado: '', sede: '', area: '', incompletos: '', con_alertas: '', sin_conductor: '', sort: 'semaforo_ord', dir: 'asc', page: 1 };
const vf = { ...VF0 };
async function viewVehiculos(params) {
  if (params && [...params.keys()].length) { Object.assign(vf, VF0); for (const [k, v] of params) vf[k] = v; history.replaceState(null, '', '#/vehiculos'); }
  const o = await opciones();
  const sel = (name, label, arr) => `<select data-f="${name}" aria-label="${label}"><option value="">${label}</option>${arr.map(([v, t]) => `<option value="${esc(v)}" ${vf[name] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const pairs = (a) => a.map((x) => [x, x]);
  const hayFiltros = Object.keys(VF0).some((k) => !['sort', 'dir', 'page'].includes(k) && vf[k]);
  view.innerHTML = `
    ${pageHead('Vehículos', 'Toda la flota. Haga clic en un vehículo para ver su ficha completa, gastos, kilometraje e incidentes.',
      `<a class="btn" id="bExpV" href="/exportar/vehiculos.csv">${ico('bajar')}Exportar a Excel</a><button class="btn-primary" data-perm="editar" id="bVeh">${ico('mas')}Agregar vehículo</button>`)}
    <div class="card">
      <div class="chips mb" id="chipsSem">${[['', 'Todos'], ['rojo', SEM.rojo[0]], ['amarillo', SEM.amarillo[0]], ['verde', SEM.verde[0]], ['gris', SEM.gris[0]]].map(([s, t]) => `<button type="button" class="chip ${vf.semaforo === s ? 'on' : ''}" aria-pressed="${vf.semaforo === s}" data-sem="${s}">${s ? `<span class="dot dot-${s}"></span>` : ''}${t}</button>`).join('')}</div>
      <div class="toolbar">
        <input type="search" data-f="q" placeholder="Buscar patente, marca, conductor, VIN…" value="${esc(vf.q)}" aria-label="Buscar">
        ${sel('tipo', 'Todos los tipos', pairs(o.tipos))}
        ${sel('sede', 'Todas las sedes', pairs(o.sedes))}
        ${sel('marca', 'Todas las marcas', [['__sin__', 'Sin marca registrada'], ...pairs(o.marcas)])}
        ${sel('estado', 'Todos los estados', pairs(o.estados))}
        ${sel('area', 'Todas las áreas', pairs(o.areas))}
        <select id="vOrden" class="solo-movil" aria-label="Ordenar por">${opt([['semaforo_ord:asc', 'Orden: más urgentes'], ['patente:asc', 'Orden: patente'], ['gasto_mes:desc', 'Orden: mayor gasto del mes'], ['costo_km:desc', 'Orden: mayor costo por km'], ['km_actual:desc', 'Orden: mayor kilometraje']], vf.sort + ':' + vf.dir)}</select>
      </div>
      <div class="toolbar">
        <label class="check"><input type="checkbox" data-f="incompletos" ${vf.incompletos ? 'checked' : ''}> Fichas incompletas</label>
        <label class="check"><input type="checkbox" data-f="sin_conductor" ${vf.sin_conductor ? 'checked' : ''}> Sin conductor</label>
        <label class="check"><input type="checkbox" data-f="con_alertas" ${vf.con_alertas ? 'checked' : ''}> Con alertas</label>
        <span class="spacer"></span>
        ${hayFiltros ? '<button class="btn-sm btn-ghost" id="bLimpiar">Limpiar filtros</button>' : ''}
        <span class="muted small" id="vResumen" role="status"></span>
      </div>
      <div class="table-wrap" id="vTabla"><div class="loading">Cargando…</div></div>
      <div class="pager" id="vPager"></div>
    </div>`;
  $('#bVeh').onclick = () => vehiculoForm();
  if ($('#bLimpiar')) $('#bLimpiar').onclick = () => { Object.assign(vf, VF0); viewVehiculos(); };
  const reload = () => { vf.page = 1; viewVehiculos(); };
  $$('[data-sem]').forEach((b) => b.onclick = () => { vf.semaforo = b.dataset.sem; reload(); });
  $$('[data-f]').forEach((el) => {
    if (el.type === 'search') el.addEventListener('input', debounce(() => { vf.q = el.value; vf.page = 1; cargarTablaVehiculos(); }));
    else if (el.type === 'checkbox') el.addEventListener('change', () => { vf[el.dataset.f] = el.checked ? '1' : ''; reload(); });
    else el.addEventListener('change', () => { vf[el.dataset.f] = el.value; reload(); });
  });
  $('#vOrden').onchange = (e) => { [vf.sort, vf.dir] = e.target.value.split(':'); vf.page = 1; cargarTablaVehiculos(); };
  await cargarTablaVehiculos();
  if (vf.q) { const s = $('[data-f=q]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
}
const turnoVehiculos = turno();
async function cargarTablaVehiculos() {
  const vigente = turnoVehiculos();
  const qs = new URLSearchParams(Object.entries(vf).filter(([, v]) => v !== '' && v != null)).toString();
  const d = await api('/vehiculos?' + qs);
  if (!vigente() || !$('#vTabla')) return;
  $('#bExpV').href = '/exportar/vehiculos.csv?' + qs;
  $('#vResumen').innerHTML = `${plural(d.total, 'vehículo')} · gasto del mes <b>${money(d.resumen.gasto_mes)}</b>`;
  const cols = [['semaforo_ord', 'Estado'], ['patente', 'Patente'], ['marca', 'Vehículo'], ['conductor_nombre', 'Conductor'], ['sede', 'Sede'], ['km_actual', 'Kilometraje', 'num'], ['gasto_mes', 'Gasto este mes', 'num'], ['prom_mensual', 'Promedio mensual', 'num'], ['costo_km', '$ por km', 'num']];
  const arrow = (c) => vf.sort === c ? `<span class="arrow">${vf.dir === 'desc' ? '▼' : '▲'}</span>` : '';
  $('#vTabla').innerHTML = d.rows.length ? `<table><thead><tr>${cols.map(([c, t, cl]) => `<th class="sortable ${cl || ''}" aria-sort="${vf.sort === c ? (vf.dir === 'desc' ? 'descending' : 'ascending') : 'none'}"><button type="button" data-s="${c}">${t} ${arrow(c)}</button></th>`).join('')}</tr></thead><tbody>
    ${d.rows.map((v) => `<tr class="clickable" data-id="${v.id}">
      <td>${semBadge(v.semaforo)}</td>
      <td>${enlacePlaca(v.id, v.patente)}</td>
      <td>${nombreVeh(v)} ${!v.completo ? '<span class="tag-warn" data-tip="Faltan datos básicos (marca, modelo, año o km)">incompleto</span>' : ''}<span class="sub">${esc(v.tipo || '')}${v.anio ? ' · ' + v.anio : ''}${v.estado !== 'Activo' ? ' · ' + esc(v.estado) : ''}</span></td>
      <td>${v.conductor_nombre ? esc(v.conductor_nombre) : '<span class="missing">Sin asignar</span>'}</td>
      <td>${esc(v.sede || '—')}<span class="sub">${esc(v.area || '')}</span></td>
      <td class="num">${v.km_actual ? nf(v.km_actual) : '<span class="missing">sin dato</span>'}<span class="sub" ${v.dias_sin_lectura > 45 ? 'style="color:var(--st-amarillo)"' : ''}>${v.km_actual ? hace(v.dias_sin_lectura) : ''}</span></td>
      <td class="num">${money(v.gasto_mes)}</td><td class="num">${money(v.prom_mensual)}</td>
      <td class="num">${v.costo_km ? money(v.costo_km) : '—'}</td>
    </tr>`).join('')}</tbody></table>`
    : empty('No hay vehículos con esos filtros', '<br>Pruebe quitando algún filtro.', '<button class="btn-sm" id="limpiarFiltros">Limpiar filtros</button>');
  $$('#vTabla th button').forEach((th) => th.onclick = () => {
    const c = th.dataset.s;
    if (vf.sort === c) vf.dir = vf.dir === 'asc' ? 'desc' : 'asc'; else { vf.sort = c; vf.dir = ['patente', 'marca', 'sede', 'conductor_nombre', 'semaforo_ord'].includes(c) ? 'asc' : 'desc'; }
    void cargarTablaVehiculos().then(() => $(`#vTabla [data-s=${c}]`)?.focus());
  });
  filasNavegables($('#vTabla'));
  const clear = $('#limpiarFiltros');
  if (clear) clear.onclick = () => { Object.assign(vf, VF0); history.replaceState(null, '', '#/vehiculos'); void viewVehiculos(); };
  pager($('#vPager'), d, (p) => { vf.page = p; cargarTablaVehiculos(); });
}
function avisarGastoEliminado(r) {
  toast(r.mantencion === 'anterior' ? 'Gasto eliminado. La próxima mantención se calcula desde la mantención anterior.'
    : r.mantencion === 'sin_datos' ? 'Gasto eliminado. Era la única mantención registrada: ingrese la última para volver a recibir avisos.' : 'Gasto eliminado');
}
function pager(el, d, go) {
  const pages = Math.max(1, Math.ceil(d.total / d.limit));
  el.innerHTML = d.total <= d.limit ? '' : `<span class="muted small">Mostrando ${(d.page - 1) * d.limit + 1}–${Math.min(d.total, d.page * d.limit)} de ${nf(d.total)}</span>
    <span class="actions"><button class="btn-sm" ${d.page <= 1 ? 'disabled' : ''} data-p="${d.page - 1}">← Anterior</button><span class="small">Página ${d.page} de ${pages}</span><button class="btn-sm" ${d.page >= pages ? 'disabled' : ''} data-p="${d.page + 1}">Siguiente →</button></span>`;
  $$('button[data-p]', el).forEach((b) => (b.onclick = () => go(Number(b.dataset.p))));
}

// =====================================================================
// FICHA DEL VEHÍCULO
// =====================================================================
async function viewDetalle(id, params) {
  const d = await api('/vehiculos/' + id);
  const v = d.vehiculo, s = d.stats || {}, m = d.mantencion, c = d.conductor;
  const tabInicial = params?.get('tab') || 'resumen';
  const mantColor = m.km_restantes != null && m.km_restantes <= 0 || m.dias_restantes != null && m.dias_restantes < 0 ? 'rojo' : (m.pct ?? 0) > 85 ? 'amarillo' : 'verde';
  const lic = c?.venc_licencia ? Math.round((new Date(c.venc_licencia) - new Date(todayISO())) / 86400000) : null;
  const abiertos = d.incidentes.filter((i) => i.estado === 'Abierto').length;

  view.innerHTML = `
    <div class="crumbs"><a href="#/vehiculos">Vehículos</a> › ${esc(v.patente)}</div>
    <div class="page-head">
      <div class="detail-head">${placa(v.patente, 'grande')}
        <div><h1>${nombreVeh(v)}</h1><p style="margin:2px 0 0">${esc(v.tipo || 'Tipo sin registrar')}${v.anio ? ' · ' + v.anio : ''}${v.combustible ? ' · ' + esc(v.combustible) : ''} · ${estadoBadge(v.estado)} ${semBadge(d.semaforo)}</p></div></div>
      <div class="actions">
        <button data-perm="editar" id="bKm">${ico('odometro')}Registrar km</button>
        <button data-perm="editar" id="bG">${ico('pesos')}Gasto</button>
        <button data-perm="editar" id="bInc">${ico('alerta')}Incidente</button>
        <button data-perm="editar" id="bEd">${ico('lapiz')}Editar ficha</button>
        <button data-perm="eliminar" class="btn-ghost btn-danger" id="bDel">${ico('basura')}Eliminar</button>
      </div>
    </div>
    <div class="tabs" role="tablist" aria-label="Secciones de la ficha">
      ${[['resumen', 'Resumen'], ['gastos', 'Gastos', d.gastos.length], ['km', 'Kilometraje', d.lecturas.length], ['incidentes', 'Incidentes', d.incidentes.length], ['ficha', 'Ficha técnica']]
        .map(([t, n, cnt]) => `<button type="button" role="tab" id="tab-${t}" aria-controls="tabBody" data-t="${t}">${n}${cnt != null ? ` <span class="count">${cnt}</span>` : ''}</button>`).join('')}
    </div>
    <div id="tabBody" role="tabpanel"></div>`;

  const tabs = {
    resumen: () => `
      ${d.alertas.length ? `<div class="card mb"><div class="card-head"><h2>Pendientes de este vehículo</h2></div><div class="list" id="vAlertas">${d.alertas.map((a, i) => `<div class="item"><span class="grow">${nivelBadge(a.nivel)} &nbsp;${esc(a.mensaje)} <span class="muted small">· ${esc(a.tipo)}</span></span>${botonAccion(a, i)}</div>`).join('')}</div></div>`
        : `<div class="callout bien">${ico('ok')}<div><b>Todo al día.</b><p>Este vehículo no tiene pendientes.</p></div></div>`}
      <div class="grid kpis kpis-6">
        <div class="card kpi"><div class="label">Kilometraje actual</div><div class="value">${v.km_actual ? nf(v.km_actual) : '—'} <small>km</small></div><div class="sub">Última lectura: ${s.ultima_lectura ? `${fdate(s.ultima_lectura)} (${hace(s.dias_sin_lectura)})` : 'nunca'}</div></div>
        <div class="card kpi"><div class="label">Recorre al mes ${help('Promedio de km por mes según las lecturas de los últimos 12 meses.')}</div><div class="value">${s.km_mes != null ? nf(s.km_mes) : '—'} <small>km</small></div></div>
        <div class="card kpi"><div class="label">Gasto este mes</div><div class="value">${moneyC(s.gasto_mes)}</div><div class="sub">Mes anterior: ${moneyC(s.gasto_mes_ant)}</div></div>
        <div class="card kpi"><div class="label">Gasto promedio mensual</div><div class="value">${moneyC(s.prom_mensual)}</div><div class="sub">Últimos 12 meses: ${moneyC(s.gasto_12m)}</div></div>
        <div class="card kpi"><div class="label">Costo por km ${help('Todo lo gastado en 12 meses dividido por los km recorridos.')}</div><div class="value">${s.costo_km ? money(s.costo_km) : '—'}</div></div>
        <div class="card kpi"><div class="label">Rendimiento ${help('Km por litro en los últimos 90 días (método tanque a tanque). Se compara con el rendimiento esperado de la ficha.')}</div><div class="value">${s.rend_90 ? nf(s.rend_90, 1) : '—'} <small>km/l</small></div>
          <div class="sub">${v.combustible === 'Eléctrico' ? 'No aplica a un vehículo eléctrico' : v.rendimiento_ref ? `Esperado: ${nf(v.rendimiento_ref, 1)} km/l ${s.rend_90 ? (s.rend_90 < v.rendimiento_ref * 0.8 ? '<span style="color:var(--bad)">▼ bajo</span>' : '<span style="color:var(--good)">✓ normal</span>') : ''}` : 'Defina el esperado en la ficha'}</div></div>
      </div>
      <div class="grid cols-3 mt">
        <div class="card">
          <div class="card-head"><h2>Próxima mantención ${help(`Se hace cada ${nf(m.intervalo_km)} km o cada ${m.intervalo_meses} meses, lo que ocurra primero.`)}</h2></div>
          ${m.prox_km || m.prox_fecha ? `
            <div class="meter ${mantColor}"><div style="width:${Math.round(m.pct ?? 0)}%"></div></div>
            <dl class="ficha mt">
              <dt>Por km</dt><dd>${m.prox_km ? `a los <b>${nf(m.prox_km)}</b> km · ${m.km_restantes > 0 ? `faltan ${nf(m.km_restantes)}` : `<span style="color:var(--bad)">pasado por ${nf(-m.km_restantes)}</span>`}` : '—'}</dd>
              <dt>Por fecha</dt><dd>${m.prox_fecha ? `${fdate(m.prox_fecha)} · ${m.dias_restantes >= 0 ? `${m.dias_restantes === 0 ? 'hoy' : 'en ' + plural(m.dias_restantes, 'día')}` : `<span style="color:var(--bad)">vencida hace ${plural(-m.dias_restantes, 'día')}</span>`}` : '—'}</dd>
              <dt>Última</dt><dd>${v.fecha_ult_servicio ? fdate(v.fecha_ult_servicio) : '—'}${v.km_ult_servicio ? ` · ${nf(v.km_ult_servicio)} km` : ''}</dd>
            </dl>` : empty('Sin datos de mantención', '<br>Registre la última mantención para empezar a controlarla.')}
          <button class="btn-sm mt" data-perm="editar" id="bMant">Registrar mantención realizada</button>
        </div>
        <div class="card">
          <div class="card-head"><h2>Documentos</h2><button class="btn-sm btn-ghost" data-perm="editar" id="bDocs">Actualizar</button></div>
          ${d.documentos.map((x) => `<div class="doc-row"><span>${esc(x.nombre)}</span><span></span>${diasBadge(x.dias, x.fecha)}</div>`).join('')}
        </div>
        <div class="card">
          <div class="card-head"><h2>Conductor</h2>${c ? '' : '<button class="btn-sm" data-perm="editar" id="bAsig">Asignar</button>'}</div>
          ${c ? `<p style="margin:0 0 6px"><b style="font-size:15px">${esc(c.nombre)}</b></p>
            <dl class="ficha"><dt>Teléfono</dt><dd>${c.telefono ? `<a href="tel:${esc(c.telefono.replace(/\s/g, ''))}">${esc(c.telefono)}</a>` : '—'}</dd>
            <dt>Licencia</dt><dd>${esc(c.licencia_clase || '—')} ${diasBadge(lic, c.venc_licencia)}</dd><dt>RUT</dt><dd>${esc(c.rut || '—')}</dd></dl>`
            : empty('Sin conductor asignado', '<br>Asigne un responsable para saber quién usa el vehículo.')}
          ${abiertos ? `<p class="mt" style="margin-bottom:0"><a href="#" id="lnkInc">${plural(abiertos, 'incidente abierto', 'incidentes abiertos')}</a></p>` : ''}
        </div>
      </div>
      <div class="card mt"><div class="card-head"><h2>Gasto mensual (12 meses)</h2></div><div class="chart" id="chV"></div><div class="legend" id="lgV"></div>${tablaSerie(d.serie)}</div>`,

    gastos: () => `<div class="card">
      <div class="card-head"><h2>Gastos del vehículo</h2><div class="actions"><a class="btn btn-sm" href="/exportar/gastos.csv?vehiculo_id=${v.id}">${ico('bajar')}Exportar</a><button class="btn-sm btn-primary" data-perm="editar" id="bG2">${ico('mas')}Registrar gasto</button></div></div>
      ${d.gastos.length ? `<div class="table-wrap scroll-registros"><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Detalle</th><th class="num">Litros</th><th class="num">Km</th><th class="num">Monto</th><th></th></tr></thead><tbody>
        ${d.gastos.map((g) => `<tr><td class="nowrap">${fdate(g.fecha)}</td><td>${catTag(g.categoria)}${g.preventivo ? ' <span class="badge b-azul">preventiva</span>' : ''}</td><td>${esc(g.descripcion || '')}<span class="sub">${esc(g.proveedor || '')}${g.comprobante ? ' · ' + esc(g.comprobante) : ''}</span></td><td class="num">${g.litros ? nf(g.litros, 1) : ''}</td><td class="num">${g.km ? nf(g.km) : ''}</td><td class="num">${money(g.monto)}</td><td><button class="icon-btn" data-perm="eliminar" data-del-g="${g.id}" aria-label="Eliminar gasto del ${fdate(g.fecha)} por ${money(g.monto)}">${ico('basura')}</button></td></tr>`).join('')}
        </tbody></table></div>` : empty('Sin gastos registrados', '', '<button class="btn-sm" data-perm="editar" id="bPrimerGasto">Registrar el primero</button>')}</div>`,

    km: () => `<div class="card">
      <div class="card-head"><h2>Historial de kilometraje</h2><button class="btn-sm btn-primary" data-perm="editar" id="bKm2">${ico('odometro')}Registrar km</button></div>
      ${d.lecturas.length ? `<div class="table-wrap scroll-registros"><table><thead><tr><th>Fecha</th><th class="num">Odómetro</th><th class="num">Recorrido desde la anterior</th><th></th></tr></thead><tbody>
        ${d.lecturas.map((l, i) => { const prev = d.lecturas[i + 1]; return `<tr><td>${fdate(l.fecha)}</td><td class="num">${km(l.km)}</td><td class="num muted">${prev ? '+' + nf(l.km - prev.km) + ' km' : ''}</td><td><button class="icon-btn" data-perm="eliminar" data-del-l="${l.id}" aria-label="Eliminar lectura del ${fdate(l.fecha)}">${ico('basura')}</button></td></tr>`; }).join('')}
        </tbody></table></div>` : empty('Sin lecturas de kilometraje', '<br>Sin km no se puede calcular mantención ni costo por km.')}</div>`,

    incidentes: () => `<div class="card">
      <div class="card-head"><h2>Incidentes</h2><button class="btn-sm btn-primary" data-perm="editar" id="bInc2">${ico('mas')}Registrar incidente</button></div>
      ${d.incidentes.length ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th>Conductor</th><th class="num">Costo</th><th>Estado</th></tr></thead><tbody>
        ${d.incidentes.map((i) => `<tr${puede('editar') ? ` class="clickable" data-inc="${i.id}"` : ''}><td class="nowrap">${fdate(i.fecha)}</td><td>${puede('editar') ? `<button type="button" class="enlace">${esc(i.tipo)}</button>` : esc(i.tipo)}</td><td>${esc(i.descripcion || '')}</td><td>${esc(i.conductor_nombre || '—')}</td><td class="num">${i.costo != null ? money(i.costo) : '—'}</td><td>${i.estado === 'Abierto' ? '<span class="badge b-amarillo">Abierto</span>' : '<span class="badge b-verde">Cerrado</span>'}</td></tr>`).join('')}
        </tbody></table></div>` : empty('Sin incidentes registrados', '<br>Aquí quedarán multas, choques, fallas y robos.')}</div>`,

    ficha: () => {
      const f = (x) => x == null || x === '' ? '<span class="missing">Sin registrar</span>' : esc(x);
      const secc = [
        ['Identificación', [['Patente', esc(v.patente)], ['Marca', sinDato(v.marca) ? f(null) : f(v.marca)], ['Modelo', f(v.modelo)], ['Año', f(v.anio)], ['Tipo', f(v.tipo)], ['Combustible', f(v.combustible)], ['Color', f(v.color)], ['N° chasis (VIN)', f(v.vin)], ['N° motor', f(v.num_motor)]], 'id'],
        ['Asignación', [['Estado', esc(v.estado)], ['Sede', f(v.sede)], ['Área / centro de costo', f(v.area)], ['Conductor', f(v.conductor_nombre)], ['Propiedad', f(v.propiedad)], ['Tarjeta combustible', f(v.tarjeta_combustible)]], 'asig'],
        ['Mantención y consumo', [['Mantención cada', `${nf(m.intervalo_km)} km o ${m.intervalo_meses} meses`], ['Rendimiento esperado', v.rendimiento_ref ? nf(v.rendimiento_ref, 1) + ' km/l' : f(null)], ['Última mantención', v.fecha_ult_servicio ? `${fdate(v.fecha_ult_servicio)} · ${km(v.km_ult_servicio)}` : f(null)]], 'mant'],
        ['Compra', [['Fecha de compra', v.fecha_compra ? fdate(v.fecha_compra) : f(null)], ['Valor de compra', v.valor_compra ? money(v.valor_compra) : f(null)], ['Registrado en el sistema', fdate(v.creado_en)], ['Notas', f(v.notas)]], 'otros'],
      ];
      return `<div class="grid cols-2e">${secc.map(([t, rows, sec]) => `<div class="card"><div class="card-head"><h2>${t}</h2><button class="btn-sm btn-ghost" data-perm="editar" data-sec="${sec}" aria-label="Editar ${t.toLowerCase()}">${ico('lapiz')}Editar</button></div><dl class="ficha">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>`).join('')}</div>`;
    },
  };

  const oKm = () => kmForm(v);
  const enlazar = (t) => {
    const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
    on('#bMant', () => gastoForm({ vehiculo_id: v.id, categoria: 'Mantenimiento', preventivo: true }));
    on('#bDocs', () => documentoForm(v.id));
    on('#bAsig', () => vehiculoForm(v, 'asig'));
    on('#lnkInc', (e) => { e.preventDefault(); mostrar('incidentes'); });
    on('#bPrimerGasto', () => gastoForm({ vehiculo_id: v.id }));
    on('#bG2', () => gastoForm({ vehiculo_id: v.id }));
    on('#bKm2', oKm);
    on('#bInc2', () => incidenteForm(null, { vehiculo_id: v.id }));
    if ($('#vAlertas')) enlazarAcciones($('#vAlertas'), d.alertas);
    $$('[data-sec]').forEach((b) => b.onclick = () => vehiculoForm(v, b.dataset.sec));
    if (puede('editar')) $$('[data-inc]').forEach((tr) => tr.onclick = () => incidenteForm(d.incidentes.find((i) => i.id === Number(tr.dataset.inc))));
    $$('[data-del-g]').forEach((b) => b.onclick = async () => { if (!(await confirmDialog('Eliminar gasto', '¿Eliminar este gasto? No se puede deshacer.'))) return; avisarGastoEliminado(await api('/gastos/' + b.dataset.delG, { method: 'DELETE' })); refreshBadge(); viewDetalle(id, new URLSearchParams('tab=gastos')); });
    $$('[data-del-l]').forEach((b) => b.onclick = async () => { if (!(await confirmDialog('Eliminar lectura', '¿Eliminar esta lectura de kilometraje?'))) return; await api('/lecturas/' + b.dataset.delL, { method: 'DELETE' }); toast('Lectura eliminada'); await refrescarDatos(); viewDetalle(id, new URLSearchParams('tab=km')); });
    if (t === 'resumen') {
      const keys = CATS.map((x) => ({ key: x, name: x, color: CAT_COLOR[x] }));
      Charts.stackedBars($('#chV'), d.serie, keys, { format: money, axisFormat: moneyC, height: 230, label: 'Gasto mensual de ' + v.patente });
      $('#lgV').innerHTML = keys.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('');
    }
  };
  const mostrar = (t) => {
    $$('.tabs button').forEach((b) => { b.classList.toggle('active', b.dataset.t === t); b.setAttribute('aria-selected', b.dataset.t === t); b.tabIndex = b.dataset.t === t ? 0 : -1; });
    $('#tabBody').setAttribute('aria-labelledby', 'tab-' + t);
    $('#tabBody').innerHTML = tabs[t]();
    enlazar(t);
  };
  $$('.tabs button').forEach((b) => b.onclick = () => {
    const next = `#/vehiculos/${id}?tab=${b.dataset.t}`;
    history.replaceState(null, '', next);
    mostrar(b.dataset.t);
  });
  $('#bEd').onclick = () => vehiculoForm(v);
  $('#bKm').onclick = oKm;
  $('#bG').onclick = () => gastoForm({ vehiculo_id: v.id });
  $('#bInc').onclick = () => incidenteForm(null, { vehiculo_id: v.id });
  $('#bDel').onclick = async () => {
    if (!(await confirmDialog('Eliminar vehículo', `Se eliminará <b>${esc(v.patente)}</b> junto con sus ${d.gastos.length} gastos, ${d.lecturas.length} lecturas de km y ${d.incidentes.length} incidentes. <b>No se puede deshacer.</b><br><br>Si el vehículo se vendió o dejó de usarse, es mejor cambiar su estado a <i>Inactivo</i> para conservar el historial.`, 'Eliminar definitivamente'))) return;
    await api('/vehiculos/' + v.id, { method: 'DELETE' }); toast('Vehículo eliminado'); await refrescarDatos(); location.hash = '#/vehiculos';
  };
  $('.tabs').onkeydown = (e) => {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!paso) return;
    const botones = $$('.tabs button'), otro = botones.at((botones.indexOf(document.activeElement) + paso) % botones.length);
    otro.click(); otro.focus();
  };
  mostrar(Object.hasOwn(tabs, tabInicial) ? tabInicial : 'resumen');
}

// =====================================================================
// KILOMETRAJE — carga rápida
// =====================================================================
const kf = { q: '', sede: '', orden: 'antiguas' };
async function viewKilometraje() {
  const edita = puede('editar');
  const o = await opciones();
  const d = await api('/vehiculos?limit=1000&sort=patente');
  const activos = d.rows.filter((v) => v.estado !== 'Inactivo');
  view.innerHTML = `
    ${pageHead(edita ? 'Carga rápida de kilometraje' : 'Kilometraje', edita ? 'Actualice el odómetro de muchos vehículos de una vez. Escriba solo los que tenga; los vacíos no se tocan.' : 'Última lectura del odómetro de cada vehículo.')}
    ${!edita ? '' : callout('km-rutina', '<b>Rutina recomendada:</b> <p>una vez por semana (por ejemplo, los lunes) pida a cada conductor una foto del odómetro y cárguelas aquí. Con eso el sistema calcula mantenciones, costo por km y consumo.</p>', 'calendario')}
    <div class="card pad-0">
      <div class="card-aire">
        <div class="toolbar">
          <input type="search" id="kQ" aria-label="Filtrar por patente o conductor" placeholder="Filtrar por patente o conductor…" value="${esc(kf.q)}">
          <select id="kSede" aria-label="Sede"><option value="">Todas las sedes</option>${o.sedes.map((s) => `<option ${kf.sede === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select id="kOrden" aria-label="Orden">${opt([['antiguas', 'Primero los más desactualizados'], ['patente', 'Por patente']], kf.orden)}</select>
          <label class="check" data-perm="editar">Fecha de lectura <input type="date" id="kFecha" value="${todayISO()}" max="${todayISO()}"></label>
        </div>
      </div>
      <div class="table-wrap" id="kTabla"></div>
      <div class="sticky-save" data-perm="editar"><span class="muted" id="kCont" role="status">Ningún cambio</span><button class="btn-primary" id="kGuardar" data-perm="editar" disabled>Guardar lecturas</button></div>
    </div>`;
  const valores = new Map(); // vehiculo_id -> texto ingresado (se conserva al filtrar)
  const contar = () => {
    const n = [...valores.values()].filter((x) => parseNum(x)).length;
    $('#kCont').textContent = n ? `${plural(n, 'lectura')} por guardar` : 'Ningún cambio';
    $('#kGuardar').disabled = !n;
  };
  const dibujar = () => {
    const t = kf.q.toLowerCase();
    let rows = activos.filter((v) => (!kf.sede || v.sede === kf.sede) && (!t || v.patente.toLowerCase().includes(t) || (v.conductor_nombre || '').toLowerCase().includes(t)));
    rows = rows.sort(kf.orden === 'antiguas' ? (a, b) => (b.dias_sin_lectura ?? 9999) - (a.dias_sin_lectura ?? 9999) : (a, b) => a.patente.localeCompare(b.patente));
    $('#kTabla').innerHTML = `<table><thead><tr><th>Patente</th><th>Vehículo</th><th>Conductor</th><th class="num">Último km</th><th>Última lectura</th>${edita ? '<th class="num">Nuevo km</th><th>Diferencia</th>' : '<th class="num">Recorre al mes</th>'}</tr></thead><tbody>
      ${rows.map((v) => `<tr><td>${enlacePlaca(v.id, v.patente)}</td><td>${nombreVeh(v)}</td><td>${esc(v.conductor_nombre || '—')}</td><td class="num">${v.km_actual ? nf(v.km_actual) : '—'}</td>
        <td>${v.dias_sin_lectura == null ? '<span class="badge b-rojo">nunca</span>' : v.dias_sin_lectura > 45 ? `<span class="badge b-amarillo">${hace(v.dias_sin_lectura)}</span>` : `<span class="muted">${hace(v.dias_sin_lectura)}</span>`}</td>
        ${!edita ? `<td class="num">${v.km_mes != null ? km(v.km_mes) : '—'}</td>` : `<td class="num"><input class="km-input" data-v="${v.id}" inputmode="numeric" placeholder="${v.km_actual ? nf(v.km_actual) : 'km'}" value="${esc(valores.get(v.id) || '')}" aria-label="Nuevo km de ${esc(v.patente)}"></td>
        <td class="small" data-dif="${v.id}" aria-live="polite"></td>`}</tr>`).join('')}
      </tbody></table>${rows.length ? '' : empty('Sin vehículos con ese filtro')}`;
    $$('.km-input').forEach((inp) => {
      const v = activos.find((x) => x.id === Number(inp.dataset.v));
      const validar = () => {
        valores.set(v.id, inp.value);
        const k = parseNum(inp.value), el = $(`[data-dif="${v.id}"]`);
        inp.classList.remove('ok', 'err', 'warn');
        if (!inp.value) { el.textContent = ''; }
        else if (!k) { inp.classList.add('err'); el.innerHTML = '<span style="color:var(--bad)">Número inválido</span>'; }
        else if (v.km_actual && k < v.km_actual) { inp.classList.add('err'); el.innerHTML = '<span style="color:var(--bad)">Menor al último</span>'; }
        else if (v.km_actual && k - v.km_actual > 3000 * Math.max(1, v.dias_sin_lectura ?? 1)) { inp.classList.add('warn'); el.innerHTML = `<span style="color:var(--st-amarillo)">+${nf(k - v.km_actual)} ¿seguro?</span>`; }
        else { inp.classList.add('ok'); el.innerHTML = v.km_actual ? `<span style="color:var(--good)">+${nf(k - v.km_actual)} km</span>` : 'primera lectura'; }
        contar();
      };
      inp.addEventListener('input', validar);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const all = $$('.km-input'); all[all.indexOf(inp) + 1]?.focus(); } });
      if (inp.value) validar();
    });
  };
  $('#kQ').oninput = debounce((e) => { kf.q = e.target.value; dibujar(); }, 150);
  $('#kSede').onchange = (e) => { kf.sede = e.target.value; dibujar(); };
  $('#kOrden').onchange = (e) => { kf.orden = e.target.value; dibujar(); };
  $('#kGuardar').onclick = async () => {
    const fecha = $('#kFecha').value;
    const items = [...valores.entries()].filter(([, t]) => parseNum(t)).map(([vid, t]) => ({ vehiculo_id: vid, km: parseNum(t), fecha }));
    $('#kGuardar').disabled = true;
    try {
      const r = await api('/km/lote', { method: 'POST', body: { items } });
      const dudosas = r.errores.filter((e) => e.codigo === 'CONFIRMAR_KM');
      if (dudosas.length && await confirmDialog('Hay saltos de kilometraje muy grandes', dudosas.map((e) => esc(e.error)).join('<br>') + '<br><br>¿Los números son correctos?', 'Sí, guardar igual', false)) {
        const otra = await api('/km/lote', { method: 'POST', body: { items: items.filter((it) => dudosas.some((e) => e.vehiculo_id === it.vehiculo_id)).map((it) => ({ ...it, confirmar: true })) } });
        r.guardados += otra.guardados;
        r.errores = r.errores.filter((e) => e.codigo !== 'CONFIRMAR_KM').concat(otra.errores);
      }
      for (const it of items) if (!r.errores.some((e) => e.vehiculo_id === it.vehiculo_id)) valores.delete(it.vehiculo_id);
      if (r.errores.length) {
        openModal(`<h2>Se guardaron ${r.guardados} de ${items.length}</h2><p class="lead">Estas lecturas tienen problemas y no se guardaron. Corríjalas y vuelva a guardar:</p>
          <div class="list">${r.errores.map((e) => `<div class="item">${esc(e.error)}</div>`).join('')}</div><div class="form-actions"><button class="btn-primary" data-close>Entendido</button></div>`);
      } else toast(`${plural(r.guardados, 'lectura guardada', 'lecturas guardadas')}`);
      await refrescarDatos();
      const nuevo = await api('/vehiculos?limit=1000&sort=patente');
      activos.splice(0, activos.length, ...nuevo.rows.filter((v) => v.estado !== 'Inactivo'));
      dibujar(); contar();
    } catch (e) { toastError(e, 'No se pudo guardar el kilometraje'); $('#kGuardar').disabled = false; }
  };
  dibujar();
}

// =====================================================================
// CONDUCTORES
// =====================================================================
const cf = { q: '', sede: '', licencia: '', sin_vehiculo: '' };
async function viewConductores(params) {
  if (params && [...params.keys()].length) { Object.assign(cf, { q: '', sede: '', licencia: '', sin_vehiculo: '' }); for (const [k, v] of params) cf[k] = v; history.replaceState(null, '', '#/conductores'); }
  const o = await opciones();
  const todos = await api('/conductores');
  const venc = todos.filter((c) => c.activo && c.dias_licencia != null && c.dias_licencia < 0).length;
  const porV = todos.filter((c) => c.activo && c.dias_licencia != null && c.dias_licencia >= 0 && c.dias_licencia <= 30).length;
  view.innerHTML = `
    ${pageHead('Conductores', 'Quién maneja cada vehículo y el estado de su licencia de conducir.',
      `<a class="btn" id="bExpC" href="/exportar/conductores.csv">${ico('bajar')}Exportar</a><button class="btn-primary" data-perm="editar" id="bNC">${ico('mas')}Agregar conductor</button>`)}
    <div class="grid kpis mb">
      <button class="card kpi" data-lic=""><div class="label">Conductores activos</div><div class="value">${todos.filter((c) => c.activo).length}</div><div class="sub">${todos.filter((c) => c.activo && !c.vehiculos).length} sin vehículo asignado</div></button>
      <button class="card kpi" data-lic="vencida"><div class="label"><span class="dot dot-rojo"></span> Licencia vencida</div><div class="value">${venc}</div><div class="sub">No deberían manejar</div></button>
      <button class="card kpi" data-lic="por_vencer"><div class="label"><span class="dot dot-amarillo"></span> Licencia vence en 30 días</div><div class="value">${porV}</div><div class="sub">Avíseles para renovar</div></button>
    </div>
    <div class="card">
      <div class="toolbar">
        <input type="search" id="cQ" aria-label="Buscar conductor" placeholder="Buscar nombre, RUT, patente…" value="${esc(cf.q)}">
        <select id="cSede" aria-label="Sede"><option value="">Todas las sedes</option>${o.sedes.map((s) => `<option ${cf.sede === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <select id="cLic" aria-label="Licencia">${opt([['', 'Todas las licencias'], ['vencida', 'Licencia vencida'], ['por_vencer', 'Vence en 30 días']], cf.licencia)}</select>
        <label class="check"><input type="checkbox" id="cSin" ${cf.sin_vehiculo ? 'checked' : ''}> Sin vehículo</label>
      </div>
      <div class="table-wrap" id="cTabla"></div>
    </div>`;
  const dibujar = () => {
    const t = cf.q.toLowerCase();
    const rows = todos.filter((c) => (!t || [c.nombre, c.rut, c.vehiculos, c.telefono].some((x) => x && x.toLowerCase().includes(t)))
      && (!cf.sede || c.sede === cf.sede) && (!cf.sin_vehiculo || (!c.vehiculos && c.activo))
      && (!cf.licencia || (c.activo && cf.licencia === 'vencida' ? c.dias_licencia != null && c.dias_licencia < 0 : c.activo && c.dias_licencia != null && c.dias_licencia >= 0 && c.dias_licencia <= 30)));
    $('#bExpC').href = '/exportar/conductores.csv?' + new URLSearchParams(Object.entries(cf).filter(([, v]) => v));
    $('#cTabla').innerHTML = rows.length ? `<table><thead><tr><th>Nombre</th><th>Contacto</th><th>Sede</th><th>Licencia</th><th>Vehículo</th><th class="num">Incidentes (12 m)</th><th>Estado</th></tr></thead><tbody>
      ${rows.map((c) => `<tr class="${puede('editar') ? 'clickable' : ''} ${c.activo ? '' : 'inactive-row'}" data-c="${c.id}"><td>${puede('editar') ? `<button type="button" class="enlace"><b>${esc(c.nombre)}</b></button>` : `<b>${esc(c.nombre)}</b>`}<span class="sub">${esc(c.rut || '')}</span></td>
        <td>${esc(c.telefono || '—')}<span class="sub">${esc(c.email || '')}</span></td><td>${esc(c.sede || '—')}</td>
        <td>${c.licencia_clase ? `<b>${esc(c.licencia_clase)}</b> ` : ''}${diasBadge(c.dias_licencia, c.venc_licencia)}</td>
        <td>${c.vehiculos ? c.vehiculos.split(', ').map((p) => enlacePlaca(o.vehiculos.find((v) => v.patente === p)?.id ?? c.vehiculo_id, p)).join(' ') : '<span class="missing">Sin asignar</span>'}</td>
        <td class="num">${c.incidentes_12m || '—'}${c.incidentes_abiertos ? ` <span class="badge b-amarillo">${plural(c.incidentes_abiertos, 'abierto')}</span>` : ''}</td>
        <td>${c.activo ? '<span class="badge b-verde">Activo</span>' : '<span class="badge b-gris">Inactivo</span>'}</td></tr>`).join('')}
      </tbody></table><p class="muted small" style="margin:10px 0 0">${plural(rows.length, 'conductor', 'conductores')}${puede('editar') ? ' · toque uno para editarlo' : ''}</p>`
      : empty('No hay conductores con ese filtro');
    $$('[data-c]').forEach((tr) => tr.onclick = (event) => { if (!event.target.closest('a') && puede('editar')) conductorForm(todos.find((c) => c.id === Number(tr.dataset.c))); });
  };
  $('#bNC').onclick = () => conductorForm();
  $('#cQ').oninput = debounce((e) => { cf.q = e.target.value; dibujar(); }, 150);
  $('#cSede').onchange = (e) => { cf.sede = e.target.value; dibujar(); };
  $('#cLic').onchange = (e) => { cf.licencia = e.target.value; dibujar(); };
  $('#cSin').onchange = (e) => { cf.sin_vehiculo = e.target.checked ? '1' : ''; dibujar(); };
  $$('[data-lic]').forEach((b) => b.onclick = () => { cf.licencia = b.dataset.lic; $('#cLic').value = cf.licencia; dibujar(); });
  dibujar();
}

// =====================================================================
// INCIDENTES
// =====================================================================
const inf = { estado: '', tipo: '', q: '' };
async function viewIncidentes(params) {
  if (params && [...params.keys()].length) { Object.assign(inf, { estado: '', tipo: '', q: '' }); for (const [k, v] of params) inf[k] = v; history.replaceState(null, '', '#/incidentes'); }
  const o = await opciones();
  const todos = await api('/incidentes');
  const hace12 = new Date(); hace12.setFullYear(hace12.getFullYear() - 1);
  const anio = todos.filter((i) => i.fecha >= iso(hace12));
  const costo = anio.reduce((a, i) => a + (i.costo || 0), 0);
  view.innerHTML = `
    ${pageHead('Incidentes', 'Multas, choques, fallas en ruta, robos y cualquier evento con un vehículo. Mantenga abiertos los que están pendientes y ciérrelos al resolverlos.',
      `<a class="btn" id="bExpI" href="/exportar/incidentes.csv">${ico('bajar')}Exportar</a><button class="btn-primary" data-perm="editar" id="bNI">${ico('mas')}Registrar incidente</button>`)}
    <div class="grid kpis mb">
      <button class="card kpi" data-est="Abierto"><div class="label"><span class="dot dot-amarillo"></span> Abiertos</div><div class="value">${todos.filter((i) => i.estado === 'Abierto').length}</div><div class="sub">Pendientes de resolver</div></button>
      <div class="card kpi"><div class="label">Últimos 12 meses</div><div class="value">${anio.length}</div><div class="sub">${o.tipos_incidente.map((t) => [t, anio.filter((i) => i.tipo === t).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t, n]) => `${n} ${t.split(' /')[0].toLowerCase()}`).join(' · ')}</div></div>
      <div class="card kpi"><div class="label">Costo informado (12 meses)</div><div class="value">${moneyC(costo)}</div><div class="sub">Multas y daños declarados</div></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <input type="search" id="iQ" aria-label="Buscar incidente" placeholder="Buscar patente, conductor o detalle…" value="${esc(inf.q)}">
        <select id="iEst" aria-label="Estado">${opt([['', 'Abiertos y cerrados'], ['Abierto', 'Solo abiertos'], ['Cerrado', 'Solo cerrados']], inf.estado)}</select>
        <select id="iTipo" aria-label="Tipo"><option value="">Todos los tipos</option>${o.tipos_incidente.map((t) => `<option ${inf.tipo === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      </div>
      <div class="table-wrap" id="iTabla"></div>
    </div>`;
  const dibujar = () => {
    const t = inf.q.toLowerCase();
    const rows = todos.filter((i) => (!inf.estado || i.estado === inf.estado) && (!inf.tipo || i.tipo === inf.tipo) && (!t || [i.patente, i.conductor_nombre, i.descripcion].some((x) => x && x.toLowerCase().includes(t))));
    $('#bExpI').href = '/exportar/incidentes.csv?' + new URLSearchParams(Object.entries(inf).filter(([, v]) => v));
    $('#iTabla').innerHTML = rows.length ? `<table><thead><tr><th>Fecha</th><th>Patente</th><th>Tipo</th><th>Detalle</th><th>Conductor</th><th class="num">Costo</th><th>Estado</th><th></th></tr></thead><tbody>
      ${rows.map((i) => `<tr class="${puede('editar') ? 'clickable' : ''}" data-i="${i.id}"><td class="nowrap">${fdate(i.fecha)}</td><td>${enlacePlaca(i.vehiculo_id, i.patente)}</td>
        <td>${puede('editar') ? `<button type="button" class="enlace">${esc(i.tipo)}</button>` : esc(i.tipo)}</td><td>${esc(i.descripcion || '')}</td><td>${esc(i.conductor_nombre || '—')}</td><td class="num">${i.costo != null ? money(i.costo) : '—'}</td>
        <td>${i.estado === 'Abierto' ? `<span class="badge ${i.dias > 30 ? 'b-rojo' : 'b-amarillo'}">Abierto · ${plural(i.dias, 'día')}</span>` : `<span class="badge b-verde">Cerrado</span>`}</td>
        <td>${i.estado === 'Abierto' ? `<button class="btn-sm" data-perm="editar" data-cerrar="${i.id}">Cerrar</button>` : ''}</td></tr>`).join('')}
      </tbody></table>` : empty('Sin incidentes con ese filtro');
    $$('[data-i]').forEach((tr) => tr.onclick = (event) => { if (!event.target.closest('a') && puede('editar')) incidenteForm(todos.find((i) => i.id === Number(tr.dataset.i))); });
    $$('[data-cerrar]').forEach((b) => b.onclick = async (e) => {
      e.stopPropagation();
      if (!(await confirmDialog('Cerrar incidente', 'Marque el incidente como <b>resuelto</b> (multa pagada, daño reparado, etc.).', 'Cerrar incidente', false))) return;
      await api('/incidentes/' + b.dataset.cerrar, { method: 'PUT', body: { estado: 'Cerrado' } }); toast('Incidente cerrado'); refreshBadge(); viewIncidentes();
    });
  };
  $('#bNI').onclick = () => incidenteForm();
  $('#iQ').oninput = debounce((e) => { inf.q = e.target.value; dibujar(); }, 150);
  $('#iEst').onchange = (e) => { inf.estado = e.target.value; dibujar(); };
  $('#iTipo').onchange = (e) => { inf.tipo = e.target.value; dibujar(); };
  $$('[data-est]').forEach((b) => b.onclick = () => { inf.estado = b.dataset.est; $('#iEst').value = inf.estado; dibujar(); });
  dibujar();
}

// =====================================================================
// GASTOS
// =====================================================================
const PRESETS = { mes: ['Este mes', () => [monthStart(0), monthEnd(0)]], ant: ['Mes anterior', () => [monthStart(-1), monthEnd(-1)]], '3m': ['Últimos 3 meses', () => [monthStart(-2), monthEnd(0)]], '12m': ['Últimos 12 meses', () => [monthStart(-11), monthEnd(0)]] };
const gf = { preset: 'mes', desde: '', hasta: '', categoria: '', sede: '', q: '', page: 1 };
async function viewGastos() {
  const o = await opciones();
  if (gf.preset) [gf.desde, gf.hasta] = PRESETS[gf.preset][1]();
  view.innerHTML = `
    ${pageHead('Gastos', 'Todo lo que se paga por los vehículos: combustible, mantenciones, reparaciones, neumáticos, seguros y otros.',
      `<a class="btn" id="bExpG" href="#">${ico('bajar')}Exportar a Excel</a><button class="btn-primary" data-perm="editar" id="bG">${ico('mas')}Registrar gasto</button>`)}
    <div class="card mb">
      <div class="chips mb">${Object.entries(PRESETS).map(([k, [t]]) => `<button type="button" class="chip ${gf.preset === k ? 'on' : ''}" aria-pressed="${gf.preset === k}" data-pr="${k}">${t}</button>`).join('')}</div>
      <div class="toolbar">
        <label class="check">Desde <input type="date" data-f="desde" value="${gf.desde}"></label>
        <label class="check">Hasta <input type="date" data-f="hasta" value="${gf.hasta}"></label>
        <select data-f="categoria" aria-label="Categoría"><option value="">Todas las categorías</option>${o.categorias.map((c) => `<option ${gf.categoria === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select data-f="sede" aria-label="Sede"><option value="">Todas las sedes</option>${o.sedes.map((c) => `<option ${gf.sede === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <input type="search" data-f="q" aria-label="Buscar gasto" placeholder="Patente, proveedor, boleta…" value="${esc(gf.q)}">
      </div>
    </div>
    <div class="grid cols-g">
      <div class="card"><div class="kpi"><div class="label">Total del período</div><div class="value" id="gTotal">—</div><div class="sub" id="gCount"></div></div><h3 class="mt">Por categoría</h3><div id="gCat"></div></div>
      <div class="card"><div class="table-wrap" id="gTabla"><div class="loading">Cargando…</div></div><div class="pager" id="gPager"></div></div>
    </div>`;
  $('#bG').onclick = () => gastoForm();
  $$('[data-pr]').forEach((b) => b.onclick = () => { gf.preset = b.dataset.pr; gf.page = 1; viewGastos(); });
  $$('[data-f]').forEach((el) => {
    const h = () => { gf[el.dataset.f] = el.value; if (['desde', 'hasta'].includes(el.dataset.f)) { gf.preset = ''; $$('[data-pr]').forEach((b) => b.classList.remove('on')); } gf.page = 1; cargarGastos(); };
    el.addEventListener(el.type === 'search' ? 'input' : 'change', el.type === 'search' ? debounce(h) : h);
  });
  cargarGastos();
}
const turnoGastos = turno();
async function cargarGastos() {
  const vigente = turnoGastos();
  const p = Object.fromEntries(Object.entries(gf).filter(([k, v]) => v && k !== 'preset'));
  const qs = new URLSearchParams(p).toString();
  $('#bExpG').href = '/exportar/gastos.csv?' + qs;
  let d;
  try { d = await api('/gastos?' + qs); }
  catch (e) { if (vigente() && $('#gTabla')) $('#gTabla').innerHTML = empty('No se pudieron mostrar los gastos', esc(e.message)); return; }
  if (!vigente() || !$('#gTabla')) return;
  $('#gTotal').textContent = money(d.suma);
  $('#gCount').textContent = `${plural(d.total, 'registro')} · ${gf.desde ? 'desde el ' + fdate(gf.desde) : 'desde el inicio'} ${gf.hasta ? 'hasta el ' + fdate(gf.hasta) : ''}${d.litros ? ` · ${nf(d.litros)} litros` : ''}`;
  Charts.hBars($('#gCat'), d.por_categoria.map((c) => ({ name: c.categoria, value: c.total, color: CAT_COLOR[c.categoria] })), { format: moneyC });
  $('#gTabla').innerHTML = d.rows.length ? `<table><thead><tr><th>Fecha</th><th>Patente</th><th>Categoría</th><th>Detalle</th><th class="num">Monto</th><th></th></tr></thead><tbody>
    ${d.rows.map((g) => `<tr><td class="nowrap">${fdate(g.fecha)}</td><td>${enlacePlaca(g.vehiculo_id, g.patente)}<span class="sub">${esc(g.sede || '')}</span></td>
      <td>${catTag(g.categoria)}${g.preventivo ? '<span class="sub">preventiva</span>' : ''}</td>
      <td>${esc(g.descripcion || '')}<span class="sub">${esc(g.proveedor || '')}${g.comprobante ? ' · ' + esc(g.comprobante) : ''}${g.litros ? ' · ' + nf(g.litros, 1) + ' L' : ''}</span></td>
      <td class="num">${money(g.monto)}</td><td><button class="icon-btn" data-perm="eliminar" data-del="${g.id}" aria-label="Eliminar gasto de ${esc(g.patente)} por ${money(g.monto)}">${ico('basura')}</button></td></tr>`).join('')}
    </tbody></table>` : empty('No hay gastos en este período', '<br>Cambie las fechas o quite algún filtro.');
  $$('#gTabla [data-del]').forEach((b) => b.onclick = async () => { if (!(await confirmDialog('Eliminar gasto', '¿Eliminar este gasto? No se puede deshacer.'))) return; avisarGastoEliminado(await api('/gastos/' + b.dataset.del, { method: 'DELETE' })); refreshBadge(); cargarGastos(); });
  pager($('#gPager'), d, (pg) => { gf.page = pg; cargarGastos(); });
}

// =====================================================================
// ALERTAS
// =====================================================================
const EXPLICA = {
  'Mantención': 'Cada vehículo debe ir al taller cada cierta cantidad de km o meses (lo que ocurra primero). Saltarse la mantención aumenta las fallas y puede anular la garantía. Al registrar la mantención como gasto, la alerta se apaga sola.',
  'Documentos': 'Permiso de circulación, SOAP, revisión técnica y seguro. Circular con un documento vencido arriesga multas y deja al vehículo sin cobertura. Al renovar, actualice la fecha.',
  'Licencia de conducir': 'Un conductor con licencia vencida no debería manejar. Actualice la fecha cuando la renueve.',
  'Kilometraje': 'Sin lecturas recientes no se puede saber cuándo toca mantención ni cuánto cuesta cada km. Use la carga rápida de kilometraje una vez por semana.',
  'Consumo de combustible': 'El vehículo rinde al menos 20% menos km por litro de lo esperado. Puede ser una falla (neumáticos bajos, filtro sucio, inyectores) o uso indebido de la tarjeta de combustible.',
  'Gasto inusual': 'Este mes el vehículo gastó mucho más que su promedio. Revise si fue una reparación grande o un error de digitación.',
  'Incidente': 'Multas, choques o fallas registradas que siguen abiertas. Ciérrelas al resolverlas.',
  'Datos incompletos': 'Información básica que falta en la ficha. No es urgente, pero mientras más completa, mejores son los reportes.',
};
const af = { nivel: '', tipo: '', q: '' };
async function viewAlertas(params) {
  if (params && [...params.keys()].length) { Object.assign(af, { nivel: '', tipo: '', q: '' }); for (const [k, v] of params) af[k] = v; history.replaceState(null, '', '#/alertas'); }
  const all = await api('/alertas');
  const tipos = Object.keys(EXPLICA).filter((t) => all.some((a) => a.tipo === t));
  view.innerHTML = `
    ${pageHead('Alertas', 'Todo lo que requiere atención, de lo más urgente a lo menos. Abra la ficha vinculada a cada alerta para ver su contexto.')}
    <div class="chips mb">${[['', 'Todos los niveles', all.length], ...Object.keys(NIVELES).map((n) => [n, NIVELES[n][0], all.filter((a) => a.nivel === n).length])].map(([n, t, c]) => `<button type="button" class="chip ${af.nivel === n ? 'on' : ''}" aria-pressed="${af.nivel === n}" data-n="${n}">${n ? `<span class="lvl lvl-${n}"><i>${NIVELES[n][1]}</i></span>` : ''}${t} <span class="c">${c}</span></button>`).join('')}</div>
    <div class="chips mb">${[['', 'Todos los temas'], ...tipos.map((t) => [t, t])].map(([t, l]) => `<button type="button" class="chip ${af.tipo === t ? 'on' : ''}" aria-pressed="${af.tipo === t}" data-t="${esc(t)}">${esc(l)} <span class="c">${all.filter((a) => !t || a.tipo === t).filter((a) => !af.nivel || a.nivel === af.nivel).length}</span></button>`).join('')}</div>
    ${af.tipo && EXPLICA[af.tipo] ? `<div class="callout">${ico('info')}<div><b>${esc(af.tipo)}</b><p>${EXPLICA[af.tipo]}</p></div></div>` : ''}
    <div class="card">
      <div class="toolbar"><input type="search" id="aQ" aria-label="Buscar alerta" placeholder="Buscar patente, conductor o sede…" value="${esc(af.q)}"></div>
      <div class="table-wrap" id="aTabla"></div>
    </div>`;
  const draw = () => {
    const t = af.q.toLowerCase();
    const rows = all.filter((a) => (!af.nivel || a.nivel === af.nivel) && (!af.tipo || a.tipo === af.tipo) && (!t || [a.patente, a.sede, a.conductor].some((x) => x && x.toLowerCase().includes(t))));
    $('#aTabla').innerHTML = rows.length ? `<table><thead><tr><th>Nivel</th><th>Vehículo / conductor</th><th>Problema</th><th>Sede</th><th></th></tr></thead><tbody>
      ${rows.map((a, i) => `<tr class="${a.vehiculo_id ? 'clickable' : ''}" data-id="${a.vehiculo_id || ''}"><td>${nivelBadge(a.nivel)}</td>
        <td>${a.patente ? `${enlacePlaca(a.vehiculo_id, a.patente)}<span class="sub">${a.marca ? nombreVeh(a) : ''}</span>` : `<b>${esc(a.conductor || '')}</b><span class="sub">Conductor</span>`}</td>
        <td>${esc(a.mensaje)}<span class="sub">${esc(a.tipo)}</span></td><td>${esc(a.sede || '—')}</td><td class="num">${botonAccion(a, i)}</td></tr>`).join('')}
      </tbody></table><p class="muted small" style="margin:10px 0 0">${plural(rows.length, 'alerta')}</p>` : empty('Sin alertas con estos filtros');
    filasNavegables($('#aTabla'));
    enlazarAcciones($('#aTabla'), rows);
  };
  $$('[data-n]').forEach((b) => b.onclick = () => { af.nivel = b.dataset.n; viewAlertas(); });
  $$('[data-t]').forEach((b) => b.onclick = () => { af.tipo = b.dataset.t; viewAlertas(); });
  $('#aQ').oninput = debounce((e) => { af.q = e.target.value; draw(); }, 150);
  draw();
}

// =====================================================================
// IMPORTAR / EXPORTAR
// =====================================================================
// Excel en Windows guarda «CSV delimitado por comas» en Windows-1252: leerlo como UTF-8 rompe tildes y eñes.
async function leerPlanilla(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}
function viewDatos() {
  view.innerHTML = `
    ${pageHead(puede('editar') ? 'Importar y exportar' : 'Reportes', puede('editar') ? 'Cargue vehículos desde una planilla y descargue reportes.' : 'Descargue los registros de la flota en formato CSV.')}
    <div class="grid cols-2e">
      ${!puede('editar') ? '' : `<div class="card">
        <h2>Cargar vehículos desde Excel</h2>
        <ol class="steps mb">
          <li><div><b>Descargue la plantilla</b> y ábrala en Excel.<br><a class="btn btn-sm mt" href="/exportar/plantilla.csv">${ico('bajar')}Descargar plantilla</a></div></li>
          <li><div><b>Complete una fila por vehículo.</b> Solo la patente es obligatoria. Lo que no sepa, déjelo en blanco: el sistema lo marcará como “incompleto”.</div></li>
          <li><div><b>Guarde como CSV</b> (Archivo → Guardar como → “CSV delimitado por comas”).</div></li>
          <li><div><b>Arrástrelo aquí abajo.</b> Si una patente ya existe, se actualizan sus datos.</div></li>
        </ol>
        <div class="dropzone" id="drop"><p><b>Arrastre aquí su archivo .csv</b><br><span class="muted">o</span></p><button type="button" id="elegir">Elegir archivo</button><input type="file" id="file" accept=".csv,text/csv,.txt" hidden></div>
        <div id="impRes" class="mt"></div>
        <details class="faq mt"><summary class="small">Columnas que el sistema reconoce</summary><p class="small"><code>patente</code> (o placa / matrícula), <code>marca</code>, <code>modelo</code>, <code>anio</code>, <code>tipo</code>, <code>combustible</code>, <code>color</code>, <code>sede</code>, <code>area</code>, <code>conductor</code> (nombre; si no existe se crea), <code>estado</code>, <code>km_actual</code> (o kilometraje), <code>vin</code>, <code>num_motor</code>, <code>propiedad</code>, <code>fecha_compra</code>, <code>valor_compra</code>, <code>tarjeta_combustible</code>, <code>rendimiento_ref</code>, <code>intervalo_km</code>, <code>intervalo_meses</code>, <code>km_ult_servicio</code>, <code>fecha_ult_servicio</code>, <code>venc_permiso</code>, <code>venc_soap</code>, <code>venc_revision</code>, <code>venc_seguro</code>, <code>notas</code>. Fechas como 31/12/2026 o 2026-12-31.</p></details>
      </div>`}
      <div>
        <div class="card">
          <h2>Descargar reportes</h2>
          <p class="muted">Archivos que se abren directamente en Excel.</p>
          <div class="list">
            <a class="item" href="/exportar/vehiculos.csv"><span class="grow"><b>Flota completa</b><span class="sub">Ficha de cada vehículo + semáforo, gasto mensual, km/mes, costo por km y rendimiento</span></span>${ico('bajar')}</a>
            <a class="item" href="/exportar/gastos.csv"><span class="grow"><b>Todos los gastos</b><span class="sub">Fecha, vehículo, categoría, monto, litros, proveedor, boleta</span></span>${ico('bajar')}</a>
            <a class="item" href="/exportar/conductores.csv"><span class="grow"><b>Conductores</b><span class="sub">Licencias, vencimientos, vehículo asignado, incidentes</span></span>${ico('bajar')}</a>
            <a class="item" href="/exportar/incidentes.csv"><span class="grow"><b>Incidentes</b><span class="sub">Multas, choques, fallas y su estado</span></span>${ico('bajar')}</a>
          </div>
        </div>
      </div>
    </div>`;
  const enviar = async (file) => {
    if (!/\.(csv|txt)$/i.test(file.name)) { $('#impRes').innerHTML = '<div class="callout warn">' + ico('alerta') + '<div><b>Ese archivo no es CSV.</b><p>En Excel use Archivo → Guardar como → “CSV delimitado por comas” y vuelva a intentarlo.</p></div></div>'; return; }
    $('#impRes').innerHTML = '<div class="muted">Importando…</div>';
    try {
      const r = await api('/importar/vehiculos', { method: 'POST', body: await leerPlanilla(file), raw: true });
      $('#impRes').innerHTML = `<div class="callout ${r.errores.length ? 'warn' : 'bien'}">${ico(r.errores.length ? 'alerta' : 'ok')}<div><b>${plural(r.creados, 'vehículo nuevo', 'vehículos nuevos')} · ${plural(r.actualizados, 'actualizado')}</b>${r.errores.length ? `<p>${plural(r.errores.length, 'fila con error no se cargó', 'filas con error no se cargaron')}:</p><ul class="small">${r.errores.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p>Sin errores.</p>'}<p class="small">Columnas reconocidas: ${r.columnas.map((c) => `<code>${esc(c)}</code>`).join(' ')}</p></div></div>`;
      await refrescarDatos();
    } catch (e) { $('#impRes').innerHTML = `<div class="form-error" role="alert"><strong>No se pudo importar la planilla.</strong> ${esc(e.message)}</div>`; }
  };
  if (!puede('editar')) return;
  $('#elegir').onclick = () => $('#file').click();
  $('#file').onchange = (e) => e.target.files[0] && enviar(e.target.files[0]);
  const dz = $('#drop');
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); e.dataTransfer.files[0] && enviar(e.dataTransfer.files[0]); };

}

// =====================================================================
// USUARIOS (administrador)
// =====================================================================
async function viewUsuarios() {
  if (!puede('admin')) { view.innerHTML = empty('Solo el administrador puede gestionar usuarios.'); return; }
  const [usuarios, actividad] = await Promise.all([api('/usuarios'), api('/actividad?limit=100')]);
  const pendientes = usuarios.filter((u) => u.registro_pendiente && (u.email_verificado || (u.alta_manual && u.contrasena_definida)));
  const cuentas = usuarios.filter((u) => !pendientes.includes(u));
  const porCorreo = ME.correo_habilitado;
  const rolBadge = (r) => `<span class="rol-badge ${r === 'admin' ? 'rol-admin' : ''}">${ROL_NOMBRE[r]}</span>`;
  const fh = (s) => s ? `${fdate(s.slice(0, 10))} ${s.slice(11, 16)}` : '<span class="muted">Nunca</span>';
  view.innerHTML = `
    ${pageHead('Usuarios', 'Cree cuentas, apruebe solicitudes y revise quién hizo qué.', '<button class="btn-primary" id="bNuevoU">' + ico('mas') + (porCorreo ? 'Invitar usuario' : 'Enrolar usuario') + '</button>')}
    <div class="grid cols-3 mb">
      <div class="card"><h3>${rolBadge('admin')}</h3><p class="small" style="margin:0">Todo: registrar, editar y eliminar; gestionar usuarios; ver la actividad.</p></div>
      <div class="card"><h3>${rolBadge('editor')}</h3><p class="small" style="margin:0">Registra y edita vehículos, conductores, gastos, km e incidentes; importa planillas. <b>No puede eliminar.</b></p></div>
      <div class="card"><h3>${rolBadge('lector')}</h3><p class="small" style="margin:0">Solo mira y descarga reportes. Ideal para gerencia.</p></div>
    </div>
    ${pendientes.length ? `<section class="card mb">
      <div class="card-head"><h2>Solicitudes pendientes de aprobación</h2><span class="muted">${plural(pendientes.length, 'pendiente')}</span></div>
      <div class="list">${pendientes.map((u) => `<div class="item solicitud-acceso">
        <span class="grow"><b>${esc(u.nombre)}</b><span class="sub">${u.email_verificado ? esc(u.email) + ' · Correo verificado' : esc(u.usuario) + ' · Contraseña definida'}</span></span>
        <div class="actions"><button class="btn-sm btn-primary" data-aprobar="${u.id}">Revisar solicitud</button><button class="btn-sm" data-descartar="${u.id}">Descartar</button></div>
      </div>`).join('')}</div>
    </section>` : ''}
    <div class="card">
      <div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th></th></tr></thead><tbody>
      ${cuentas.map((u) => `<tr class="${u.activo ? '' : 'inactive-row'}"><td><b>${esc(u.usuario)}</b>${u.id === ME.id ? ' <span class="muted small">(usted)</span>' : ''}</td><td>${esc(u.nombre)}${u.email ? '<span class="sub">' + esc(u.email) + '</span>' : ''}</td><td>${rolBadge(u.rol)}</td>
        <td>${!u.activo ? '<span class="badge b-gris">Desactivado</span>' : u.email_verificado || (u.alta_manual && u.contrasena_definida) ? '<span class="badge b-verde">Acceso habilitado</span>' : '<span class="tag-warn">Pendiente de completar</span>'}</td>
        <td>${fh(u.ultimo_acceso)}</td>
        <td class="num">${!u.registro_pendiente ? `<button class="btn-sm" data-edit="${u.id}">Editar</button>` : ''}
          ${u.activo && u.rol !== 'admin' && (!porCorreo || u.alta_manual) && (!u.registro_pendiente || u.alta_manual) ? `<button class="btn-sm" data-enlace="${u.id}">${u.registro_pendiente ? 'Generar otro enlace' : 'Enlace de recuperación'}</button>` : ''}
          ${porCorreo && u.activo && u.rol !== 'admin' && u.email && !u.email_verificado && !u.alta_manual ? `<button class="btn-sm" data-invitar="${u.id}">Reenviar</button>` : ''}
          ${u.id !== ME.id ? `<button class="btn-sm btn-danger" data-delu="${u.id}">Eliminar</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
    </div>
    <div class="card mt">
      <div class="card-head"><h2>Actividad reciente ${help('Registro de quién hizo qué y cuándo. No se puede editar.')}</h2><span class="muted small">últimos ${actividad.length} movimientos</span></div>
      <div class="table-wrap scroll-actividad"><table><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>
      ${actividad.map((a) => `<tr><td class="small nowrap">${fh(a.fecha)}</td><td>${esc(a.usuario || '—')}</td><td>${a.accion.includes('fallido') ? `<span style="color:var(--bad)">${esc(a.accion)}</span>` : esc(a.accion)}</td><td class="muted">${esc(a.detalle || '')}</td></tr>`).join('') || '<tr><td colspan="4">' + empty('Sin actividad todavía') + '</td></tr>'}
      </tbody></table></div>
    </div>`;
  $$('[data-aprobar]').forEach((button) => button.onclick = () => {
    aprobarRegistroForm(pendientes.find((u) => u.id === Number(button.dataset.aprobar)), viewUsuarios);
  });
  $$('[data-descartar]').forEach((button) => button.onclick = async () => {
    const u = pendientes.find((item) => item.id === Number(button.dataset.descartar));
    if (!(await confirmDialog('Descartar solicitud', `Se eliminará la solicitud de <b>${esc(u.nombre)}</b>.`, 'Descartar'))) return;
    try { await api('/usuarios/' + u.id, { method: 'DELETE' }); toast('Solicitud descartada'); viewUsuarios(); }
    catch (error) { toastError(error, 'No se pudo descartar la solicitud'); }
  });
  $('#bNuevoU').onclick = () => usuarioForm(null, viewUsuarios);
  $$('[data-edit]').forEach((b) => b.onclick = () => usuarioForm(usuarios.find((u) => u.id === Number(b.dataset.edit)), viewUsuarios));
  $$('[data-enlace]').forEach((button) => button.onclick = async () => {
    const u = usuarios.find((item) => item.id === Number(button.dataset.enlace));
    button.disabled = true;
    try {
      const respuesta = await api('/usuarios/' + u.id + '/enlace', { method: 'POST' });
      mostrarEnlaceUsuario(respuesta.enlace, u.usuario);
    } catch (error) { toastError(error, 'No se pudo generar el enlace'); }
    finally { button.disabled = false; }
  });
  $$('[data-invitar]').forEach((button) => button.onclick = async () => {
    button.disabled = true;
    try { await api('/usuarios/' + button.dataset.invitar + '/invitacion', { method: 'POST' }); toast('Invitación reenviada'); }
    catch (error) { toastError(error, 'No se pudo reenviar la invitación'); }
    finally { button.disabled = false; }
  });
  $$('[data-delu]').forEach((b) => b.onclick = async () => {
    const u = usuarios.find((x) => x.id === Number(b.dataset.delu));
    if (!(await confirmDialog('Eliminar usuario', `Se eliminará el usuario <b>${esc(u.usuario)}</b>. Su actividad pasada se conserva. Para quitarle el acceso solo por un tiempo, use <i>Editar → Desactivado</i>.`))) return;
    try { await api('/usuarios/' + u.id, { method: 'DELETE' }); toast('Usuario eliminado'); viewUsuarios(); } catch (e) { toastError(e, 'No se pudo eliminar el usuario'); }
  });
}

// =====================================================================
// AYUDA
// =====================================================================
function viewAyuda() {
  view.innerHTML = `
    ${pageHead('Ayuda y guía de uso', 'Todo lo que necesita saber para llevar el control de la flota, explicado paso a paso.')}
    ${puede('editar') ? '' : `<div class="callout">${ico('info')}<div><b>Su perfil es de consulta</b><p>Puede revisar todo y descargar reportes. Los pasos para registrar datos los hace una persona con perfil Operador o Administrador.</p></div></div>`}
    <div class="grid cols-2e">
      <div class="card">
        <h2>Cómo empezar</h2>
        <ol class="steps">
          <li><div><b>Cargue sus vehículos.</b> Desde <a href="#/datos">Importar / Exportar</a> con una planilla, o uno por uno con <i>Registrar → Vehículo nuevo</i>. Basta con la patente.</div></li>
          <li><div><b>Agregue los conductores</b> en <a href="#/conductores">Conductores</a> y asígnelos a cada vehículo.</div></li>
          <li><div><b>Registre el kilometraje actual</b> de todos en <a href="#/kilometraje">Carga rápida de km</a>.</div></li>
          <li><div><b>Ingrese las fechas de documentos</b> (permiso, SOAP, revisión técnica, seguro) y la última mantención en la ficha de cada vehículo.</div></li>
          <li><div><b>Desde ahí, registre cada gasto</b> a medida que lleguen las boletas.</div></li>
        </ol>
      </div>
      <div class="card">
        <h2>Rutina recomendada</h2>
        <div class="list">
          <div class="item"><span class="grow"><b>Todos los días</b><span class="sub">Registrar gastos (boletas de combustible, talleres). Revisar el Panel → “¿Qué hago hoy?”.</span></span></div>
          <div class="item"><span class="grow"><b>Una vez por semana</b><span class="sub">Cargar el kilometraje de todos los vehículos (carga rápida). Revisar alertas amarillas.</span></span></div>
          <div class="item"><span class="grow"><b>Una vez al mes</b><span class="sub">Revisar “Los que más gastaron”, consumo de combustible y exportar el reporte de gastos para contabilidad.</span></span></div>
        </div>
      </div>
    </div>
    <div class="card mt">
      <h2>El semáforo</h2>
      <div class="grid cols-2e">${['rojo', 'amarillo', 'verde', 'gris'].map((s) => `<div class="item"><span class="grow">${semBadge(s)}<span class="sub">${SEM[s][1]}</span></span></div>`).join('')}</div>
    </div>
    <div class="card mt">
      <h2>Qué significa cada alerta y cómo resolverla</h2>
      <div class="table-wrap"><table><thead><tr><th>Alerta</th><th>Qué significa</th></tr></thead><tbody>
        ${Object.entries(EXPLICA).map(([t, e]) => `<tr><td class="nowrap"><b>${esc(t)}</b></td><td class="small">${e}</td></tr>`).join('')}
      </tbody></table></div>
    </div>
    <div class="card mt faq">
      <h2>Preguntas frecuentes</h2>
      <details><summary>¿Cómo registro una mantención?</summary><p>Registre un gasto con categoría <b>Mantenimiento</b> y marque la casilla “Es la mantención programada”. El sistema reinicia el contador y calcula la próxima automáticamente.</p></details>
      <details><summary>Me equivoqué en un kilometraje, ¿cómo lo corrijo?</summary><p>Abra el vehículo → pestaña <b>Kilometraje</b> → elimine la lectura incorrecta y registre la correcta. Solo el administrador puede eliminar.</p></details>
      <details><summary>No sé la marca o el kilometraje de algunos vehículos</summary><p>No hay problema. Regístrelos solo con la patente; aparecerán como <span class="tag-warn">incompleto</span>. En <a href="#/vehiculos?incompletos=1">Vehículos → Fichas incompletas</a> puede ir completándolos.</p></details>
      <details><summary>¿Qué es el costo por km?</summary><p>Todo lo gastado en un vehículo en 12 meses dividido por los km que recorrió. Permite comparar vehículos distintos: si uno cuesta mucho más por km que otros del mismo tipo, conviene revisarlo o reemplazarlo.</p></details>
      <details><summary>¿Cómo se calcula el rendimiento (km/l)?</summary><p>Con el método “tanque a tanque”: km recorridos entre la primera y la última carga de los últimos 90 días dividido por los litros cargados después de la primera. Para que funcione, al registrar combustible anote los <b>litros</b> y el <b>km del odómetro</b>.</p></details>
      <details><summary>Un vehículo se vendió, ¿lo elimino?</summary><p>Mejor cambie su estado a <b>Inactivo</b>: deja de generar alertas y conserva su historial de gastos para los reportes.</p></details>
      <details><summary>¿Qué puede hacer cada tipo de usuario?</summary><ul><li><b>Administrador:</b> todo, incluido eliminar y gestionar usuarios.</li><li><b>Operador:</b> registra y edita, pero no elimina.</li><li><b>Consulta:</b> solo mira y descarga reportes.</li></ul></details>
      <details><summary>Atajos de teclado</summary><p>Presione <span class="kbd">/</span> para buscar una patente desde cualquier pantalla. En la carga rápida de km, <span class="kbd">Enter</span> pasa al siguiente vehículo.</p></details>
    </div>
    <p class="muted small mt">¿Ocultó alguna ayuda y quiere volver a verla? <a href="#" id="bReayuda">Mostrar todas las ayudas de nuevo</a></p>`;
  $('#bReayuda').onclick = (e) => { e.preventDefault(); try { Object.keys(localStorage).filter((k) => k.startsWith('oculto:')).forEach((k) => localStorage.removeItem(k)); } catch { } toast('Las ayudas volverán a mostrarse'); };
}
