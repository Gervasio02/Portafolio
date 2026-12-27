/* El estado del mes y sus cuentas, sin nada de pantalla. Cada decisión devuelve un estado nuevo: así se puede deshacer. */
(function (raiz) {
  'use strict';
  const D = typeof module === 'object' ? require('./datos.js') : raiz.CuadraDatos;

  const porId = new Map([...D.banco, ...D.papeles].map((l) => [l.id, l]));
  const suma = (lineas) => lineas.reduce((t, l) => t + l.monto, 0);
  const pesos = (n) => `${n < 0 ? '-' : ''}$${String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, '.')}`;
  const fecha = (l) => `${String(l.dia).padStart(2, '0')}-11`;

  const inicial = () => ({ uniones: {}, descartadas: {}, explicadas: {}, cerrado: null });

  /** Con qué documentos está unida cada línea del banco: lo que vino hecho y lo que decidió la persona. */
  const uniones = (e) => ({ ...Object.fromEntries(Object.entries(D.automaticas).map(([b, [docs]]) => [b, docs])), ...e.uniones });

  /** De un documento a su línea del banco. */
  function pareja(e, id) {
    const u = uniones(e);
    return u[id] ? { banco: id, docs: u[id] } : (([b, docs] = []) => (b ? { banco: b, docs } : null))(Object.entries(u).find(([, docs]) => docs.includes(id)));
  }

  /** Las opciones que siguen en pie: sin las descartadas ni las que usan un documento que ya se ocupó o se explicó. */
  function opciones(e, b) {
    if (!D.dudas[b]) return [];
    const usados = new Set(Object.values(uniones(e)).flat());
    return D.dudas[b].opciones
      .map((o, i) => ({ ...o, i }))
      .filter((o) => !(e.descartadas[b] || []).includes(o.i) && !o.docs.some((d) => usados.has(d) || e.explicadas[d]));
  }

  function estado(e, id) {
    if (e.explicadas[id]) return 'explicada';
    if (pareja(e, id)) return 'unida';
    if (opciones(e, id).length) return 'por-decidir';
    return porId.get(id).detalle === 'Efectivo' ? 'efectivo' : 'suelta';
  }

  const pendiente = (e) => (l) => ['suelta', 'por-decidir'].includes(estado(e, l.id));

  function cuentas(e) {
    const u = uniones(e);
    const entra = D.banco.filter((l) => l.monto > 0);
    const unido = entra.filter((l) => u[l.id]);
    const ventas = D.papeles.filter((l) => !/^f(?!1020)/.test(l.id));
    const sueltas = pendiente(e);
    return {
      entro: suma(entra),
      unido: suma(unido),
      explicado: suma(entra.filter((l) => e.explicadas[l.id])),
      falta: suma(entra.filter(sueltas)),
      comisiones: unido.reduce((t, l) => t + suma(u[l.id].map((d) => porId.get(d))) - l.monto, 0),
      sinLlegar: suma(ventas.filter(sueltas)),
      efectivo: suma(ventas.filter((l) => l.detalle === 'Efectivo' && !e.explicadas[l.id])),
      uniones: Object.keys(u).length,
      explicadas: Object.keys(e.explicadas).length,
      sinPareja: D.banco.filter(sueltas).length + D.papeles.filter(sueltas).length,
      porDecidir: Object.keys(D.dudas).filter((b) => estado(e, b) === 'por-decidir').length,
    };
  }

  // ---------- Decisiones ----------

  const abierto = (e) => { if (e.cerrado) throw new Error('El mes está cerrado.'); };
  const sin = (o, clave) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== clave));

  function unir(e, b, i) {
    abierto(e);
    const o = opciones(e, b).find((x) => x.i === i);
    if (!o || e.explicadas[b] || pareja(e, b)) throw new Error('Esa opción ya no está.');
    return { ...e, uniones: { ...e.uniones, [b]: o.docs } };
  }
  function separar(e, b) { abierto(e); return { ...e, uniones: sin(e.uniones, b) }; }
  function descartar(e, b, i) { abierto(e); return { ...e, descartadas: { ...e.descartadas, [b]: [...(e.descartadas[b] || []), i] } }; }
  function recuperar(e, b) { abierto(e); return { ...e, descartadas: sin(e.descartadas, b) }; }

  const motivosDe = (id) => { const l = porId.get(id); return D.motivos[l.lado === 'papeles' ? 'papel' : l.monto > 0 ? 'entra' : 'sale']; };
  function explicar(e, id, motivo, nota = '') {
    abierto(e);
    if (!motivosDe(id).includes(motivo)) throw new Error('Elige un motivo.');
    if (!['suelta', 'por-decidir'].includes(estado(e, id))) throw new Error('Esa línea ya está resuelta.');
    nota = nota.trim().slice(0, 140);
    if (motivo === 'Otro motivo' && !nota) throw new Error('Escribe cuál es el otro motivo.');
    return { ...e, explicadas: { ...e.explicadas, [id]: { motivo, nota } } };
  }
  function quitar(e, id) { abierto(e); return { ...e, explicadas: sin(e.explicadas, id) }; }
  const cerrar = (e, cuando) => { abierto(e); return { ...e, cerrado: cuando }; };
  const reabrir = (e) => ({ ...e, cerrado: null });

  /** Lo guardado en el navegador puede venir de otra versión o estar dañado: se vuelve a hacer decisión por decisión. */
  function leer(texto) {
    try {
      const g = JSON.parse(texto);
      let e = inicial();
      for (const [b, docs] of Object.entries(g.uniones)) e = unir(e, b, D.dudas[b].opciones.findIndex((o) => o.docs.join() === docs.join()));
      for (const [b, lista] of Object.entries(g.descartadas)) for (const i of lista) if (D.dudas[b].opciones[i]) e = descartar(e, b, i);
      for (const [id, x] of Object.entries(g.explicadas)) e = explicar(e, id, x.motivo, x.nota);
      return /^\d\d-\d\d-\d{4}$/.test(g.cerrado) ? cerrar(e, g.cerrado) : e;
    } catch { return null; }
  }

  const libro = { D, porId, pesos, fecha, inicial, pareja, opciones, estado, pendiente, cuentas, unir, separar, descartar, recuperar, motivosDe, explicar, quitar, cerrar, reabrir, leer };
  if (typeof module === 'object') module.exports = libro;
  else raiz.CuadraLibro = libro;
})(this);
