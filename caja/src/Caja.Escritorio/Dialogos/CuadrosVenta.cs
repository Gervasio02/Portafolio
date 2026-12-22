using System.Collections.ObjectModel;
using System.Windows.Input;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Estado;
using Caja.Escritorio.Impresion;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Dialogos;

public enum FormaPago { Efectivo, Tarjeta, Transferencia, Fiado, Mixto }

/// <summary>Cobro. La clave se crea al abrir el cuadro: aunque se apriete dos veces, es una sola venta.</summary>
public sealed partial class CuadroCobro : Cuadro<VentaDetalle>
{
    private const int EsperaTecla = 500;
    private long? _visible;
    private readonly Principal _p;
    private readonly Carrito _carrito;
    private readonly long? _cotizacion;
    private readonly string _clave = Guid.NewGuid().ToString("N");

    public CuadroCobro(Principal p, Carrito carrito, long? cotizacion)
    {
        _p = p;
        _carrito = carrito;
        _cotizacion = cotizacion;
        // Se cuenta desde que se dibujó: en un computador lento, el segundo toque puede llegar antes de que se vea.
        System.Windows.Threading.Dispatcher.CurrentDispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.ContextIdle, () => _visible = Environment.TickCount64);
        PideNombre = p.Ctx!.Tiene(Capacidades.Pedidos);
        Billetes = [.. Cobro.BilletesSugeridos(EfectivoTotal)];
        BuscarClientes();
        Recalcular();
    }

    public override string Titulo => "Cobrar";
    public override double Ancho => 900;
    public long Total => _carrito.Total;
    public long EfectivoTotal => Redondeo.Efectivo(Total);
    public bool HayRedondeo => EfectivoTotal != Total;
    public IReadOnlyList<long> Billetes { get; }
    public bool PideNombre { get; }

    [ObservableProperty] public partial FormaPago Forma { get; set; } = FormaPago.Efectivo;
    [ObservableProperty] public partial string Recibido { get; set; } = "";
    [ObservableProperty] public partial string MixtoEfectivo { get; set; } = "";
    [ObservableProperty] public partial string MixtoTarjeta { get; set; } = "";
    [ObservableProperty] public partial string MixtoTransferencia { get; set; } = "";
    [ObservableProperty] public partial string MixtoFiado { get; set; } = "";
    [ObservableProperty] public partial string NombrePedido { get; set; } = "";
    [ObservableProperty] public partial string TextoCliente { get; set; } = "";
    [ObservableProperty] public partial Cliente? Cliente { get; set; }
    [ObservableProperty] public partial string Estado { get; private set; } = "";
    [ObservableProperty] public partial string EstadoMonto { get; private set; } = "";
    [ObservableProperty] public partial bool Listo { get; private set; }
    public ObservableCollection<Cliente> Clientes { get; } = [];
    public bool PideCliente => Forma == FormaPago.Fiado || (Forma == FormaPago.Mixto && MixtoFiado.Trim().Length > 0);
    public string TextoBoton => Forma == FormaPago.Fiado ? "Anotar fiado" : "Cobrar";

    partial void OnFormaChanged(FormaPago value) { Error = null; OnPropertyChanged(nameof(TextoBoton)); Recalcular(); }
    partial void OnRecibidoChanged(string value) => Recalcular();
    partial void OnMixtoEfectivoChanged(string value) => Recalcular();
    partial void OnMixtoTarjetaChanged(string value) => Recalcular();
    partial void OnMixtoTransferenciaChanged(string value) => Recalcular();
    partial void OnMixtoFiadoChanged(string value) => Recalcular();
    partial void OnTextoClienteChanged(string value) => BuscarClientes();
    partial void OnClienteChanged(Cliente? value) => Recalcular();

    private void BuscarClientes()
    {
        var elegido = Cliente?.Id;
        Clientes.Clear();
        foreach (var c in _p.Ctx!.N.Clientes.Buscar(TextoCliente).OrderBy(c => c.Nombre).Take(60)) Clientes.Add(c);
        Cliente = Clientes.FirstOrDefault(c => c.Id == elegido);
    }

    [RelayCommand] private void Billete(long monto) => Recibido = Dinero.Formato(monto)[1..];
    [RelayCommand] private void Justo() => Recibido = Dinero.Formato(EfectivoTotal)[1..];

    [RelayCommand]
    private async Task ClienteNuevo()
    {
        var id = await _p.Mostrar(new CuadroCliente(_p, null, TextoCliente));
        if (id == 0) return;
        TextoCliente = "";
        BuscarClientes();
        Cliente = Clientes.FirstOrDefault(c => c.Id == id);
    }

    private List<PagoIngresado> Pagos()
    {
        switch (Forma)
        {
            // Sin escribir nada se entiende que paga justo: es lo más común y ahorra un paso.
            case FormaPago.Efectivo: return [new(MedioPago.Efectivo, Recibido.Trim().Length == 0 ? EfectivoTotal : Leer(Recibido))];
            case FormaPago.Tarjeta: return [new(MedioPago.Tarjeta, Total)];
            case FormaPago.Transferencia: return [new(MedioPago.Transferencia, Total)];
            case FormaPago.Fiado: return [new(MedioPago.Fiado, Total)];
        }
        var pagos = new List<PagoIngresado>();
        foreach (var (medio, texto) in new[] { (MedioPago.Tarjeta, MixtoTarjeta), (MedioPago.Transferencia, MixtoTransferencia), (MedioPago.Fiado, MixtoFiado), (MedioPago.Efectivo, MixtoEfectivo) })
            if (Leer(texto) is > 0 and var monto) pagos.Add(new(medio, monto));
        return pagos;
    }

    private static long Leer(string texto) => texto.Trim().Length == 0 ? 0
        : Dinero.Leer(texto, out var pesos) ? pesos : throw new ReglaException("Escribe los montos solo con números.");

    private void Recalcular()
    {
        OnPropertyChanged(nameof(PideCliente));
        Listo = false;
        try
        {
            var r = Cobro.Calcular(Total, Pagos());
            (Estado, EstadoMonto) = r.Completo
                ? r.Vuelto > 0 ? ("Vuelto", Dinero.Formato(r.Vuelto)) : (Forma == FormaPago.Efectivo ? "Paga justo" : "Todo pagado", "")
                : ("Faltan", Dinero.Formato(r.Falta));
            Listo = r.Completo && (!PideCliente || Cliente is not null);
            if (r.Completo && PideCliente && Cliente is null) (Estado, EstadoMonto) = ("Elige a quién se le fía", "");
        }
        catch (ReglaException ex) { (Estado, EstadoMonto) = (ex.Message, ""); }
    }

    public override bool Tecla(KeyEventArgs e)
    {
        var tecla = e.Key == Key.System ? e.SystemKey : e.Key;
        // Ctrl + Enter abre este cuadro. Dejarlo apretado o darle dos veces, aunque Ctrl se suelte antes, no debe cobrar sin mirar.
        if (tecla == Key.Enter && (e.IsRepeat || _visible is not { } visible || Environment.TickCount64 - visible < EsperaTecla)) return true;
        if (tecla == Key.Enter && e.KeyboardDevice.Modifiers == ModifierKeys.Control) { AceptarCommand.Execute(null); return true; }
        // Alt + número elige la forma de pago sin soltar el teclado.
        if ((Keyboard.Modifiers & ModifierKeys.Alt) != 0 && tecla is >= Key.D1 and <= Key.D5) { Forma = (FormaPago)(tecla - Key.D1); return true; }
        return base.Tecla(e);
    }

    public override async Task Aceptar()
    {
        if (!Listo) { Error = Estado == "Faltan" ? $"Faltan {EstadoMonto} para completar el pago." : Estado; return; }
        await Probar(async () =>
        {
            var solicitud = new SolicitudCobro(_clave, _p.Ctx!.Turno!.Id, _carrito, Pagos(), PideCliente ? Cliente?.Id : null, _cotizacion, NombrePedido);
            var (bien, venta) = await _p.Pedir(q => _p.Ctx!.N.Ventas.Cobrar(q, solicitud));
            if (bien) Cerrar(venta!);
        });
    }
}

/// <summary>Muestra un papel (boleta, cierre, cotización) y permite imprimirlo o guardarlo.</summary>
public sealed partial class CuadroPapel(Principal p, string titulo, Documento documento, string nombreArchivo) : Cuadro<bool>
{
    public override string Titulo => titulo;
    public override double Ancho => 860;
    public Documento Documento => documento;
    /// <summary>Dato grande a la izquierda: el vuelto que hay que entregar o el número de pedido.</summary>
    public string? Destacado { get; init; }
    public string? DestacadoMonto { get; init; }
    public string? Pedido { get; init; }
    public string TextoCerrar { get; init; } = "Cerrar";
    public string? Nota { get; init; }

    [RelayCommand]
    private Task Imprimir() => p.Intentar(() => { if (Impresora.Imprimir(documento, p.Ctx!.N.Ajustes)) p.Avisar("Enviado a la impresora."); });

    [RelayCommand]
    private Task GuardarPdf() => p.Intentar(() =>
    {
        if (Archivos.Guardar(nombreArchivo + ".pdf", "Documento PDF|*.pdf") is not { } ruta) return;
        Pdf.Guardar(ruta, documento);
        p.Avisar("PDF guardado.");
    });

    public override Task Aceptar() { Cerrar(true); return Task.CompletedTask; }
}

public sealed partial class CuadroEspera(Principal p) : Cuadro<Carrito>
{
    public override string Titulo => "Ventas en espera";
    public override double Ancho => 620;
    public ObservableCollection<VentaEnEspera> Ventas { get; } = [.. p.Ctx!.N.Ventas.EnEspera()];

    [RelayCommand]
    private Task Retomar(VentaEnEspera v) => Probar(() => Cerrar(p.Ctx!.N.Ventas.Retomar(v.Id)));

    [RelayCommand]
    private async Task Borrar(VentaEnEspera v)
    {
        if (!await p.Preguntar("¿Borrar esta venta en espera?", $"«{v.Nombre}» tiene productos por {Dinero.Formato(v.Carrito.Total)}. No se cobró, así que solo se descarta.", "Borrar", peligro: true)) return;
        p.Ctx!.N.Ventas.BorrarEnEspera(v.Id);
        Ventas.Remove(v);
    }

    public override Task Aceptar() => Ventas.Count == 1 ? Retomar(Ventas[0]) : Task.CompletedTask;
}

public sealed partial class LineaDevolver(LineaVenta linea) : ObservableObject
{
    public LineaVenta Linea => linea;
    public long Queda => linea.CantidadMil - linea.DevueltaMil;
    public string Vendido => $"Se llevó {Cantidades.Formato(linea.CantidadMil, linea.Unidad)}" + (linea.DevueltaMil > 0 ? $", ya devolvió {Cantidades.Formato(linea.DevueltaMil, linea.Unidad)}" : "");
    public string Abreviatura => Cantidades.Abreviatura(linea.Unidad);
    public bool Puede => Queda > 0;
    [ObservableProperty] public partial string Cantidad { get; set; } = "0";

    [RelayCommand] private void Todo() => Cantidad = Cantidades.Formato(Queda).Replace(".", "");
    [RelayCommand] private void Nada() => Cantidad = "0";

    public long Mil => Cantidades.Leer(Cantidad, linea.Unidad, out var mil) && mil <= Queda ? mil
        : throw new ReglaException($"Revisa cuánto devuelve de «{linea.Descripcion}»: puede ser hasta {Cantidades.Formato(Queda, linea.Unidad)}.");
}

public sealed partial class CuadroDevolucion : Cuadro<VentaDetalle>
{
    private readonly Principal _p;
    private readonly VentaDetalle _venta;
    private readonly string _clave = Guid.NewGuid().ToString("N");

    public CuadroDevolucion(Principal p, VentaDetalle venta, bool completa)
    {
        _p = p;
        _venta = venta;
        Completa = completa;
        Lineas = [.. venta.Lineas.Select(l => new LineaDevolver(l))];
        foreach (var l in Lineas) l.PropertyChanged += (_, _) => Recalcular();
        VuelveAlStock = !venta.Lineas.All(l => l.ProductoId is null);
        Recalcular();
    }

    public override string Titulo => Completa ? $"Anular la boleta N° {_venta.Numero}" : $"Devolver productos de la boleta N° {_venta.Numero}";
    public string TextoAceptar => Completa ? "Anular la venta" : "Devolver";
    public override double Ancho => 760;
    public bool Completa { get; }
    public ObservableCollection<LineaDevolver> Lineas { get; }
    public string[] Motivos { get; } = ["Error al marcar", MalEstado, "El cliente se arrepintió"];
    [ObservableProperty] public partial string Motivo { get; set; } = "";
    [ObservableProperty] public partial bool VuelveAlStock { get; set; }
    [ObservableProperty] public partial string Resumen { get; private set; } = "";
    private const string MalEstado = "Producto en mal estado";

    [RelayCommand]
    private void UsarMotivo(string motivo)
    {
        Motivo = motivo;
        if (motivo == MalEstado) VuelveAlStock = false; // lo malo no se vuelve a vender
    }

    private void Recalcular()
    {
        try
        {
            var pedido = Lineas.Where(l => l.Puede).Select(l => (l.Linea, Mil: Completa ? l.Queda : l.Mil)).Where(l => l.Mil > 0).ToList();
            var total = pedido.Sum(l => Devolucion.Monto(l.Linea.Total, l.Linea.CantidadMil, l.Linea.DevueltaMil, l.Mil));
            var todo = _venta.Lineas.All(l => l.DevueltaMil + pedido.Where(x => x.Linea.Id == l.Id).Sum(x => x.Mil) >= l.CantidadMil);
            var saldos = _venta.Pagos.Select(x => new SaldoMedio(x.Medio, x.Monto, _venta.Devoluciones.SelectMany(d => d.Medios).Where(m => m.Medio == x.Medio).Sum(m => m.Monto))).ToList();
            Resumen = total == 0 ? "Indica cuánto devuelve de cada producto."
                : string.Join(". ", Devolucion.Repartir(total, saldos, todo).Select(m => m.Medio switch
                {
                    MedioPago.Efectivo => $"Entrega {Dinero.Formato(m.Monto)} en efectivo",
                    MedioPago.Fiado => $"Se rebajan {Dinero.Formato(m.Monto)} de lo que debe",
                    MedioPago.Tarjeta => $"Devuelve {Dinero.Formato(m.Monto)} desde la máquina de tarjetas",
                    _ => $"Devuelve {Dinero.Formato(m.Monto)} por transferencia",
                })) + ".";
        }
        catch (ReglaException ex) { Resumen = ex.Message; }
    }

    public override Task Aceptar() => Probar(async () =>
    {
        if (string.IsNullOrWhiteSpace(Motivo)) throw new ReglaException("Escribe o elige el motivo.");
        var lineas = Completa ? null : Lineas.Where(l => l.Puede).Select(l => new DevolverLinea(l.Linea.Id, l.Mil)).ToList();
        var (motivo, stock, turno) = (Motivo, VuelveAlStock, _p.Ctx!.Turno?.Id);
        var (bien, venta) = await _p.Pedir(q => _p.Ctx!.N.Ventas.Devolver(q, _clave, _venta.Id, turno, motivo, stock, lineas));
        if (bien) Cerrar(venta!);
    });
}
