using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

public sealed class ServicioClientes(BaseDatos bd)
{
    private const string Seleccion = """
        SELECT c.*, coalesce((SELECT sum(monto) FROM movimientos_fiado m WHERE m.cliente_id = c.id), 0) AS saldo FROM clientes c
        """;

    public IReadOnlyList<Cliente> Buscar(string? texto = null, bool soloConDeuda = false) => bd.Leer(cn =>
    {
        var filas = cn.Consultar($"""
            SELECT * FROM ({Seleccion} WHERE c.borrado = 0 AND c.busqueda LIKE $t ESCAPE '\')
            WHERE $deuda = 0 OR saldo > 0 ORDER BY saldo > 0 DESC, nombre LIMIT 300
            """, f => (Id: f.Largo("id"), Nombre: f.Texto("nombre"), Contacto: f.TextoONulo("contacto"), Limite: f.LargoONulo("limite"), Saldo: f.Largo("saldo")),
            ("t", $"%{ServicioCatalogo.Escapar(Textos.Normalizar(texto))}%"), ("deuda", soloConDeuda));
        return filas.Select(c => new Cliente(c.Id, c.Nombre, c.Contacto, c.Limite, c.Saldo, c.Saldo > 0 ? DebeDesde(cn, c.Id) : null)).ToList();
    });

    public Cliente? PorId(long id) => bd.Leer(cn => cn.Uno($"{Seleccion} WHERE c.id = $id", f =>
        new Cliente(f.Largo("id"), f.Texto("nombre"), f.TextoONulo("contacto"), f.LargoONulo("limite"), f.Largo("saldo"),
            f.Largo("saldo") > 0 ? DebeDesde(cn, id) : null), ("id", id)));

    private static DateTime? DebeDesde(SqliteConnection cn, long clienteId) => Fiado.DeudaMasAntigua(cn.Consultar(
        "SELECT fecha, monto FROM movimientos_fiado WHERE cliente_id = $c ORDER BY fecha, id",
        f => new MovimientoDeuda(f.Fecha("fecha"), f.Largo("monto")), ("c", clienteId)));

    /// <param name="limite">Nulo: usa el límite general de los ajustes.</param>
    public long Guardar(Operador quien, long? id, string nombre, string? contacto, long? limite) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Vender);
        nombre = Textos.Exigir(nombre, 60, "Escribe el nombre del cliente.");
        contacto = Textos.Limpiar(contacto, 60);
        if (limite is < 0 or > Dinero.Maximo) throw new ReglaException("Revisa el límite de fiado.");
        var actual = id is null ? null : cn.Escalar<long?>("SELECT limite FROM clientes WHERE id = $id", ("id", id));
        if (limite != actual)
        {
            Acceso.Exigir(cn, quien, Permiso.FiadoSobreLimite);
            Acceso.Anotar(cn, bd.Ahora, quien, "Límite de fiado", $"Cliente {id?.ToString() ?? "nuevo"}: {(limite is { } l ? Dinero.Formato(l) : "el general")}");
        }
        (string, object?)[] valores = [("n", nombre), ("b", Textos.Normalizar(nombre)), ("c", contacto.Length == 0 ? null : contacto), ("l", limite), ("f", bd.Ahora), ("id", id)];
        if (id is null) return cn.Insertar("INSERT INTO clientes (nombre, busqueda, contacto, limite, creado) VALUES ($n, $b, $c, $l, $f)", valores);
        cn.Ejecutar("UPDATE clientes SET nombre = $n, busqueda = $b, contacto = $c, limite = $l WHERE id = $id AND borrado = 0", valores);
        return id.Value;
    });

    internal static (long Saldo, long Limite) Credito(SqliteConnection cn, long clienteId)
    {
        var fila = cn.Consultar($"{Seleccion} WHERE c.id = $id AND c.borrado = 0", f => (Saldo: f.Largo("saldo"), Limite: f.LargoONulo("limite")), ("id", clienteId));
        if (fila.Count == 0) throw new ReglaException("Ese cliente ya no existe. Elige otro.");
        return (fila[0].Saldo, fila[0].Limite ?? long.Parse(ServicioAjustes.Leer(cn, ServicioAjustes.LimiteFiado)!));
    }

    public IReadOnlyList<MovimientoCliente> Movimientos(long clienteId) => bd.Leer(cn => cn.Consultar("""
        SELECT m.*, v.numero FROM movimientos_fiado m LEFT JOIN ventas v ON v.id = m.venta_id
        WHERE m.cliente_id = $c ORDER BY m.fecha DESC, m.id DESC LIMIT 300
        """, f => new MovimientoCliente(f.Largo("id"), f.Fecha("fecha"), f.Texto("tipo") switch
        {
            "Compra" => $"Compra N° {f.Largo("numero")}",
            "Devolucion" => $"Devolución de la compra N° {f.Largo("numero")}",
            _ => $"Abono en {Medios.Nombre(f.Enumerado<MedioPago>("medio")).ToLowerInvariant()}",
        }, f.Largo("monto"), f.LargoONulo("venta_id"), f.LargoONulo("numero")), ("c", clienteId)));

    /// <summary>
    /// Abono a la deuda. En efectivo entra al cajón, redondeado a la decena, y necesita la caja abierta. No se
    /// acepta más que lo que se debe.
    /// </summary>
    /// <returns>Lo que hay que recibir.</returns>
    public long Abonar(Operador quien, string clave, long clienteId, long monto, MedioPago medio, long? turnoId)
    {
        if (monto is <= 0 or > Dinero.Maximo) throw new ReglaException("Escribe cuánto abona.");
        if (medio == MedioPago.Fiado) throw new ReglaException("Elige efectivo, tarjeta o transferencia.");
        var recibe = medio == MedioPago.Efectivo ? Redondeo.Efectivo(monto) : monto;
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Vender);
            if (cn.Escalar<long>("SELECT count(*) FROM movimientos_fiado WHERE clave = $c", ("c", clave)) > 0) return;
            var (saldo, _) = Credito(cn, clienteId);
            if (monto > saldo) throw new ReglaException($"La deuda es de {Dinero.Formato(Math.Max(0, saldo))}. El abono no puede ser mayor.");
            if (medio == MedioPago.Efectivo && turnoId is null) throw new ReglaException("Abre la caja para recibir efectivo.");
            cn.Ejecutar("""
                INSERT INTO movimientos_fiado (cliente_id, fecha, tipo, monto, medio, clave, turno_id, usuario_id)
                VALUES ($c, $f, 'Abono', $m, $medio, $clave, $t, $u)
                """, ("c", clienteId), ("f", bd.Ahora), ("m", -monto), ("medio", medio), ("clave", clave), ("t", turnoId), ("u", quien.UsuarioId));
            if (medio == MedioPago.Efectivo && recibe > 0)
                ServicioTurnos.Anotar(cn, bd.Ahora, turnoId!.Value, TipoMovimientoCaja.Abono, recibe, "Abono de fiado", null, quien.UsuarioId);
        });
        return recibe;
    }

    /// <summary>Borra el nombre y el contacto. Las ventas quedan, pero ya no se sabe de quién eran.</summary>
    public void BorrarDatos(Operador quien, long id) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.BorrarCliente);
        if (Credito(cn, id).Saldo > 0) throw new ReglaException("Este cliente todavía debe. Registra el pago antes de borrar sus datos.");
        cn.Ejecutar("UPDATE cotizaciones SET cliente = '' WHERE cliente = (SELECT nombre FROM clientes WHERE id = $id)", ("id", id));
        cn.Ejecutar("UPDATE clientes SET nombre = $n, busqueda = '', contacto = NULL, limite = NULL, borrado = 1 WHERE id = $id",
            ("n", $"Cliente borrado {id}"), ("id", id));
        Acceso.Anotar(cn, bd.Ahora, quien, "Datos de cliente borrados", $"Cliente {id}");
    });
}
