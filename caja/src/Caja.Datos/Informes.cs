using Caja.Dominio;

namespace Caja.Datos;

public sealed record ResumenPeriodo(int Ventas, long Vendido, long Devuelto, long Descuentos, long Iva,
    IReadOnlyDictionary<MedioPago, long> PorMedio, long? Ganancia, int LineasSinCosto, long? Merma)
{
    public long Neto => Vendido - Devuelto;
    public long Promedio => Ventas == 0 ? 0 : Neto / Ventas;
}

public sealed record VentaPorDia(DateOnly Dia, int Ventas, long Total);

public sealed record MasVendido(string Producto, Unidad Unidad, long CantidadMil, long Total);

public sealed class ServicioInformes(BaseDatos bd)
{
    public ResumenPeriodo Resumen(Operador quien, DateOnly desde, DateOnly hasta) => bd.Leer(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Vender);
        (string, object?)[] rango = [("d", desde), ("h", hasta)];
        var ventas = cn.Consultar("SELECT count(*) - (SELECT count(*) FROM devoluciones d JOIN ventas a ON a.id = d.venta_id WHERE d.es_anulacion = 1 AND a.dia BETWEEN $d AND $h) AS n, coalesce(sum(total), 0) AS total, coalesce(sum(descuento), 0) AS descuento FROM ventas WHERE dia BETWEEN $d AND $h",
            f => (N: f.Entero("n"), Total: f.Largo("total"), Descuento: f.Largo("descuento")), rango)[0];
        var devuelto = cn.Escalar<long>("SELECT coalesce(sum(total), 0) FROM devoluciones WHERE dia BETWEEN $d AND $h", rango);
        var medios = cn.Consultar("""
            SELECT medio, sum(monto) AS monto FROM (
                SELECT p.medio, p.monto FROM pagos p JOIN ventas v ON v.id = p.venta_id WHERE v.dia BETWEEN $d AND $h
                UNION ALL
                SELECT dp.medio, -dp.monto FROM devolucion_pagos dp JOIN devoluciones d ON d.id = dp.devolucion_id WHERE d.dia BETWEEN $d AND $h)
            GROUP BY medio
            """, f => (Medio: f.Enumerado<MedioPago>("medio"), Monto: f.Largo("monto")), rango).ToDictionary(x => x.Medio, x => x.Monto);

        long? ganancia = null, merma = null;
        var sinCosto = 0;
        if (Acceso.Puede(cn, quien, Permiso.VerGanancias))
        {
            // Costo de lo vendido con la misma regla de redondeo que el precio: (costo × milésimas + 500) / 1000.
            var costo = cn.Escalar<long>("SELECT coalesce(sum((l.costo * l.cantidad_mil + 500) / 1000), 0) FROM venta_lineas l JOIN ventas v ON v.id = l.venta_id WHERE v.dia BETWEEN $d AND $h", rango);
            // Lo devuelto que volvió al stock recupera su costo; lo que no volvió, se perdió.
            var recuperado = cn.Escalar<long>("""
                SELECT coalesce(sum((l.costo * dl.cantidad_mil + 500) / 1000), 0) FROM devolucion_lineas dl
                JOIN devoluciones d ON d.id = dl.devolucion_id JOIN venta_lineas l ON l.id = dl.venta_linea_id
                WHERE d.repone = 1 AND d.dia BETWEEN $d AND $h
                """, rango);
            ganancia = Iva.Desglosar(ventas.Total - devuelto).Neto - Iva.Desglosar(costo - recuperado).Neto;
            sinCosto = cn.Escalar<int>("SELECT count(DISTINCT coalesce(l.producto_id, -l.id)) FROM venta_lineas l JOIN ventas v ON v.id = l.venta_id WHERE l.costo = 0 AND v.dia BETWEEN $d AND $h", rango);
            merma = cn.Escalar<long>("SELECT coalesce(sum((costo * -cantidad_mil + 500) / 1000), 0) FROM movimientos_stock WHERE tipo = 'Merma' AND fecha >= $d AND fecha < $h",
                ("d", desde.ToDateTime(TimeOnly.MinValue, DateTimeKind.Local)), ("h", hasta.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Local)));
        }
        // El desglose por medio diría cuánto efectivo se espera, y el cajero tiene que contarlo sin saberlo.
        if (ganancia is null) medios.Clear();
        return new ResumenPeriodo(ventas.N, ventas.Total, devuelto, ventas.Descuento, Iva.Desglosar(ventas.Total - devuelto).Impuesto, medios, ganancia, sinCosto, merma);
    });

    /// <summary>Un dato por día, también los días sin ventas.</summary>
    public IReadOnlyList<VentaPorDia> PorDia(DateOnly desde, DateOnly hasta) => bd.Leer(cn =>
    {
        var datos = cn.Consultar("""
            SELECT dia, sum(n) AS n, sum(total) AS total FROM (
                SELECT dia, 1 AS n, total FROM ventas WHERE dia BETWEEN $d AND $h
                UNION ALL SELECT dia, 0, -total FROM devoluciones WHERE dia BETWEEN $d AND $h) GROUP BY dia
            """, f => new VentaPorDia(f.Dia("dia"), f.Entero("n"), f.Largo("total")), ("d", desde), ("h", hasta)).ToDictionary(x => x.Dia);
        return Enumerable.Range(0, hasta.DayNumber - desde.DayNumber + 1)
            .Select(i => desde.AddDays(i)).Select(d => datos.GetValueOrDefault(d) ?? new VentaPorDia(d, 0, 0)).ToList();
    });

    public IReadOnlyList<MasVendido> MasVendidos(DateOnly desde, DateOnly hasta, int cuantos = 10) => bd.Leer(cn => cn.Consultar("""
        SELECT min(l.descripcion) AS descripcion, l.unidad, sum(l.cantidad_mil - coalesce(d.mil, 0)) AS llevado, sum(l.total - coalesce(d.monto, 0)) AS importe
        FROM venta_lineas l JOIN ventas v ON v.id = l.venta_id
        LEFT JOIN (SELECT venta_linea_id, sum(cantidad_mil) AS mil, sum(monto) AS monto FROM devolucion_lineas GROUP BY venta_linea_id) d ON d.venta_linea_id = l.id
        WHERE v.dia BETWEEN $d AND $h
        GROUP BY coalesce(l.producto_id, l.descripcion), l.unidad HAVING llevado > 0 ORDER BY importe DESC LIMIT $n
        """, f => new MasVendido(f.Texto("descripcion"), f.Enumerado<Unidad>("unidad"), f.Largo("llevado"), f.Largo("importe")), ("d", desde), ("h", hasta), ("n", cuantos)));
}
