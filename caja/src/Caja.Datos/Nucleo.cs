using Caja.Dominio;

namespace Caja.Datos;

/// <summary>Reúne la base y sus servicios. El negocio real y la práctica usan cada uno su propio núcleo.</summary>
public sealed class Nucleo : IDisposable
{
    private Nucleo(CarpetaDatos carpeta, BaseDatos bd, int iteraciones)
    {
        Carpeta = carpeta;
        Bd = bd;
        Usuarios = new ServicioUsuarios(bd, iteraciones);
        Ajustes = new ServicioAjustes(bd);
        Catalogo = new ServicioCatalogo(bd);
        Inventario = new ServicioInventario(bd);
        Turnos = new ServicioTurnos(bd);
        Clientes = new ServicioClientes(bd);
        Ventas = new ServicioVentas(bd);
        Informes = new ServicioInformes(bd);
        Respaldos = new ServicioRespaldos(bd, carpeta, Ajustes);
        Importacion = new ServicioImportacion(bd, Catalogo, Respaldos);
    }

    public CarpetaDatos Carpeta { get; }
    public BaseDatos Bd { get; }
    public ServicioUsuarios Usuarios { get; }
    public ServicioAjustes Ajustes { get; }
    public ServicioCatalogo Catalogo { get; }
    public ServicioInventario Inventario { get; }
    public ServicioTurnos Turnos { get; }
    public ServicioClientes Clientes { get; }
    public ServicioVentas Ventas { get; }
    public ServicioInformes Informes { get; }
    public ServicioRespaldos Respaldos { get; }
    public ServicioImportacion Importacion { get; }
    public IEmisorComprobantes Emisor { get; init; } = new EmisorSimulado();
    public bool EsPractica => Ajustes.Modo() == ModoBase.Practica;

    public static Nucleo Abrir(CarpetaDatos carpeta, TimeProvider? reloj = null, int iteracionesPin = ClaveGuardada.IteracionesActuales) =>
        new(carpeta, BaseDatos.Abrir(carpeta.Base, reloj, bd => ServicioRespaldos.RespaldarAntesDeMigrar(bd, carpeta)), iteracionesPin);

    /// <summary>Base aparte, con productos de ejemplo y un dueño ficticio. Se crea de nuevo cada vez que se entra.</summary>
    public static (Nucleo Nucleo, Usuario Usuario) AbrirPractica(CarpetaDatos carpeta, Rubro rubro, Capacidades capacidades, TimeProvider? reloj = null)
    {
        var practica = carpeta.Practica;
        foreach (var sufijo in new[] { "", "-wal", "-shm" }) File.Delete(practica.Base + sufijo);
        var nucleo = Abrir(practica, reloj, 1000);
        nucleo.Ajustes.MarcarPractica();
        nucleo.Ajustes.GuardarNegocio(null, new Negocio("Negocio de práctica", "Calle de Ejemplo 123", "Datos inventados", rubro, capacidades));
        var (usuario, _) = nucleo.Usuarios.CrearPrimerDueno("Práctica", "2580");
        Semillas.Sembrar(nucleo, new Operador(usuario.Id), rubro);
        nucleo.Clientes.Guardar(new Operador(usuario.Id), null, "Rosa Ejemplo", null, null);
        return (nucleo, usuario);
    }

    /// <summary>Las ventas llevan la hora del computador: si está atrasada, los informes y los respaldos se confunden.</summary>
    public string? AvisoReloj() => Bd.Leer(cn => cn.Escalar<long?>("SELECT max(fecha) FROM ventas")) is { } ultima && Fechas.DesdeMilis(ultima) > Bd.Ahora.AddHours(2)
        ? $"El computador dice que hoy es {Bd.Ahora:d 'de' MMMM 'de' yyyy}, pero ya hay ventas posteriores. Corrige la fecha y la hora en Windows antes de vender."
        : null;

    public void Dispose()
    {
        Respaldos.Esperar();
        Bd.Dispose();
    }
}
