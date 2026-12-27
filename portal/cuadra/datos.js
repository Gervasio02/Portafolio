/* Noviembre de 2026 en la Cafetería El Boldo. El negocio, las personas, el banco y los montos son inventados. */
(function (raiz) {
  'use strict';

  // [id, día, glosa, operación, monto]
  const banco = [
    ['b1', 2, 'TRANSFERENCIA DE CAMILA ROJAS', '550014', 18500],
    ['b2', 3, 'ABONO VENTAS TARJETA', '880301', 60938],
    ['b3', 4, 'PAGO PROVEEDOR MOLINO LOS ALERCES', '700210', -214200],
    ['b4', 5, 'COMISION MANTENCION CUENTA', null, -4990],
    ['b5', 9, 'TRANSFERENCIA DE JOSE NUNEZ', '550087', 27900],
    ['b6', 10, 'ABONO VENTAS TARJETA', '880302', 44850],
    ['b7', 12, 'TRANSFERENCIA DE IGNACIO VERA', '550121', 32000],
    ['b8', 12, 'TRANSFERENCIA ELECTRONICA', '550122', 25000],
    ['b9', 13, 'TRANSFERENCIA DE OFICINAS PENALOLEN SPA', '550130', 357000],
    ['b10', 16, 'TRANSFERENCIA ELECTRONICA', '550144', 80000],
    ['b11', 17, 'TRANSFERENCIA DE BEATRIZ LAGOS', '550151', 63700],
    ['b12', 18, 'DEVOLUCION TRANSFERENCIA A CAMILA ROJAS', '700233', -9500],
    ['b13', 19, 'ABONO VENTAS TARJETA', '880303', 38400],
    ['b14', 20, 'TRANSFERENCIA DE COLEGIO RIO CLARO', '550168', 190400],
    ['b15', 23, 'TRANSFERENCIA ELECTRONICA', '550175', 71300],
    ['b16', 24, 'TRANSFERENCIA DE DANIEL PINO', '550180', 22400],
    ['b17', 24, 'TRANSFERENCIA DE DANIEL PINO', '550180', 22400],
    ['b18', 25, 'DEPOSITO EN EFECTIVO', null, 150000],
    ['b19', 26, 'TRANSFERENCIA DE SOFIA CARDENAS', '550192', 46000],
    ['b20', 27, 'PAGO DE SUELDOS', '700260', -540000],
    ['b21', 30, 'ABONO VENTAS TARJETA', '880304', 29250],
  ];

  // [id, día, documento, cliente, medio, monto]
  const papeles = [
    ['v1001', 2, 'Venta V-1001', 'Camila Rojas', 'Transferencia', 18500],
    ['v1002', 2, 'Venta V-1002', null, 'Tarjeta de débito', 12800],
    ['v1003', 2, 'Venta V-1003', null, 'Tarjeta de débito', 21700],
    ['v1004', 2, 'Venta V-1004', null, 'Tarjeta de crédito', 28000],
    ['v1005', 3, 'Venta V-1005', null, 'Efectivo', 36400],
    ['f881', 3, 'Factura 881', 'Molino Los Alerces S.A.', 'Por pagar', -214200],
    ['v1006', 6, 'Venta V-1006', 'José Núñez', 'Transferencia', 27900],
    ['v1007', 9, 'Venta V-1007', null, 'Tarjeta de débito', 16000],
    ['v1008', 9, 'Venta V-1008', null, 'Tarjeta de crédito', 30000],
    ['f1021', 10, 'Factura 1021', 'Hostal Los Cipreses Ltda.', 'Por cobrar', 119000],
    ['f1022', 11, 'Factura 1022', 'Colegio Río Claro', 'Por cobrar', 190400],
    ['v1009', 12, 'Venta V-1009', 'Ignacio Vera', 'Transferencia', 32000],
    ['v1010', 12, 'Venta V-1010', 'Andrea Muñoz', 'Transferencia', 25000],
    ['v1011', 12, 'Venta V-1011', 'Luis Cárcamo', 'Transferencia', 25000],
    ['f1020', 13, 'Factura 1020', 'Oficinas Peñalolén SpA', 'Transferencia', 357000],
    ['v1012', 14, 'Venta V-1012', 'Beatriz Lagos', 'Transferencia', 19900],
    ['v1013', 15, 'Venta V-1013', 'Beatriz Lagos', 'Transferencia', 24300],
    ['v1014', 17, 'Venta V-1014', 'Beatriz Lagos', 'Transferencia', 19500],
    ['v1015', 18, 'Devolución V-1015', 'Camila Rojas', 'Transferencia', -9500],
    ['v1016', 18, 'Venta V-1016', null, 'Tarjeta de crédito', 40000],
    ['v1023', 18, 'Venta V-1023', 'Marcela Fuentes', 'Transferencia', 38500],
    ['f4470', 19, 'Factura 4470', 'Lácteos Quebrada Honda', 'Por pagar', -96390],
    ['v1017', 20, 'Venta V-1017', 'Rosa Vidal', 'Transferencia', 15600],
    ['v1018', 21, 'Venta V-1018', 'Mario Tapia', 'Transferencia', 26800],
    ['v1020', 22, 'Venta V-1020', 'Elisa Bravo', 'Transferencia', 28900],
    ['v1021', 24, 'Venta V-1021', 'Daniel Pino', 'Transferencia', 22400],
    ['f1023', 24, 'Factura 1023', 'Productora Viento Sur EIRL', 'Por cobrar', 83300],
    ['v1025', 25, 'Venta V-1025', null, 'Efectivo', 58300],
    ['v1019a', 26, 'Venta V-1019', 'Sofía Cárdenas', 'Transferencia', 46000],
    ['v1019b', 26, 'Venta V-1019', 'Sofía Cárdenas', 'Transferencia', 46000],
    ['v1022', 27, 'Venta V-1022', null, 'Tarjeta de débito', 30000],
    ['v1024', 30, 'Venta V-1024', 'Paula Soto', 'Transferencia', 41500],
  ];

  // Lo que la app une sola con estos archivos. Aquí viene hecho: la muestra no trae el motor.
  const automaticas = {
    b1: [['v1001'], 'Mismo monto y mismo día. La glosa nombra a Camila Rojas.'],
    b2: [['v1002', 'v1003', 'v1004'], 'Son las 3 ventas con tarjeta del 02-11 ($62.500), menos una comisión de $1.562.'],
    b3: [['f881'], 'Mismo monto; se pagó 1 día después. La glosa nombra a Molino Los Alerces.'],
    b5: [['v1006'], 'Mismo monto; llegó 3 días después. La glosa nombra a José Núñez.'],
    b6: [['v1007', 'v1008'], 'Son las 2 ventas con tarjeta del 09-11 ($46.000), menos una comisión de $1.150.'],
    b7: [['v1009'], 'Mismo monto y mismo día. La glosa nombra a Ignacio Vera.'],
    b9: [['f1020'], 'Mismo monto y mismo día. La glosa nombra a Oficinas Peñalolén SpA.'],
    b11: [['v1012', 'v1013', 'v1014'], 'Es la suma de las 3 ventas pendientes de Beatriz Lagos, a quien nombra la glosa.'],
    b12: [['v1015'], 'Mismo monto y mismo día. La glosa nombra a Camila Rojas.'],
    b14: [['f1022'], 'Mismo monto, ya rebajada una nota de crédito de $47.600; llegó 9 días después. La glosa nombra a Colegio Río Claro.'],
    b21: [['v1022'], 'Llegó 3 días después con $750 menos (2,50 %), la comisión habitual.'],
  };

  // Los abonos con más de una explicación posible, y cada opción comparada con la línea del banco.
  const dudas = {
    b8: {
      motivo: 'Dos ventas del mismo monto el mismo día',
      opciones: [
        { docs: ['v1010'], dia: 'El mismo día', monto: 'Igual', glosa: 'No lo nombra', igual: true },
        { docs: ['v1011'], dia: 'El mismo día', monto: 'Igual', glosa: 'No lo nombra', igual: true },
      ],
    },
    b13: {
      motivo: 'El descuento no es el de siempre',
      opciones: [
        { docs: ['v1016'], dia: '1 día antes', monto: 'Llegaron $1.600 menos', glosa: 'No la nombra', igual: false, nota: 'Le descontaron 4 %. A las otras ventas con tarjeta, 2,5 %.' },
      ],
    },
    b15: {
      motivo: 'La suma coincide, pero nada más las relaciona',
      opciones: [
        { docs: ['v1017', 'v1018', 'v1020'], dia: 'Del 20 al 22-11', monto: 'Suman lo mismo', glosa: 'No los nombra', igual: true, nota: 'Son tres clientes distintos y un solo abono.' },
      ],
    },
    b16: {
      motivo: 'El banco muestra dos abonos iguales para una sola venta',
      opciones: [{ docs: ['v1021'], dia: 'El mismo día', monto: 'Igual', glosa: 'Lo nombra', igual: true }],
    },
    b17: {
      motivo: 'El banco muestra dos abonos iguales para una sola venta',
      opciones: [{ docs: ['v1021'], dia: 'El mismo día', monto: 'Igual', glosa: 'Lo nombra', igual: true }],
    },
    b19: {
      motivo: 'La misma venta está anotada dos veces',
      opciones: [
        { docs: ['v1019a'], dia: 'El mismo día', monto: 'Igual', glosa: 'La nombra', igual: true },
        { docs: ['v1019b'], dia: 'El mismo día', monto: 'Igual', glosa: 'La nombra', igual: true },
      ],
    },
  };

  const motivos = {
    entra: ['Depósito de efectivo', 'Traspaso propio', 'Préstamo', 'Reverso del banco', 'Está duplicado', 'Otro motivo'],
    sale: ['Gasto bancario', 'Sueldo o impuesto', 'Traspaso propio', 'Préstamo', 'Reverso del banco', 'Otro motivo'],
    papel: ['Se pagó en efectivo', 'Está duplicado', 'No se va a cobrar', 'Otro motivo'],
  };

  const linea = ([id, dia, titulo, operacion, monto]) => ({ id, dia, titulo, detalle: operacion ? `Operación ${operacion}` : '', monto, lado: 'banco' });
  const papel = ([id, dia, documento, cliente, medio, monto]) => ({ id, dia, documento, titulo: cliente ? `${documento}, ${cliente}` : documento, detalle: medio, monto, lado: 'papeles' });

  const datos = { negocio: 'Cafetería El Boldo', mes: 'noviembre de 2026', banco: banco.map(linea), papeles: papeles.map(papel), automaticas, dudas, motivos };
  if (typeof module === 'object') module.exports = datos;
  else raiz.CuadraDatos = datos;
})(this);
