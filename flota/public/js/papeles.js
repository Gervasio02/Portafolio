// Los papeles de un arriendo: cotización, comprobante, acta de entrega y acta de devolución.
// Lo usan la cuenta del cliente y el panel. No decide nada: solo lee el estado que entrega el servidor.
'use strict';
(() => {
  const corta = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const larga = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const chile = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' });
  const texto = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const mediodia = (iso) => new Date(iso + 'T12:00:00Z');
  const esDia = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const dia = (v) => esDia(v) ? corta.format(mediodia(v)) : '';
  const diaLargo = (v) => esDia(v) ? larga.format(mediodia(v)).replace(',', '') : '';
  const deMs = (ms) => Number(ms) ? dia(chile.format(new Date(Number(ms)))) : '';
  const hoy = () => chile.format(new Date());

  // estado: listo, ahora, falta o corte (el pedido no siguió).
  function etapas(o) {
    const pagada = o.estado === 'pagada', cerrada = ['vencida', 'cancelada', 'reembolsada'].includes(o.estado);
    const arriendo = o.tipo === 'arriendo';
    const lista = [
      { papel: 'Cotización', estado: 'listo', fecha: deMs(o.creado) },
      { papel: 'Comprobante', estado: pagada ? 'listo' : cerrada ? 'corte' : 'ahora', fecha: pagada ? deMs(o.pagado) : '' },
      { papel: arriendo ? 'Acta de entrega' : 'Entrega', estado: !pagada ? 'falta' : o.entrega === 'pendiente' ? 'ahora' : 'listo', fecha: arriendo ? dia(o.desde) : '' },
    ];
    if (arriendo) lista.push({ papel: 'Acta de devolución', estado: pagada && o.entrega === 'devuelto' ? 'listo' : pagada && o.entrega === 'entregado' ? 'ahora' : 'falta', fecha: dia(o.hasta) });
    return lista;
  }
  const dicho = { listo: 'listo', ahora: 'es lo que sigue', falta: 'aún no', corte: 'no se completó' };
  const tira = (o) => `<ol class="tira" data-entrega="${texto(o.estado === 'pagada' ? o.entrega : '')}" data-estado="${texto(o.estado)}" aria-label="Papeles de esta operación">${etapas(o).map((e) =>
    `<li data-paso="${e.estado}"><b>${e.papel}</b><span>${texto(e.fecha)}</span><span class="solo-lector">, ${dicho[e.estado]}</span></li>`).join('')}</ol>`;

  // Una frase con lo que toca, dicha para quien mira.
  function sigue(o, cliente = true) {
    const lugar = o.tipo_entrega === 'entrega_domicilio' ? 'en ' + o.comuna : 'en la sucursal de ' + o.comuna;
    if (o.estado === 'pagada') {
      if (o.entrega === 'pendiente') return (cliente ? 'Recibes el auto' : 'Se entrega') + (esDia(o.desde) ? ' el ' + diaLargo(o.desde) : '') + ' ' + lugar;
      if (o.entrega === 'entregado' && o.tipo === 'arriendo') return (cliente ? 'Lo devuelves' : 'Se recibe') + ' el ' + diaLargo(o.hasta);
      return o.tipo === 'arriendo' ? 'Arriendo terminado' : 'Compra entregada';
    }
    return { reservada: 'Falta el pago para reservar el auto', pago_pendiente: 'Falta confirmar el pago', revision: 'Estamos revisando el pago', rechazada: 'El pago fue rechazado',
      vencida: 'La reserva venció sin pago', cancelada: 'El pedido se canceló', reembolsada: 'El pago se reembolsó' }[o.estado] || '';
  }

  // Datos para elegir que no están en la publicación: dependen del tipo de vehículo y son referenciales.
  const usos = [
    { id: 'ciudad', titulo: 'Para moverse por la ciudad', detalle: 'Compactos y sedanes: fáciles de estacionar y con menor consumo.', tipos: ['Citycar', 'Hatchback', 'Sedán', 'Moto', 'Scooter', 'Bicicleta', 'Bicicleta eléctrica'] },
    { id: 'viaje', titulo: 'Para viajar con gente y maletas', detalle: 'Más altos, con maletero amplio y espacio atrás.', tipos: ['SUV', 'Crossover', 'Station wagon', 'Van de pasajeros', 'Minibús', 'Bus', 'Motorhome', 'Vehículo accesible'] },
    { id: 'carga', titulo: 'Para cargar o salir del pavimento', detalle: 'Camionetas con pickup y furgones cerrados.', tipos: ['Camioneta', 'Todoterreno 4x4', 'Furgón de carga', 'Camión ligero', 'Camión pesado'] },
    { id: 'ocasion', titulo: 'Para una ocasión especial', detalle: 'Autos de lujo y deportivos.', tipos: ['Coupé', 'Convertible', 'Deportivo', 'Lujo'] },
  ];
  const uso = (categoria) => usos.find((u) => u.tipos.includes(categoria))?.id || 'otro';
  const maletas = { Citycar: '1 mediana', Hatchback: '2 medianas', 'Sedán': '2 grandes', SUV: '3 grandes', Crossover: '2 grandes', 'Station wagon': '3 grandes', 'Coupé': '1 mediana', Convertible: '1 mediana',
    Deportivo: '1 mediana', Lujo: '2 grandes', 'Van de pasajeros': '4 grandes', Camioneta: 'Van en el pickup', 'Todoterreno 4x4': '3 grandes', 'Furgón de carga': 'Zona de carga cerrada' };
  const licencias = { Moto: 'Clase C', Scooter: 'Clase C', Bicicleta: 'No necesita', 'Bicicleta eléctrica': 'No necesita', 'Minibús': 'Profesional', Bus: 'Profesional', 'Camión ligero': 'Profesional', 'Camión pesado': 'Profesional' };
  const equipaje = (categoria) => maletas[categoria] || '';
  const licencia = (categoria) => licencias[categoria] || 'Clase B';

  const api = { etapas, tira, sigue, dia, diaLargo, hoy, usos, uso, equipaje, licencia };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.Papeles = api;
})();
