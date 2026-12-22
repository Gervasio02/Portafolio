using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

public enum ModoBase { Real, Practica }

/// <summary>Configuración del negocio, guardada dentro de la base para que viaje con los respaldos.</summary>
public sealed class ServicioAjustes(BaseDatos bd)
{
    public const string RutaSegundoRespaldo = "respaldo.segunda_carpeta";
    public const string DescuentoCajero = "venta.descuento_cajero";
    public const string LimiteFiado = "fiado.limite";
    public const string VentaLibre = "venta.libre";
    public const string VenderSinStock = "venta.sin_stock";
    public const string AnchoPapelClave = "impresion.ancho";
    public const string Impresora = "impresion.impresora";
    public const string ImprimirSiempre = "impresion.siempre";
    public const string TamanoLetra = "pantalla.letra";
    public const string MinutosBloqueo = "seguridad.minutos";
    /// <summary>Caja con que trabaja este computador: al volver a abrir la app se sigue en la misma.</summary>
    public const string CajaElegida = "equipo.caja";
    internal const string UltimoRespaldo = "respaldo.ultimo";
    /// <summary>Solo existe en los datos que crea <see cref="Demostracion"/>: quiénes conservan el PIN de demostración.</summary>
    internal const string PerfilesDemo = "demostracion.perfiles";

    private static readonly Dictionary<string, string> Iniciales = new()
    {
        [DescuentoCajero] = "10",
        [LimiteFiado] = "50000",
        [VentaLibre] = "1",
        [VenderSinStock] = "1",
        [AnchoPapelClave] = "Mm80",
        [ImprimirSiempre] = "0",
        [TamanoLetra] = "100",
        [MinutosBloqueo] = "15",
    };

    /// <summary>Ajustes de este equipo o de comodidad: los puede cambiar cualquiera.</summary>
    private static readonly HashSet<string> Libres = [TamanoLetra, CajaElegida];

    public string? Obtener(string clave) => bd.Leer(cn => Leer(cn, clave));

    public int Numero(string clave) => int.TryParse(Obtener(clave), out var n) ? n : 0;

    public bool Si(string clave) => Obtener(clave) == "1";

    public AnchoPapel Ancho() => Enum.TryParse<AnchoPapel>(Obtener(AnchoPapelClave), out var a) ? a : AnchoPapel.Mm80;

    public void Poner(Operador quien, string clave, string valor) => bd.Escribir(cn =>
    {
        if (!Libres.Contains(clave)) Acceso.Exigir(cn, quien, Permiso.Configurar);
        Validar(clave, valor);
        Guardar(cn, clave, valor);
        if (!Libres.Contains(clave)) Acceso.Anotar(cn, bd.Ahora, quien, "Ajuste", clave);
    });

    private static void Validar(string clave, string valor)
    {
        var error = clave switch
        {
            DescuentoCajero when !int.TryParse(valor, out var n) || n is < 0 or > 100 => "El descuento debe ser un número entre 0 y 100.",
            LimiteFiado when !long.TryParse(valor, out var n) || n is < 0 or > Dinero.Maximo => "Revisa el límite de fiado.",
            MinutosBloqueo when !int.TryParse(valor, out var n) || n is < 0 or > 240 => "Los minutos deben estar entre 0 y 240.",
            _ => null,
        };
        if (error is not null) throw new ReglaException(error);
    }

    public Negocio? Negocio() => bd.Leer(LeerNegocio);

    internal static Negocio? LeerNegocio(SqliteConnection cn) =>
        Leer(cn, "negocio.nombre") is not { } nombre ? null : new Negocio(
            nombre, Leer(cn, "negocio.direccion"), Leer(cn, "negocio.giro"),
            Enum.Parse<Rubro>(Leer(cn, "negocio.rubro") ?? nameof(Rubro.Otro)),
            (Capacidades)int.Parse(Leer(cn, "negocio.capacidades") ?? "0"));

    /// <summary>Durante la instalación todavía no hay usuarios, así que solo entonces no se pide operador.</summary>
    public void GuardarNegocio(Operador? quien, Negocio negocio) => bd.Escribir(cn =>
    {
        if (quien is not null) Acceso.Exigir(cn, quien, Permiso.Configurar);
        else if (cn.Escalar<long>("SELECT count(*) FROM usuarios") > 0) throw new ReglaException("Entra con tu PIN para cambiar los datos del negocio.");
        Guardar(cn, "negocio.nombre", Textos.Exigir(negocio.Nombre, 40, "Escribe el nombre del negocio."));
        Guardar(cn, "negocio.direccion", Textos.Limpiar(negocio.Direccion, 80));
        Guardar(cn, "negocio.giro", Textos.Limpiar(negocio.Giro, 60));
        Guardar(cn, "negocio.rubro", negocio.Rubro.ToString());
        Guardar(cn, "negocio.capacidades", ((int)negocio.Capacidades).ToString());
        if (quien is not null) Acceso.Anotar(cn, bd.Ahora, quien, "Ajuste", "Datos del negocio");
    });

    /// <summary>Identificador corto del negocio: va en el nombre de los respaldos para no mezclarlos en un pendrive.</summary>
    public string Identificador() => bd.Escribir(cn =>
    {
        if (Leer(cn, "negocio.id") is { } id) return id;
        id = Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(4));
        Guardar(cn, "negocio.id", id);
        return id;
    });

    public ModoBase Modo() => Enum.Parse<ModoBase>(Obtener("modo") ?? nameof(ModoBase.Real));

    internal void MarcarPractica() => bd.Escribir(cn => Guardar(cn, "modo", nameof(ModoBase.Practica)));

    internal static string? Leer(SqliteConnection cn, string clave) =>
        cn.Escalar<string>("SELECT valor FROM ajustes WHERE clave = $c", ("c", clave)) ?? Iniciales.GetValueOrDefault(clave);

    internal static void Guardar(SqliteConnection cn, string clave, string valor) =>
        cn.Ejecutar("INSERT INTO ajustes VALUES ($c, $v) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", ("c", clave), ("v", valor));

    public IReadOnlyList<AccionRegistrada> Acciones(Operador quien, int cuantas = 200) => bd.Leer(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Configurar);
        return cn.Consultar("""
            SELECT a.fecha, coalesce(u.nombre, 'La app') AS usuario, d.nombre AS autorizo, a.accion, a.detalle
            FROM acciones a LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN usuarios d ON d.id = a.autorizo_id
            ORDER BY a.id DESC LIMIT $n
            """, f => new AccionRegistrada(f.Fecha("fecha"), f.Texto("usuario"), f.TextoONulo("autorizo"), f.Texto("accion"), f.Texto("detalle")), ("n", cuantas));
    });
}
