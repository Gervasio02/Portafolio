using System.Windows.Threading;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Pantallas;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Estado;

/// <summary>Un paso: a qué control apunta, qué decir y cómo saber que ya se hizo.</summary>
public sealed record Paso(string Tarea, string Texto, Func<GuiaPractica, string?> Control, Func<GuiaPractica, bool> Hecho);

/// <summary>
/// Tutorial sobre la base de práctica. No simula nada: mira los datos reales de la práctica y avanza cuando
/// la persona hizo la tarea, por el camino que sea.
/// </summary>
public sealed partial class GuiaPractica : ObservableObject
{
    private readonly Principal _p;
    private readonly DispatcherTimer _reloj = new() { Interval = TimeSpan.FromMilliseconds(250) };
    private readonly IReadOnlyList<Paso> _pasos;
    private int _indice;
    private bool _leido;

    public GuiaPractica(Principal p)
    {
        _p = p;
        _pasos = Pasos();
        Mostrar();
        _reloj.Tick += (_, _) => Mirar();
        _reloj.Start();
    }

    [ObservableProperty] public partial string Tarea { get; private set; } = "";
    [ObservableProperty] public partial string Texto { get; private set; } = "";
    [ObservableProperty] public partial string Avance { get; private set; } = "";
    /// <summary>Control que se resalta. Cambia si la persona se va a otra pantalla.</summary>
    [ObservableProperty] public partial string? Control { get; private set; }
    /// <summary>En la bienvenida «Empezar» y «Saltar paso» harían lo mismo.</summary>
    public bool PuedeSaltar => !Terminada && !PideSeguir;
    [ObservableProperty, NotifyPropertyChangedFor(nameof(PuedeSaltar))] public partial bool PideSeguir { get; private set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(PuedeSaltar))] public partial bool Terminada { get; private set; }

    private Contexto C => _p.Ctx!;
    private TrabajoVM? Trabajo => _p.Vista as TrabajoVM;
    private bool En(string pantalla) => Trabajo?.Destinos.Any(d => d.Abierto && d.Nombre == pantalla) == true;
    private bool Abierto<T>() where T : Cuadro => _p.Cuadro is T;
    private VentaDetalle? Ultima => C.N.Ventas.Buscar(new FiltroVentas(Limite: 1)).FirstOrDefault() is { } v ? C.N.Ventas.Detalle(v.Id) : null;

    private static string? Ir(GuiaPractica g, string pantalla, string control) => g.En(pantalla) ? control : "nav" + pantalla;

    private static IReadOnlyList<Paso> Pasos() =>
    [
        new("Antes de empezar", "Esto es una práctica: los datos son inventados y no tocan tu negocio. Haz cada tarea en la pantalla y la guía avanza sola.", _ => null, g => g._leido),
        new("Abrir la caja", "Toca «Caja» en la barra azul.", _ => "navCaja", g => g.En("Caja") || g.C.CajaAbierta),
        new("Abrir la caja", "Toca «Abrir la caja», escribe 20000 y tócalo de nuevo. Es el efectivo con que partes el día.", g => g.Abierto<CuadroMonto>() ? "aceptar" : Ir(g, "Caja", "abrirCaja"), g => g.C.CajaAbierta),
        new("Vender", "Vuelve a «Vender».", _ => "navVender", g => g.En("Vender")),
        new("Vender", "Toca un producto para agregarlo. Si se vende por peso, escribe cuánto lleva.", g => g._p.HayCuadro ? "aceptar" : Ir(g, "Vender", "productos"), g => g.Trabajo is { VentaVacia: false } && !g._p.HayCuadro),
        new("Cobrar", "El total está a la derecha. Toca «Cobrar».", g => Ir(g, "Vender", "cobrar"), g => g.Abierto<CuadroCobro>() || g.Ultima is not null),
        new("Cobrar", "Toca un billete de los sugeridos y mira el vuelto. Después toca el botón verde.", g => g.Abierto<CuadroCobro>() ? "aceptar" : Ir(g, "Vender", "cobrar"), g => g.Ultima is not null),
        new("La boleta", "Aquí está el vuelto y la boleta de muestra. Toca «Siguiente venta» para seguir.", _ => "aceptar", g => !g._p.HayCuadro),
        new("Fiar", "Agrega otro producto y toca «Cobrar».", g => g._p.HayCuadro ? "aceptar" : g.En("Vender") ? (g.Trabajo is { VentaVacia: false } ? "cobrar" : "productos") : "navVender", g => g.Abierto<CuadroCobro>()),
        new("Fiar", "Elige «Fiado», toca un cliente de la lista y después «Anotar fiado».", g => g._p.Cuadro is CuadroCobro cobro ? (cobro.Forma != FormaPago.Fiado ? "formaFiado" : cobro.Cliente is null ? "listaClientes" : "aceptar") : g._p.HayCuadro ? "aceptar" : Ir(g, "Vender", "cobrar"), g => g.Ultima?.Pagos.Any(x => x.Medio == MedioPago.Fiado) == true),
        new("Fiar", "Quedó en la cuenta del cliente. Cierra la boleta.", _ => "aceptar", g => !g._p.HayCuadro),
        new("Anular una venta", "Si te equivocas, no se borra: se anula. Toca «Boletas».", _ => "navBoletas", g => g.En("Boletas")),
        new("Anular una venta", "Elige una venta y toca «Anular». Escribe el motivo y confirma.", g => g._p.HayCuadro ? "aceptar" : Ir(g, "Boletas", "anular"), g => g.C.N.Ventas.Buscar(new FiltroVentas(Limite: 20)).Any(v => v.Anulada)),
        new("Cerrar la caja", "Terminó el día. Toca «Caja».", g => g._p.HayCuadro ? "aceptar" : "navCaja", g => g.En("Caja")),
        new("Cerrar la caja", "Toca «Cerrar la caja», escribe cuánto efectivo contaste y confirma.", g => g._p.HayCuadro ? "aceptar" : Ir(g, "Caja", "cerrarCaja"), g => !g.C.CajaAbierta),
        new("Cerrar la caja", "La app compara lo contado con lo que debía haber. Este resumen se puede imprimir.", _ => "aceptar", g => !g._p.HayCuadro),
    ];

    private void Mostrar()
    {
        var paso = _pasos[_indice];
        Tarea = paso.Tarea;
        Texto = paso.Texto;
        Avance = $"{_indice + 1} de {_pasos.Count}";
        PideSeguir = _indice == 0;
        Control = paso.Control(this);
    }

    private void Mirar()
    {
        if (Terminada || _p.Ocupado || Trabajo is null || _p.Ctx is not { EsPractica: true }) return;
        try
        {
            if (!_pasos[_indice].Hecho(this)) { Control = _pasos[_indice].Control(this); return; }
        }
        catch (Exception ex) when (ex is ReglaException or ObjectDisposedException or InvalidOperationException) { return; }
        Avanzar();
    }

    private void Avanzar()
    {
        if (_indice + 1 < _pasos.Count) { _indice++; Mostrar(); return; }
        Terminada = true;
        PideSeguir = false;
        Control = null;
        Tarea = "Ya sabes lo principal";
        Texto = "Abriste la caja, vendiste, cobraste, fiaste, anulaste y cerraste. Puedes seguir practicando o volver a tu negocio.";
        Avance = "";
        _reloj.Stop();
    }

    [RelayCommand] private void Seguir() { _leido = true; Mirar(); }
    [RelayCommand] private void Saltar() { _leido = true; if (!Terminada) Avanzar(); }
    [RelayCommand] private void Repetir() { _p.SalirPractica(); _p.EntrarPractica(true); }
    /// <summary>Corta la guía; la práctica sigue abierta hasta tocar «Volver a mi negocio».</summary>
    [RelayCommand] public void Detener() { _reloj.Stop(); _p.Guia = null; }
}
