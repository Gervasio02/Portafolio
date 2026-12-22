using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

public sealed class ServicioTurnos(BaseDatos bd)
{
    private const string Seleccion = """
        SELECT t.*, c.nombre AS caja, a.nombre AS abrio, z.nombre AS cerro
        FROM turnos t JOIN cajas c ON c.id = t.caja_id JOIN usuarios a ON a.id = t.abrio_id LEFT JOIN usuarios z ON z.id = t.cerro_id
        """;

    private static Turno LeerTurno(Fila f) => new(f.Largo("id"), f.Largo("caja_id"), f.Texto("caja"), f.Texto("abrio"), f.Fecha("abierto"),
        f.Largo("fondo"), f.FechaONula("cerrado"), f.TextoONulo("cerro"), f.LargoONulo("contado"), f.LargoONulo("esperado"), f.TextoONulo("nota"));

    public IReadOnlyList<CajaRegistradora> Cajas() => bd.Leer(cn =>
        cn.Consultar("SELECT * FROM cajas WHERE activa = 1 ORDER BY id", f => new CajaRegistradora(f.Largo("id"), f.Texto("nombre"), true)));

    public void AgregarCaja(Operador quien, string nombre) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Configurar);
        nombre = Textos.Exigir(nombre, 30, "Escribe el nombre de la caja.");
        if (cn.Escalar<long>("SELECT count(*) FROM cajas WHERE nombre = $n", ("n", nombre)) > 0) throw new ReglaException($"Ya hay una caja llamada {nombre}.");
        cn.Ejecutar("INSERT INTO cajas (nombre) VALUES ($n)", ("n", nombre));
    });

    public Turno? Abierto(long cajaId) => bd.Leer(cn => cn.Uno($"{Seleccion} WHERE t.caja_id = $c AND t.cerrado IS NULL", LeerTurno, ("c", cajaId)));

    /// <summary>Turnos sin cerrar en cualquier caja, del más nuevo al más antiguo.</summary>
    public IReadOnlyList<Turno> Abiertos() => bd.Leer(cn => cn.Consultar($"{Seleccion} WHERE t.cerrado IS NULL ORDER BY t.abierto DESC", LeerTurno));

    public IReadOnlyList<Turno> Cerrados(int cuantos = 60) => bd.Leer(cn =>
        cn.Consultar($"{Seleccion} WHERE t.cerrado IS NOT NULL ORDER BY t.cerrado DESC LIMIT $n", LeerTurno, ("n", cuantos)));

    public Turno Abrir(Operador quien, long cajaId, long fondo)
    {
        if (fondo is < 0 or > Dinero.Maximo) throw new ReglaException("Revisa el dinero con que abres la caja.");
        return bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Vender);
            if (cn.Escalar<long>("SELECT count(*) FROM turnos WHERE caja_id = $c AND cerrado IS NULL", ("c", cajaId)) > 0)
                throw new ReglaException("Esta caja ya está abierta.");
            var id = cn.Insertar("INSERT INTO turnos (caja_id, abrio_id, abierto, fondo) VALUES ($c, $u, $f, $m)",
                ("c", cajaId), ("u", quien.UsuarioId), ("f", bd.Ahora), ("m", fondo));
            Anotar(cn, bd.Ahora, id, TipoMovimientoCaja.Fondo, fondo, "Fondo para dar vuelto", null, quien.UsuarioId);
            return cn.Uno($"{Seleccion} WHERE t.id = $id", LeerTurno, ("id", id))!;
        });
    }

    internal static void Anotar(SqliteConnection cn, DateTime ahora, long turnoId, TipoMovimientoCaja tipo, long monto, string? motivo, long? ventaId, long usuarioId)
    {
        ExigirAbierto(cn, turnoId);
        cn.Ejecutar("INSERT INTO movimientos_caja (turno_id, fecha, tipo, monto, motivo, venta_id, usuario_id) VALUES ($t, $f, $tipo, $m, $mot, $v, $u)",
            ("t", turnoId), ("f", ahora), ("tipo", tipo), ("m", monto), ("mot", motivo), ("v", ventaId), ("u", usuarioId));
    }

    internal static void ExigirAbierto(SqliteConnection cn, long turnoId)
    {
        if (cn.Escalar<long>("SELECT count(*) FROM turnos WHERE id = $t AND cerrado IS NULL", ("t", turnoId)) == 0)
            throw new ReglaException("La caja está cerrada. Ábrela para seguir.");
    }

    internal static long EfectivoEnCaja(SqliteConnection cn, long turnoId) =>
        cn.Escalar<long>("SELECT coalesce(sum(monto), 0) FROM movimientos_caja WHERE turno_id = $t", ("t", turnoId));

    internal static void ExigirEfectivo(SqliteConnection cn, long turnoId, long monto)
    {
        if (EfectivoEnCaja(cn, turnoId) < monto)
            throw new ReglaException("No hay tanto efectivo en la caja. Si agregaste dinero, regístralo primero como ingreso.");
    }

    public void Ingresar(Operador quien, long turnoId, long monto, string motivo) => Mover(quien, turnoId, TipoMovimientoCaja.Ingreso, monto, motivo);

    public void Retirar(Operador quien, long turnoId, long monto, string motivo) => Mover(quien, turnoId, TipoMovimientoCaja.Retiro, monto, motivo);

    private void Mover(Operador quien, long turnoId, TipoMovimientoCaja tipo, long monto, string motivo)
    {
        if (monto is <= 0 or > Dinero.Maximo) throw new ReglaException("Escribe el monto.");
        motivo = Textos.Exigir(motivo, 120, "Escribe el motivo, por ejemplo «pago del pan».");
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Vender);
            ExigirAbierto(cn, turnoId);
            if (tipo == TipoMovimientoCaja.Retiro) ExigirEfectivo(cn, turnoId, monto);
            Anotar(cn, bd.Ahora, turnoId, tipo, tipo == TipoMovimientoCaja.Retiro ? -monto : monto, motivo, null, quien.UsuarioId);
            Acceso.Anotar(cn, bd.Ahora, quien, tipo == TipoMovimientoCaja.Retiro ? "Retiro de caja" : "Ingreso a caja", $"{Dinero.Formato(monto)}. {motivo}");
        });
    }

    /// <summary>Se cierra con lo contado; recién entonces se calcula y se muestra lo que debía haber.</summary>
    public ResumenTurno Cerrar(Operador quien, long turnoId, long contado, string? nota)
    {
        if (contado is < 0 or > Dinero.Maximo) throw new ReglaException("Revisa el efectivo contado.");
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Vender);
            ExigirAbierto(cn, turnoId);
            var esperado = EfectivoEnCaja(cn, turnoId);
            cn.Ejecutar("UPDATE turnos SET cerro_id = $u, cerrado = $f, contado = $c, esperado = $e, nota = $n WHERE id = $id",
                ("u", quien.UsuarioId), ("f", bd.Ahora), ("c", contado), ("e", esperado), ("n", Textos.Limpiar(nota, 200)), ("id", turnoId));
            Acceso.Anotar(cn, bd.Ahora, quien, "Cierre de caja", $"Contado {Dinero.Formato(contado)}, esperado {Dinero.Formato(esperado)}");
        });
        return Resumen(turnoId);
    }

    /// <summary>Mientras el turno siga abierto, <see cref="ResumenTurno.Esperado"/> va vacío para que nadie cuadre la caja «a ojo».</summary>
    public ResumenTurno Resumen(long turnoId) => bd.Leer(cn =>
    {
        var turno = cn.Uno($"{Seleccion} WHERE t.id = $id", LeerTurno, ("id", turnoId)) ?? throw new ReglaException("Ese turno ya no existe.");
        var caja = cn.Consultar("SELECT tipo, sum(monto) AS monto FROM movimientos_caja WHERE turno_id = $t GROUP BY tipo",
            f => (Tipo: f.Enumerado<TipoMovimientoCaja>("tipo"), Monto: f.Largo("monto")), ("t", turnoId)).ToDictionary(x => x.Tipo, x => x.Monto);
        var medios = cn.Consultar("SELECT p.medio, sum(p.monto) AS monto FROM pagos p JOIN ventas v ON v.id = p.venta_id WHERE v.turno_id = $t GROUP BY p.medio",
            f => (Medio: f.Enumerado<MedioPago>("medio"), Monto: f.Largo("monto")), ("t", turnoId)).ToDictionary(x => x.Medio, x => x.Monto);
        return new ResumenTurno(turno,
            cn.Escalar<int>("SELECT count(*) FROM ventas WHERE turno_id = $t", ("t", turnoId)),
            cn.Escalar<long>("SELECT coalesce(sum(total), 0) FROM ventas WHERE turno_id = $t", ("t", turnoId)),
            medios, caja.GetValueOrDefault(TipoMovimientoCaja.Ingreso), -caja.GetValueOrDefault(TipoMovimientoCaja.Retiro),
            caja.GetValueOrDefault(TipoMovimientoCaja.Abono), -caja.GetValueOrDefault(TipoMovimientoCaja.Devolucion), turno.Esperado);
    });

    public IReadOnlyList<MovimientoCaja> Movimientos(long turnoId) => bd.Leer(cn => cn.Consultar("""
        SELECT m.*, u.nombre AS usuario FROM movimientos_caja m JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.turno_id = $t AND m.tipo <> 'Venta' ORDER BY m.id DESC LIMIT 300
        """, f => new MovimientoCaja(f.Largo("id"), f.Fecha("fecha"), f.Enumerado<TipoMovimientoCaja>("tipo"), f.Largo("monto"),
        f.TextoONulo("motivo"), f.Texto("usuario")), ("t", turnoId)));
}
