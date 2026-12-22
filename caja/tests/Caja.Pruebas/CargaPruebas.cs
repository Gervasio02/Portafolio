using System.Diagnostics;
using Caja.Datos;
using Caja.Dominio;
using Xunit.Abstractions;
using static Caja.Pruebas.NegocioDePrueba;

namespace Caja.Pruebas;

/// <summary>Diez mil productos y cien mil ventas: lo que junta un minimarket en varios años.</summary>
[Trait("Tipo", "Carga")]
public sealed class CargaPruebas(ITestOutputHelper salida) : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Sigue_rapida_con_10_mil_productos_y_100_mil_ventas()
    {
        Medir("Sembrar", 300_000, Sembrar);
        var t = _n.N.Turnos.Abrir(_n.Cajero, 1, 50_000);
        var hoy = new DateOnly(2026, 12, 21);
        var p = _n.N.Catalogo.PorCodigo("C5000")!;
        for (var i = 0; i < 3; i++) _n.Vender(t, Con(Linea(p))); // calienta

        Medir("Buscar producto por texto", 400, () => Assert.NotEmpty(_n.N.Catalogo.Buscar(new("producto 77"))));
        Medir("Buscar por código de barras", 100, () => Assert.NotNull(_n.N.Catalogo.PorCodigo("C9999")));
        Medir("Cobrar", 600, () => _n.Vender(t, Con(Linea(p))));
        Medir("Historial del día", 400, () => _n.N.Ventas.Buscar(new(Desde: hoy)));
        Medir("Historial por producto", 1500, () => Assert.NotEmpty(_n.N.Ventas.Buscar(new(Texto: "producto 4321"))));
        Medir("Historial por número", 200, () => Assert.Single(_n.N.Ventas.Buscar(new(Texto: "54321"))));
        Medir("Informe del mes", 2500, () => _n.N.Informes.Resumen(_n.Dueno, hoy.AddDays(-30), hoy));
        Medir("Más vendidos del mes", 2500, () => _n.N.Informes.MasVendidos(hoy.AddDays(-30), hoy));
        var respaldo = "";
        Medir("Respaldo con revisión completa", 60_000, () => respaldo = _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta);
        salida.WriteLine($"Tamaño de la base: {new FileInfo(_n.Carpeta.Base).Length / 1024 / 1024} MB; respaldo: {new FileInfo(respaldo).Length / 1024 / 1024} MB");
        Medir("Abrir la app (revisión rápida)", 20_000, () => Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000).Dispose());
        _n.ExigirCuadratura();
    }

    private void Medir(string que, int maximoMs, Action accion)
    {
        var reloj = Stopwatch.StartNew();
        accion();
        salida.WriteLine($"{que}: {reloj.ElapsedMilliseconds} ms");
        if (Environment.GetEnvironmentVariable("CAJA_TRAZA") is { } traza) File.AppendAllText(traza, $"{que}: {reloj.ElapsedMilliseconds} ms\n");
        Assert.True(reloj.ElapsedMilliseconds < maximoMs, $"{que} tardó {reloj.ElapsedMilliseconds} ms (máximo {maximoMs})");
    }

    private void Sembrar()
    {
        var turno = _n.N.Turnos.Abrir(_n.Cajero, 1, 0);
        _n.N.Bd.Escribir(cn =>
        {
            cn.Ejecutar("""
                WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
                INSERT INTO productos (id, nombre, busqueda, codigo_barras, unidad, precio, costo) SELECT i, 'Producto ' || i, 'producto ' || i || ' c' || i, 'C' || i, 'Unidad', 500 + i % 90 * 100, 300 FROM n
                """);
            cn.Ejecutar("INSERT INTO movimientos_stock (producto_id, fecha, tipo, cantidad_mil, saldo_mil, usuario_id) SELECT id, 0, 'Inicial', 1000000, 1000000, 1 FROM productos");
            // Cien mil ventas de tres líneas repartidas en unos tres años.
            var ahora = Fechas.AMilis(_n.N.Bd.Ahora);
            cn.Ejecutar("""
                CREATE TEMP TABLE l AS
                WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
                SELECT i AS venta, k.k, (i * 31 + k.k * 977) % 10000 + 1 AS producto, 500 + ((i * 31 + k.k * 977) % 10000 + 1) % 90 * 100 AS precio, $ahora - (100000 - i) * 900000 AS fecha
                FROM n CROSS JOIN (SELECT 0 AS k UNION SELECT 1 UNION SELECT 2) k ORDER BY i, k.k
                """, ("ahora", ahora));
            cn.Ejecutar("""
                INSERT INTO ventas (id, numero, clave, turno_id, usuario_id, fecha, dia, subtotal, descuento, total, neto, iva, ajuste)
                SELECT venta, venta, 'c' || venta, $t, 1, fecha, date(fecha / 1000, 'unixepoch', 'localtime'), s, 0, s, (s * 200 + 119) / 238, s - (s * 200 + 119) / 238, 0
                FROM (SELECT venta, fecha, sum(precio) AS s FROM l GROUP BY venta)
                """, ("t", turno.Id));
            cn.Ejecutar("INSERT INTO venta_lineas (venta_id, producto_id, descripcion, unidad, cantidad_mil, precio, costo, bruto, descuento, total) SELECT venta, producto, 'Producto ' || producto, 'Unidad', 1000, precio, 300, precio, 0, precio FROM l");
            cn.Ejecutar("INSERT INTO pagos (venta_id, medio, monto, recibido, vuelto) SELECT id, 'Efectivo', total, total, 0 FROM ventas");
            cn.Ejecutar("INSERT INTO movimientos_caja (turno_id, fecha, tipo, monto, venta_id, usuario_id) SELECT turno_id, fecha, 'Venta', total, id, 1 FROM ventas");
            cn.Ejecutar("""
                INSERT INTO movimientos_stock (producto_id, fecha, tipo, cantidad_mil, saldo_mil, venta_linea_id, usuario_id)
                SELECT v.producto_id, 0, 'Venta', -1000, p.stock_mil - 1000 * row_number() OVER (PARTITION BY v.producto_id ORDER BY v.id), v.id, 1
                FROM venta_lineas v JOIN productos p ON p.id = v.producto_id ORDER BY v.id
                """);
            cn.Ejecutar("UPDATE correlativos SET ultimo = 100000 WHERE nombre = 'venta'; DROP TABLE l;");
        });
        _n.N.Turnos.Cerrar(_n.Cajero, turno.Id, 0, null);
    }
}
