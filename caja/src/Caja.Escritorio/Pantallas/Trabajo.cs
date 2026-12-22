using System.Windows.Input;
using Caja.Dominio;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

public sealed partial class Destino(string nombre, string icono, int numero, Func<PantallaBase> crear, Action<Destino> ir) : ObservableObject
{
    public override string ToString() => Nombre;
    private PantallaBase? _pantalla;
    public string Nombre => nombre;
    public string Icono => icono;
    /// <summary>Ctrl y este número lo abren. Las teclas F quedan fuera: en muchos notebooks apagan el wifi o el brillo.</summary>
    public int Numero => numero;
    public PantallaBase Pantalla => _pantalla ??= crear();
    [ObservableProperty] public partial bool Abierto { get; set; }
    /// <summary>Un lector de pantalla elige la opción sin tocar el botón: también tiene que abrirla.</summary>
    partial void OnAbiertoChanged(bool value) { if (value) ir(this); }
}

/// <summary>Marco de trabajo: navegación a la izquierda y la pantalla elegida al lado.</summary>
public sealed partial class TrabajoVM : PantallaBase
{
    private readonly VenderVM _vender;

    public TrabajoVM(Principal p) : base(p)
    {
        _vender = new VenderVM(p, this);
        ArmarDestinos();
        Pantalla = _vender;
        Destinos[0].Abierto = true;
    }

    [ObservableProperty] public partial IReadOnlyList<Destino> Destinos { get; private set; } = [];
    [ObservableProperty] public partial PantallaBase Pantalla { get; private set; }

    /// <summary>El rubro y el perfil deciden qué aparece. El número de cada una no cambia.</summary>
    public void ArmarDestinos()
    {
        var lista = new List<Destino> { new("Vender", "IcoVender", 1, () => _vender, Ir) };
        if (C.Tiene(Capacidades.Pedidos)) lista.Add(new("Pedidos", "IcoPedidos", 2, () => new PedidosVM(P), Ir));
        if (C.Tiene(Capacidades.Cotizaciones)) lista.Add(new("Cotizar", "IcoCotizar", 3, () => new CotizacionesVM(P, this), Ir));
        lista.Add(new("Boletas", "IcoBoletas", 4, () => new BoletasVM(P), Ir));
        lista.Add(new("Fiado", "IcoFiado", 5, () => new FiadoVM(P), Ir));
        lista.Add(new("Productos", "IcoProductos", 6, () => new ProductosVM(P), Ir));
        lista.Add(new("Caja", "IcoCaja", 7, () => new CajaVM(P), Ir));
        lista.Add(new("Informes", "IcoInformes", 8, () => new InformesVM(P), Ir));
        lista.Add(new("Ajustes", "IcoAjustes", 9, () => new AjustesVM(P, this), Ir));
        Destinos = lista;
    }

    private void Ir(Destino destino)
    {
        if (P.AvisoTipo == TipoAviso.Bien) P.CerrarAviso(); // hablaba de la pantalla anterior y podía tapar un botón de esta
        foreach (var d in Destinos) if (d != destino) d.Abierto = false;
        Pantalla = destino.Pantalla;
        Pantalla.Activar();
    }

    public void IrA(string nombre) { if (Destinos.FirstOrDefault(d => d.Nombre == nombre) is { } d) Abrir(d); }
    private void Abrir(Destino d) { if (d.Abierto) d.Pantalla.Activar(); else d.Abierto = true; }

    public void VenderCotizacion(Carrito carrito, long id)
    {
        IrA("Vender");
        _vender.Cargar(carrito, id);
    }

    public bool VentaVacia => _vender.Vacia;

    [RelayCommand] private void Bloquear() => P.Bloquear();
    [RelayCommand] private Task MostrarAyuda() => P.Mostrar(new CuadroAyuda($"Ayuda: {Pantalla.Titulo}", Pantalla.Ayuda, P));

    public override bool Tecla(KeyEventArgs e)
    {
        var tecla = e.Key == Key.System ? e.SystemKey : e.Key;
        var control = e.KeyboardDevice.Modifiers == ModifierKeys.Control;
        // F1 es la ayuda en todo Windows y se deja, pero nada depende de ella.
        if (tecla == Key.F1 || (control && tecla == Key.H)) { if (!e.IsRepeat) MostrarAyudaCommand.Execute(null); return true; }
        var numero = !control ? 0 : tecla is >= Key.D1 and <= Key.D9 ? tecla - Key.D0 : tecla is >= Key.NumPad1 and <= Key.NumPad9 ? tecla - Key.NumPad0 : 0;
        if (numero > 0) { if (Destinos.FirstOrDefault(d => d.Numero == numero) is { } destino) Abrir(destino); return true; }
        return Pantalla.Tecla(e);
    }
}
