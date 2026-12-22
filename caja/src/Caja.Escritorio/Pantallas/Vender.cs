using System.Collections.ObjectModel;
using System.Windows.Input;
using System.Windows.Media.Imaging;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

public sealed record Filtro(string Nombre, long? CategoriaId, bool Favoritos)
{
    public override string ToString() => Nombre;
}

/// <summary>Un producto como fleje de góndola: nombre arriba y precio grande sobre el color de su categoría.</summary>
public sealed class Fleje(Producto producto, BitmapImage? foto, bool grande)
{
    public override string ToString() => Accesible;
    public Producto Producto => producto;
    public string Nombre => producto.Nombre;
    public string? Medida => producto.Medida;
    public string Precio => Dinero.Formato(producto.Precio);
    public string Por => producto.Unidad == Unidad.Unidad ? "" : $"/{Cantidades.Abreviatura(producto.Unidad)}";
    public string Color => producto.ColorCategoria ?? "#5B6B7C";
    public BitmapImage? Foto => foto;
    /// <summary>Botón grande sin foto: se pinta entero con el color de la categoría.</summary>
    public bool Pintado => grande && foto is null;
    public string? Quedan => !producto.ControlaStock || producto.StockMil > producto.MinimoMil ? null
        : producto.StockMil <= 0 ? "Sin stock" : $"Quedan {Cantidades.Formato(producto.StockMil)} {(producto.Unidad == Unidad.Unidad ? "" : Cantidades.Abreviatura(producto.Unidad))}".TrimEnd();
    public string Accesible => $"{producto.Nombre} {producto.Medida}".TrimEnd() + $", {Precio}{(Por.Length > 0 ? " por " + Cantidades.Abreviatura(producto.Unidad) : "")}";
}

public sealed class LineaVista(LineaCarrito linea)
{
    public override string ToString() => $"{Cantidad} {Descripcion}, {Total}";
    public LineaCarrito Linea => linea;
    public string Descripcion => linea.Descripcion;
    public string Cantidad => linea.Unidad == Unidad.Unidad ? Cantidades.Formato(linea.CantidadMil) : Cantidades.Formato(linea.CantidadMil, linea.Unidad);
    public string Precio => $"{Dinero.Formato(linea.PrecioUnitario)} {(linea.Unidad == Unidad.Unidad ? "c/u" : "el " + Cantidades.Abreviatura(linea.Unidad))}";
    public string Total => Dinero.Formato(linea.Total);
    public string Detalle => string.Join(", ", linea.Agregados.Select(a => a.Nombre).Append(linea.Nota).Append(linea.MontoDescuento > 0 ? $"descuento {Dinero.Formato(linea.MontoDescuento)}" : null).Where(t => !string.IsNullOrEmpty(t)));
    public bool PorUnidad => linea.Unidad == Unidad.Unidad;
}

public sealed partial class VenderVM : PantallaBase
{
    private readonly TrabajoVM _trabajo;
    private readonly Demora _borrador = new(700);
    private readonly Dictionary<long, BitmapImage?> _fotos = [];
    private Carrito _carrito = new();
    private long? _cotizacion;
    private long _caja;

    public VenderVM(Principal p, TrabajoVM trabajo) : base(p)
    {
        _trabajo = trabajo;
        _caja = C.Caja.Id;
        C.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName is nameof(Contexto.Turno)) OnPropertyChanged(nameof(CajaCerrada));
            if (e.PropertyName is nameof(Contexto.Caja) && ReferenceEquals(P.Vista, _trabajo)) CambiarCaja();
        };
        if (C.N.Ventas.Borrador(C.Caja.Id) is { } pendiente) Poner(pendiente, null);
    }

    /// <summary>
    /// La venta a medio hacer se va a la caja elegida. Si quedara también en la anterior, ahí volvería a aparecer
    /// como pendiente después de cobrada.
    /// </summary>
    private void CambiarCaja()
    {
        _borrador.Cancelar();
        try { C.N.Ventas.GuardarBorrador(_caja, null); }
        catch (Microsoft.Data.Sqlite.SqliteException ex) { Registro.Anotar(ex, "borrador"); }
        _caja = C.Caja.Id;
        if (Vacia && C.N.Ventas.Borrador(_caja) is { } pendiente) Poner(pendiente, null);
        else { Refrescar(null); _borrador.Ahora(); }
    }

    public override string Titulo => "Vender";
    public override string[] Ayuda =>
    [
        "Toca un producto para agregarlo. También puedes escribir su nombre o pasar el lector de código de barras.",
        "Si se vende por kilo o por metro, la app te pide el peso o la medida.",
        "Para cambiar la cantidad usa los botones + y −. Toca el nombre para hacer un descuento o quitar el producto.",
        "Si el cliente fue a buscar algo más, usa «En espera» y sigue atendiendo a otra persona.",
        "Cuando esté todo, toca «Cobrar». Con el teclado: Ctrl y Enter juntos.",
    ];

    public bool CajaCerrada => !C.CajaAbierta;
    public bool ConCotizar => C.Tiene(Capacidades.Cotizaciones);
    public bool BotonesGrandes => C.Tiene(Capacidades.BotonesGrandes);
    public double AnchoFleje => BotonesGrandes ? 190 : 158;
    public double AltoFleje => BotonesGrandes ? 124 : 112;

    [ObservableProperty] public partial string Texto { get; set; } = "";
    [ObservableProperty] public partial IReadOnlyList<Filtro> Filtros { get; private set; } = [];
    [ObservableProperty] public partial Filtro? Filtro { get; set; }
    [ObservableProperty] public partial IReadOnlyList<Fleje> Productos { get; private set; } = [];
    [ObservableProperty] public partial string? SinResultados { get; private set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(TextoEspera))] public partial int EnEspera { get; private set; }
    public string TextoEspera => EnEspera == 0 ? "En espera" : $"En espera ({EnEspera})";

    public ObservableCollection<LineaVista> Lineas { get; } = [];
    [ObservableProperty] public partial LineaVista? Ultima { get; private set; }
    public bool Vacia => _carrito.Vacio;
    public string Total => Dinero.Formato(_carrito.Total);
    public string Cuantos => _carrito.Lineas.Count switch { 0 => "Venta nueva", 1 => "1 producto", var n => $"{n} productos" };
    public string? TextoDescuento => _carrito.DescuentoTotal > 0 ? $"Descuento {Dinero.Formato(_carrito.DescuentoTotal)}" : null;
    public string? TextoEfectivo => Redondeo.Efectivo(_carrito.Total) != _carrito.Total ? $"En efectivo {Dinero.Formato(Redondeo.Efectivo(_carrito.Total))}" : null;
    public string? TextoCotizacion => _cotizacion is null ? null : "Precios de la cotización";

    public override void Activar()
    {
        var elegido = Filtro;
        var categorias = C.N.Catalogo.Categorias();
        Filtros = [new("Favoritos", null, true), new("Todo", null, false), .. categorias.Select(c => new Filtro(c.Nombre, c.Id, false))];
        _fotos.Clear();
        Filtro = Filtros.FirstOrDefault(f => f == elegido) ?? (C.N.Catalogo.Buscar(new(SoloFavoritos: true, Limite: 1)).Count > 0 ? Filtros[0] : Filtros[1]);
        Buscar();
        EnEspera = C.N.Ventas.EnEspera().Count;
        OnPropertyChanged(nameof(ConCotizar));
        OnPropertyChanged(nameof(BotonesGrandes));
        OnPropertyChanged(nameof(AnchoFleje));
        OnPropertyChanged(nameof(AltoFleje));
    }

    /// <summary>
    /// La lista espera a que la persona deje de teclear. El lector escribe trece teclas en un instante:
    /// buscar en cada una lo atrasaría en un computador lento.
    /// </summary>
    partial void OnTextoChanged(string value)
    {
        _porBuscar?.Stop();
        if (value.Length == 0) { Buscar(); return; }
        if (_porBuscar is null)
        {
            _porBuscar = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(140) };
            _porBuscar.Tick += (_, _) => Buscar();
        }
        _porBuscar.Start();
    }

    private System.Windows.Threading.DispatcherTimer? _porBuscar;
    partial void OnFiltroChanged(Filtro? value) { if (value is not null) Buscar(); }

    private void Buscar()
    {
        _porBuscar?.Stop();
        var hayTexto = Texto.Trim().Length > 0;
        var lista = C.N.Catalogo.Buscar(hayTexto ? new(Texto, Limite: 80) : new(CategoriaId: Filtro?.CategoriaId, SoloFavoritos: Filtro?.Favoritos == true, Limite: 200));
        Productos = [.. lista.Select(p => new Fleje(p, p.TieneFoto && BotonesGrandes ? Foto(p.Id) : null, BotonesGrandes))];
        SinResultados = lista.Count > 0 ? null : hayTexto ? $"No hay productos con «{Texto.Trim()}»." : "Todavía no hay productos aquí.";
    }

    private BitmapImage? Foto(long id)
    {
        if (!_fotos.TryGetValue(id, out var foto)) _fotos[id] = foto = Fotos.Abrir(C.N.Catalogo.Foto(id));
        return foto;
    }

    /// <summary>Enter en la búsqueda. El lector de código de barras escribe el código y termina con Enter.</summary>
    [RelayCommand]
    private async Task Buscado()
    {
        var texto = Texto.Trim();
        if (texto.Length == 0) return;
        if (C.N.Catalogo.PorCodigo(texto) is { } exacto) { Texto = ""; await Agregar(exacto); return; }
        if (_porBuscar?.IsEnabled == true) Buscar();
        if (Productos.Count == 1) { var unico = Productos[0].Producto; Texto = ""; await Agregar(unico); return; }
        if (texto.Length < 8 || !texto.All(char.IsAsciiDigit)) return;
        Texto = "";
        if (await P.Preguntar("No conozco este código", $"Ningún producto tiene el código {texto}. ¿Quieres crearlo ahora?", "Crear producto", cautela: true))
        {
            await P.Mostrar(new CuadroProducto(P, null, texto));
            Activar();
            if (C.N.Catalogo.PorCodigo(texto) is { } nuevo) await Agregar(nuevo);
        }
    }

    [RelayCommand]
    public async Task Agregar(Producto producto)
    {
        if (CajaCerrada) { await AbrirCaja(); if (CajaCerrada) return; }
        var linea = new LineaCarrito { ProductoId = producto.Id, Descripcion = producto.Medida is null ? producto.Nombre : $"{producto.Nombre} {producto.Medida}", Unidad = producto.Unidad, PrecioBase = producto.Precio };
        if (producto.TieneAgregados && C.Tiene(Capacidades.Agregados))
        {
            if (await P.Mostrar(new CuadroLinea(linea, C.N.Catalogo.Agregados(producto.Id), true)) is not { } con) return;
            linea = con;
        }
        else if (producto.Unidad != Unidad.Unidad)
        {
            if (await P.Mostrar(new CuadroCantidad(producto.Nombre, producto)) is not { } cantidad) return;
            linea.CantidadMil = cantidad.Mil;
        }
        await P.Intentar(() => _carrito.Agregar(linea));
        Texto = "";
        Refrescar(linea.ProductoId);
    }

    [RelayCommand]
    private async Task Libre()
    {
        if (CajaCerrada) { await AbrirCaja(); if (CajaCerrada) return; }
        if (await P.Mostrar(new CuadroLibre()) is not { } v) return;
        await P.Intentar(() => _carrito.Agregar(new LineaCarrito { Descripcion = v.Descripcion, PrecioBase = v.Precio }));
        Refrescar(null);
    }

    [RelayCommand] private void Mas(LineaVista l) { l.Linea.CantidadMil = Math.Min(l.Linea.CantidadMil + Cantidades.Una, Cantidades.Maxima); Refrescar(l.Linea.ProductoId); }

    [RelayCommand]
    private void Menos(LineaVista l)
    {
        if (l.Linea.CantidadMil <= Cantidades.Una) { Quitar(l); return; }
        l.Linea.CantidadMil -= Cantidades.Una;
        Refrescar(l.Linea.ProductoId);
    }

    [RelayCommand]
    private void Quitar(LineaVista l)
    {
        _carrito.Lineas.Remove(l.Linea);
        Refrescar(null);
        P.Avisar($"Quitaste {l.Descripcion}.");
    }

    [RelayCommand]
    private async Task Editar(LineaVista l)
    {
        var agregados = l.Linea.ProductoId is { } id && C.Tiene(Capacidades.Agregados) ? C.N.Catalogo.Agregados(id) : [];
        if (await P.Mostrar(new CuadroLinea(l.Linea, agregados, false)) is not { } nueva) return;
        var i = _carrito.Lineas.IndexOf(l.Linea);
        if (i >= 0) _carrito.Lineas[i] = nueva;
        Refrescar(null);
    }

    [RelayCommand]
    private async Task Descontar()
    {
        if (Vacia) return;
        if (await P.Mostrar(new CuadroDescuento(_carrito.Lineas.Sum(l => l.Total), _carrito.Descuento)) is { } d) { _carrito.Descuento = d; Refrescar(null); }
    }

    [RelayCommand]
    private async Task Vaciar()
    {
        if (Vacia || !await P.Preguntar("¿Descartar esta venta?", $"Se quitan todos los productos ({Total}). No se ha cobrado nada.", "Descartar", peligro: true)) return;
        Poner(new Carrito(), null);
    }

    [RelayCommand]
    private async Task Esperar()
    {
        if (Vacia)
        {
            if (EnEspera == 0) { P.Avisar("No hay ventas en espera."); return; }
            if (await P.Mostrar(new CuadroEspera(P)) is { } c) Poner(c, null);
        }
        else
        {
            if (await P.Mostrar(new CuadroTexto("Dejar en espera", "Un nombre para reconocerla", "Dejar en espera", false) { Explicacion = "Por ejemplo «señora de chaqueta roja». Puedes dejarlo vacío." }) is not { } nombre) return;
            var carrito = _carrito;
            if (await P.Hacer(q => C.N.Ventas.DejarEnEspera(q, nombre, carrito))) { Poner(new Carrito(), null); P.Avisar("Venta en espera. Puedes atender a otra persona."); }
        }
        EnEspera = C.N.Ventas.EnEspera().Count;
    }

    [RelayCommand]
    private async Task Cotizar()
    {
        if (Vacia) return;
        if (await P.Mostrar(new CuadroTexto("Guardar como cotización", "Nombre del cliente", "Guardar cotización", false) { Explicacion = "Mantiene estos precios por 15 días." }) is not { } cliente) return;
        var carrito = _carrito;
        var (bien, cotizacion) = await P.Pedir(q => C.N.Ventas.Cotizar(q, cliente, carrito));
        if (!bien) return;
        Poner(new Carrito(), null);
        await P.Mostrar(new CuadroPapel(P, $"Cotización N° {cotizacion!.Numero}", Papeles.DeCotizacion(C.Negocio, cotizacion, C.N.Ajustes.Ancho()), $"Cotizacion {cotizacion.Numero}"));
    }

    [RelayCommand]
    public async Task AbrirCaja()
    {
        var fondo = await P.Mostrar(new CuadroMonto("Abrir la caja", "¿Con cuánto efectivo partes?", "Abrir la caja") { AceptaCero = true, Explicacion = "Cuenta los billetes y monedas que hay para dar vuelto." });
        if (fondo is null) return;
        if (await P.Hacer(q => C.N.Turnos.Abrir(q, C.Caja.Id, fondo.Monto))) { C.LeerTurno(); P.Avisar($"Caja abierta con {Dinero.Formato(fondo.Monto)}."); }
    }

    [RelayCommand]
    private async Task Cobrar()
    {
        if (Vacia) { P.Avisar("Agrega al menos un producto antes de cobrar.", TipoAviso.Atencion); return; }
        if (CajaCerrada) { await AbrirCaja(); if (CajaCerrada) return; }
        _borrador.Ahora(); // si quedara pendiente, volvería a guardar el carrito después de cobrarlo
        if (await P.Mostrar(new CuadroCobro(P, _carrito, _cotizacion)) is not { } venta) return;
        Poner(new Carrito(), null);
        Buscar();
        await MostrarBoleta(P, venta, recienCobrada: true);
    }

    public static async Task MostrarBoleta(Principal p, VentaDetalle venta, bool recienCobrada)
    {
        var c = p.Ctx!;
        var boleta = c.N.Emisor.Emitir(c.Negocio, venta, c.N.Ajustes.Ancho());
        if (recienCobrada && c.N.Ajustes.Si(ServicioAjustes.ImprimirSiempre) && c.N.Ajustes.Obtener(ServicioAjustes.Impresora) is { Length: > 0 })
            await p.Intentar(() => Impresion.Impresora.Imprimir(boleta.Documento, c.N.Ajustes));
        var vuelto = venta.Pagos.FirstOrDefault(x => x.Medio == MedioPago.Efectivo)?.Vuelto ?? 0;
        await p.Mostrar(new CuadroPapel(p, recienCobrada ? "Venta lista" : $"Boleta N° {venta.Numero}", boleta.Documento, boleta.Identificador)
        {
            Destacado = !recienCobrada ? null : vuelto > 0 ? "Entrega de vuelto" : "Total cobrado",
            DestacadoMonto = !recienCobrada ? null : Dinero.Formato(vuelto > 0 ? vuelto : venta.Total + venta.Ajuste), // en efectivo, lo que de verdad se recibió
            Pedido = recienCobrada && venta.NumeroPedido is { } n ? $"Pedido {n}" : null,
            TextoCerrar = recienCobrada ? "Siguiente venta" : "Cerrar",
            Nota = "Esta boleta es una simulación. Si tu negocio debe dar boleta, emítela aparte.",
        });
    }

    public void Cargar(Carrito carrito, long? cotizacion) => Poner(carrito, cotizacion);

    private void Poner(Carrito carrito, long? cotizacion)
    {
        _carrito = carrito;
        _cotizacion = cotizacion;
        Refrescar(null);
    }

    private void Refrescar(long? ultimo)
    {
        if (_carrito.Vacio) _cotizacion = null; // lo que se venda después ya no es esa cotización
        Lineas.Clear();
        foreach (var l in _carrito.Lineas) Lineas.Add(new LineaVista(l));
        Ultima = ultimo is null ? Lineas.LastOrDefault() : Lineas.LastOrDefault(l => l.Linea.ProductoId == ultimo);
        foreach (var n in new[] { nameof(Vacia), nameof(Total), nameof(Cuantos), nameof(TextoDescuento), nameof(TextoEfectivo), nameof(TextoCotizacion) }) OnPropertyChanged(n);
        var (ventas, caja, copia) = (C.N.Ventas, C.Caja.Id, _cotizacion is null ? _carrito : null);
        _borrador.Pedir(() =>
        {
            try { ventas.GuardarBorrador(caja, copia); }
            catch (Exception ex) when (ex is Microsoft.Data.Sqlite.SqliteException or ObjectDisposedException) { Registro.Anotar(ex, "borrador"); }
        });
    }

    public override bool Tecla(KeyEventArgs e)
    {
        var control = e.KeyboardDevice.Modifiers == ModifierKeys.Control;
        switch (e.Key)
        {
            // Enter solo es del buscador y del lector. Con Ctrl, cobra; dejarlo apretado no repite.
            case Key.Enter when control: if (!e.IsRepeat) CobrarCommand.Execute(null); return true;
            case Key.Enter when Keyboard.FocusedElement is System.Windows.Controls.TextBox: BuscadoCommand.Execute(null); return true;
            case Key.Escape when Texto.Length > 0: Texto = ""; return true;
            case Key.E when control: EsperarCommand.Execute(null); return true;
            case Key.D when control: DescontarCommand.Execute(null); return true;
            case Key.O when control: LibreCommand.Execute(null); return true;
            case Key.Delete when Lineas.Count > 0 && Texto.Length == 0: Quitar(Lineas[^1]); return true;
            default: return false;
        }
    }
}
