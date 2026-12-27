using System.Security.Cryptography;
using System.Text;
using BodegaNet.Datos;
using BodegaNet.Dominio;

namespace BodegaNet.Servicios;

/// <summary>Dónde ocurre un paso y qué controles señalar, en el orden en que se completan.</summary>
public sealed record LugarGuia(string Ruta, params string[] Objetivos);

/// <summary>
/// Un paso de la guía. Termina cuando la persona hace la acción: <see cref="Hecho"/>
/// lo confirma el servidor después de guardar, <see cref="Llega"/> es una página que
/// abre y <see cref="Clic"/> un control que presiona. Sin ninguno, lo confirma ella.
/// </summary>
public sealed record PasoGuia(string Titulo, string Haz, string Porque, string Ir, string IrTexto, IReadOnlyList<LugarGuia> Lugares)
{
    public string? Hecho { get; init; }

    public string? Llega { get; init; }

    /// <summary>Parámetro que debe traer la dirección de <see cref="Llega"/>.</summary>
    public string? Con { get; init; }

    public string? Clic { get; init; }
}

/// <summary>Un usuario público de la demo: sus datos de ingreso y la faena que lo guía de principio a fin.</summary>
public sealed record PerfilDemo(
    string Rol, string Nombre, string Correo, string Clave, string Puede, string Faena, IReadOnlyList<PasoGuia> Pasos);

/// <summary>
/// Usuarios que la pantalla de ingreso muestra solo en modo demo. Cada ingreso
/// abre una copia privada: nunca son cuentas compartidas ni de una empresa.
/// </summary>
public static class PerfilesDemo
{
    private const string Guardar = "main form[method=post] button[type=submit]";

    private static readonly LugarGuia Recepcion = new("/Movimientos/Entrada",
        "#Datos_ProductoId", "#Datos_BodegaId", "#Datos_Cantidad", "#Datos_CostoUnitario", Guardar);

    public static readonly IReadOnlyList<PerfilDemo> Todos =
    [
        Crear(Roles.Administrador,
            "Maneja todo: cuentas, bodegas, productos y movimientos. También ve quién hizo cada cosa.",
            "Repón lo que falta y dale acceso a alguien de tu equipo",
            new("Mira qué falta",
                "Abre Por reponer en el menú.",
                "La lista parte por lo que está más cerca de agotarse, sumando todas las bodegas.",
                "/Alertas", "Ir a Por reponer", []) { Llega = "/Alertas" },
            new("Recibe lo que faltaba",
                "Presiona Recibir en el primer producto. Elige la bodega y anota cuánto llegó y a qué costo.",
                "El costo de lo que llega cambia el promedio, y con él cuánto vale tu inventario.",
                "/Alertas", "Ir a Por reponer", [new("/Alertas", "[data-recibir]"), Recepcion]) { Hecho = "entrada" },
            new("Crea una cuenta",
                "Inventa un nombre y un correo, elige el rol Bodeguero y escribe una clave de 10 caracteres o más.",
                "Si cada persona entra con su cuenta, después se sabe quién movió cada caja.",
                "/Administracion/Usuarios/Nuevo", "Ir a crear una cuenta",
                [
                    new("/Administracion", "main a[href$='/Usuarios/Nuevo']"),
                    new("/Administracion/Usuarios", "main a[href$='/Usuarios/Nuevo']"),
                    new("/Administracion/Usuarios/Nuevo", "#Datos_Nombre", "#Datos_Correo", "#Datos_Rol", "#Datos_Clave", Guardar),
                ]) { Hecho = "cuenta" },
            new("Revisa quién hizo qué",
                "Busca arriba de la lista la recepción y la cuenta que acabas de registrar.",
                "Este registro no se puede editar ni borrar desde la app.",
                "/Administracion/Actividad", "Ir al registro de actividad", [new("/Administracion/Actividad", ".actividad li")])),
        Crear(Roles.Bodeguero,
            "Trabaja en el andén: recibe, entrega, mueve y corrige conteos. No administra cuentas ni productos.",
            "Recibe un pallet, muévelo, corrige un conteo y lee el kardex",
            new("Encuentra lo que falta",
                "En el rack, busca el primer nivel con cajas punteadas y presiona Recibir.",
                "Lo punteado es lo que falta para llegar al mínimo. Mejor verlo hoy que cuando lo pida un cliente.",
                "/", "Ir al rack",
                [
                    new("/", "[data-recibir]", ".faenas a[href^='/Movimientos/Entrada']"),
                    new("/Alertas", "[data-recibir]"),
                ]) { Llega = "/Movimientos/Entrada" },
            new("Recibe el pallet",
                "Elige la bodega y anota cuánto llegó y el costo de cada unidad, por ejemplo 40 a 12.000. Mira cómo queda y guarda.",
                "Desde ese momento el saldo es el mismo para todos, sin esperar a que alguien pase la planilla.",
                "/Movimientos/Entrada", "Ir a Recibir", [Recepcion]) { Hecho = "entrada" },
            new("Muévelo a otra bodega",
                "Presiona Mover, elige la bodega de destino y cuántas unidades van.",
                "La salida y la llegada se guardan juntas: nada queda perdido en el camino.",
                "/Movimientos/Transferencia", "Ir a Mover",
                [
                    new("/Kardex", "[data-faena='mover']"),
                    new("/Movimientos/Transferencia", "#Datos_ProductoId", "#Datos_OrigenId", "#Datos_DestinoId", "#Datos_Cantidad", Guardar),
                ]) { Hecho = "traslado" },
            new("Corrige un conteo",
                "Presiona Corregir conteo. Escribe una unidad menos de las que dice el sistema y anota el motivo.",
                "Si el rack y el sistema no coinciden, manda el rack. El motivo explica la diferencia.",
                "/Movimientos/Ajuste", "Ir a Corregir conteo",
                [
                    new("/Kardex", "[data-faena='conteo']"),
                    new("/Movimientos/Ajuste", "#Datos_ProductoId", "#Datos_BodegaId", "#Datos_Contado", "#Datos_Motivo", Guardar),
                ]) { Hecho = "conteo" },
            new("Lee el kardex",
                "Revisa las últimas líneas: cada faena dejó su saldo y tu nombre.",
                "Cuando pregunten por qué falta una caja, la respuesta está aquí.",
                "/Kardex", "Ir al kardex", [new("/Kardex", ".kardex tbody tr:last-child", "#ProductoId")])),
        Crear(Roles.Consulta,
            "Mira existencias, valores y kardex, y los exporta para Excel. No cambia nada.",
            "Compara cuánto vale cada bodega y llévate los datos a Excel",
            new("Entra a las bodegas",
                "Abre Bodegas en el menú.",
                "Cada letrero es una bodega, con lo que guarda y cuánto vale.",
                "/Bodegas", "Ir a Bodegas", []) { Llega = "/Bodegas" },
            new("Compara el valor",
                "Elige otra bodega en los letreros y mira cuánto vale lo que guarda.",
                "El valor usa el costo promedio de cada producto: es la cifra que pide contabilidad.",
                "/Bodegas", "Ir a Bodegas", [new("/Bodegas", ".letreros a:not([aria-current])")]) { Llega = "/Bodegas", Con = "bodegaId" },
            new("Sigue un producto",
                "Elige un producto de la lista para abrir su kardex.",
                "El kardex muestra de dónde salió el saldo: cada entrada, cada salida y lo que fue quedando.",
                "/Bodegas", "Ir a Bodegas", [new("/Bodegas", "tbody a")]) { Llega = "/Kardex", Con = "productoId" },
            new("Llévalo a Excel",
                "Presiona Exportar CSV.",
                "Se abre en Excel con las columnas y los decimales en su lugar.",
                "/Kardex", "Ir al kardex",
                [
                    new("/Kardex", "[data-exportar]", "#ProductoId"),
                    new("/Bodegas", "[data-exportar]"),
                    new("/Productos", "[data-exportar]"),
                    new("/Movimientos", "[data-exportar]"),
                ]) { Clic = "[data-exportar]" }),
    ];

    public static PerfilDemo? De(string? rol) => Todos.FirstOrDefault(p => p.Rol == rol);

    /// <summary>
    /// Marca corta de la copia de práctica para guardar el avance en el navegador:
    /// distingue una copia de otra sin mostrar su identificador.
    /// </summary>
    public static string Marca(string espacio) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(espacio)))[..12];

    private static PerfilDemo Crear(string rol, string puede, string faena, params PasoGuia[] pasos)
    {
        var (correo, nombre, _, clave) = SemillaDemo.UsuariosDemo.First(u => u.Rol == rol);
        return new(rol, nombre, correo, clave, puede, faena, pasos);
    }
}
