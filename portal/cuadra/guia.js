/* La guía: qué hacer, por qué importa y qué control tocar. Un paso está hecho cuando el libro lo dice, no al presionar «siguiente». */
(function (raiz) {
  'use strict';
  const L = typeof module === 'object' ? require('./libro.js') : raiz.CuadraLibro;

  const enDuda = (b) => (e, ui) => {
    if (ui.hoja !== 'calzar') return 'hoja-calzar';
    if (ui.vista !== 'decidir') return 'vista-decidir';
    return ui.duda === b ? 'opcion' : `linea-${b}`;
  };
  const decidir = (b, titulo, hacer, porque) => ({
    titulo, hacer, porque,
    hecho: (e) => L.estado(e, b) !== 'por-decidir',
    ancla: enDuda(b),
    ir: (ui) => ({ ...ui, hoja: 'calzar', vista: 'decidir', duda: b }),
  });

  const pasos = [
    {
      titulo: 'Mira lo que se unió solo',
      hacer: 'En la página del banco, elige una línea tachada. Se marca su pareja y dice por qué calzó.',
      porque: 'Lo que tiene una sola explicación no hay que revisarlo a mano.',
      hecho: (e, g) => g.miro,
      ancla: (e, ui) => (ui.hoja !== 'calzar' ? 'hoja-calzar' : ui.vista !== 'lineas' ? 'vista-lineas' : ui.pagina !== 'banco' ? 'pagina-banco' : 'linea-b1'),
      ir: (ui) => ({ ...ui, hoja: 'calzar', vista: 'lineas', pagina: 'banco', soloFalta: false }),
    },
    decidir('b8', 'Elige entre dos ventas', 'Llegaron $25.000 y ese día hubo dos ventas por ese monto. Compáralas y presiona «Es esta» en una.', 'La cartola no dice de quién es. Lo sabe quien conoce a los clientes.'),
    decidir('b13', 'Revisa un descuento', 'De una venta con tarjeta de $40.000 llegaron $38.400. Decide si es esa.', 'Descontaron 4 % y lo habitual es 2,5 %: conviene verlo antes de darlo por bueno.'),
    decidir('b15', 'Un abono por tres ventas', 'Los $71.300 del 23‑11 suman justo tres ventas. Decide si corresponden.', 'Son tres clientes distintos. Que la suma dé no basta para unirlas sin preguntar.'),
    {
      titulo: 'Explica $150.000',
      hacer: 'Elige el depósito en efectivo del 25‑11, marca el motivo y guárdalo.',
      porque: 'No viene de una venta. Mientras nadie diga qué es, sigue faltando.',
      hecho: (e) => Boolean(e.explicadas.b18),
      ancla: (e, ui) => (ui.hoja !== 'explicar' ? 'hoja-explicar' : ui.suelta === 'b18' ? 'motivos' : 'linea-b18'),
      ir: (ui) => ({ ...ui, hoja: 'explicar', suelta: 'b18' }),
    },
    {
      titulo: 'Timbra noviembre',
      hacer: 'Lee la suma y presiona «Cerrar y timbrar».',
      porque: 'Desde ahí las cifras quedan fijas. Lo pendiente pasa a diciembre.',
      hecho: (e) => Boolean(e.cerrado),
      ancla: (e, ui) => (ui.hoja !== 'cerrar' ? 'hoja-cerrar' : 'timbrar'),
      ir: (ui) => ({ ...ui, hoja: 'cerrar' }),
    },
  ];

  const inicial = () => ({ estado: 'ofrecida', miro: false, saltados: [], montos: {} });
  const listo = (g, e, i) => g.saltados.includes(i) || pasos[i].hecho(e, g);

  /** Anota en la huincha cuánto faltaba al terminar cada paso, y olvida los que se deshicieron. */
  function anotar(g, e) {
    const montos = {};
    pasos.forEach((p, i) => { if (p.hecho(e, g)) montos[i] = g.montos[i] ?? L.cuentas(e).falta; });
    return { ...g, montos };
  }
  const actual = (g, e) => pasos.findIndex((_, i) => !listo(g, e, i));

  function leer(x) {
    if (!x || !['ofrecida', 'abierta', 'cerrada'].includes(x.estado)) return inicial();
    const montos = Object.fromEntries(Object.entries(x.montos || {}).filter(([i, m]) => pasos[i] && Number.isInteger(m)));
    return { estado: x.estado, miro: x.miro === true, saltados: (Array.isArray(x.saltados) ? x.saltados : []).filter((i) => pasos[i]), montos };
  }

  const guia = { pasos, inicial, listo, anotar, actual, leer };
  if (typeof module === 'object') module.exports = guia;
  else raiz.CuadraGuia = guia;
})(this);
