using System.Collections.ObjectModel;
using System.Windows.Input;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

public enum VistaProductos { Lista, Compra, Vencen, Movimientos, Agregados }

public sealed class ProductoVista(Producto p)
{
    public override string ToString() => $"{Nombre}, {Precio}, stock {Stock}";
    public Producto Producto => p;
    public string Nombre => p.Medida is null ? p.Nombre : $"{p.Nombre} {p.Medida}";
    public string Detalle => string.Join(", ", new[] { p.Categoria, p.CodigoBarras }.Where(t => !string.IsNullOrEmpty(t)));
    public string Precio => Dinero.Formato(p.Precio) + (p.Unidad == Unidad.Unidad ? "" : $" el {Cantidades.Abreviatura(p.Unidad)}");
    public string Stock => p.EsCombo ? "Combo" : !p.ControlaStock ? "Sin control" : Cantidades.Formato(p.StockMil, p.Unidad);
    public bool Bajo => p.BajoMinimo && !p.EsCombo;
    public string Color => p.ColorCategoria ?? "#5B6B7C";
}

public sealed partial class LineaCompraVista(Producto p, bool veCosto) : ObservableObject
{
    public Producto Producto => p;
    public string Nombre => p.Medida is null ? p.Nombre : $"{p.Nombre} {p.Medida}";
    public string Abreviatura => Cantidades.Abreviatura(p.Unidad);
    [ObservableProperty] public partial string Cantidad { get; set; } = "";
    [ObservableProperty] public partial string Costo { get; set; } = veCosto && p.Costo > 0 ? p.Costo.ToString() : "";
    [ObservableProperty] public partial DateTime? Vence { get; set; }
}

public sealed class VencimientoVista(Vencimiento v)
{
    public override string ToString() => $"{Producto}, {Queda}, {Cuando}";
    public Vencimiento Vencimiento => v;
    public string Producto => v.Producto;
    public string Queda => $"Quedan {Cantidades.Formato(v.RestanteMil, v.Unidad)}";
    private int Dias => v.Vence.DayNumber - DateOnly.FromDateTime(DateTime.Now).DayNumber;
    public string Cuando => Dias switch { < -1 => $"Venció hace {-Dias} días", -1 => "Venció ayer", 0 => "Vence hoy", 1 => "Vence mañana", _ => $"Vence en {Dias} días" };
    public string Fecha => $"{v.Vence:d 'de' MMMM yyyy}";
    public bool Urgente => Dias <= 0;
}

public sealed class MovimientoStockVista(MovimientoStock m)
{
    public override string ToString() => $"{Fecha}, {Producto}, {Detalle}, {Cambio}";
    public string Fecha => $"{m.Fecha:d MMM, HH:mm}";
    public string Producto => m.Producto;
    public string Detalle => (m.Tipo switch
    {
        TipoMovimientoStock.Inicial => "Stock inicial", TipoMovimientoStock.Devolucion => "Devolución", TipoMovimientoStock.Compra => "Compra",
        TipoMovimientoStock.Ajuste => "Corrección", TipoMovimientoStock.Merma => "Merma", TipoMovimientoStock.Importacion => "Importación", _ => "Venta",
    }) + (string.IsNullOrEmpty(m.Motivo) ? "" : m.Tipo == TipoMovimientoStock.Compra ? $" {m.Motivo}" : $": {m.Motivo}") + $", {m.Usuario}";
    public string Cambio => m.CantidadMil < 0 ? $"−{Cantidades.Formato(-m.CantidadMil, m.Unidad)}" : $"+{Cantidades.Formato(m.CantidadMil, m.Unidad)}";
    public string Saldo => $"quedan {Cantidades.Formato(m.SaldoMil, m.Unidad)}";
}

public sealed partial class ProductosVM(Principal p) : PantallaBase(p)
{
    private readonly Demora _demora = new(200);
    private string _claveCompra = Guid.NewGuid().ToString("N");
    private const int DiasAviso = 30;

    public override string Titulo => "Productos";
    public override string[] Ayuda => Vista switch
    {
        VistaProductos.Compra =>
        [
            "Cuando llegue mercadería, agrega aquí cada producto con su cantidad y lo que te costó.",
            "Al guardar se suma sola al stock y queda anotado el costo nuevo.",
            "Si el producto vence, anota la fecha: la app te avisa antes.",
        ],
        VistaProductos.Vencen => ["Aquí aparece lo que vence en los próximos 30 días.", "Si ya no se puede vender, toca «Dar de baja» y se descuenta del stock como merma."],
        VistaProductos.Movimientos => ["Aquí queda cada entrada y salida de stock, con su motivo y quién la hizo.", "No se puede borrar: sirve para saber qué pasó cuando algo no cuadra."],
        _ =>
        [
            "Toca un producto para cambiar su precio, corregir su stock o marcarlo como favorito.",
            "Los favoritos aparecen primero en «Vender».",
            "Si contaste la mercadería y no calza, usa «Corregir stock» y escribe cuánto hay de verdad.",
            "¿Tienes una lista en Excel? Usa «Importar». Antes de guardar, la app te muestra qué va a cambiar.",
        ],
    };

    [ObservableProperty] public partial VistaProductos Vista { get; set; }
    public bool VeVencen => C.Tiene(Capacidades.Vencimientos);
    public bool VeMerma => C.Tiene(Capacidades.Merma) || C.Tiene(Capacidades.Vencimientos);
    public bool VeAgregados => C.Tiene(Capacidades.Agregados);

    // Lista
    [ObservableProperty] public partial string Texto { get; set; } = "";
    [ObservableProperty] public partial bool SoloBajos { get; set; }
    [ObservableProperty] public partial IReadOnlyList<ProductoVista> Lista { get; private set; } = [];
    [ObservableProperty, NotifyPropertyChangedFor(nameof(TextoFavorito), nameof(PuedeStock))] public partial ProductoVista? Elegido { get; set; }
    [ObservableProperty] public partial string Cuantos { get; private set; } = "";
    public string TextoFavorito => Elegido?.Producto.Favorito == true ? "Quitar de favoritos" : "Poner en favoritos";
    public bool PuedeStock => Elegido is { Producto: { ControlaStock: true, EsCombo: false } };

    // Compra
    public ObservableCollection<LineaCompraVista> Compra { get; } = [];
    [ObservableProperty] public partial string Proveedor { get; set; } = "";
    [ObservableProperty] public partial string DocumentoCompra { get; set; } = "";
    [ObservableProperty] public partial IReadOnlyList<string> Proveedores { get; private set; } = [];

    [ObservableProperty] public partial IReadOnlyList<VencimientoVista> Vencen { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<MovimientoStockVista> Movimientos { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<Agregado> Agregados { get; private set; } = [];

    partial void OnVistaChanged(VistaProductos value) => Activar();
    partial void OnTextoChanged(string value) => _demora.Pedir(Listar);
    partial void OnSoloBajosChanged(bool value) => Listar();

    public override void Activar()
    {
        OnPropertyChanged(nameof(VeVencen));
        OnPropertyChanged(nameof(VeMerma));
        OnPropertyChanged(nameof(VeAgregados));
        switch (Vista)
        {
            case VistaProductos.Compra: Proveedores = [.. C.N.Inventario.Proveedores().Select(x => x.Nombre)]; break;
            case VistaProductos.Vencen: Vencen = [.. C.N.Inventario.Vencimientos(DiasAviso).Select(v => new VencimientoVista(v))]; break;
            case VistaProductos.Movimientos: Movimientos = [.. C.N.Inventario.Movimientos().Select(m => new MovimientoStockVista(m))]; break;
            case VistaProductos.Agregados: Agregados = C.N.Catalogo.Agregados(); break;
            default: Listar(); break;
        }
    }

    private void Listar()
    {
        var antes = Elegido?.Producto.Id;
        Lista = [.. C.N.Catalogo.Buscar(new(Texto, SoloBajoMinimo: SoloBajos, Limite: 300)).Select(x => new ProductoVista(x))];
        Elegido = Lista.FirstOrDefault(x => x.Producto.Id == antes) ?? Lista.FirstOrDefault();
        var total = C.N.Catalogo.Contar();
        Cuantos = Lista.Count < 300 ? $"{Lista.Count:#,0} de {total:#,0} productos" : $"Se muestran 300 de {total:#,0}. Escribe para buscar.";
    }

    [RelayCommand] private async Task Nuevo() { if (await P.Mostrar(new CuadroProducto(P, null))) { Listar(); P.Avisar("Producto guardado."); } }
    [RelayCommand] private async Task Editar() { if (Elegido is { } e && await P.Mostrar(new CuadroProducto(P, e.Producto))) { Listar(); P.Avisar("Cambios guardados."); } }

    [RelayCommand]
    private async Task Favorito()
    {
        if (Elegido is not { } e) return;
        if (await P.Hacer(q => C.N.Catalogo.MarcarFavorito(q, e.Producto.Id, !e.Producto.Favorito))) Listar();
    }

    [RelayCommand]
    private async Task Quitar()
    {
        if (Elegido is not { } e) return;
        if (!await P.Preguntar($"¿Quitar {e.Nombre}?", "Deja de aparecer para vender. Las boletas donde ya salió no cambian.", "Quitar", peligro: true)) return;
        if (await P.Hacer(q => C.N.Catalogo.Quitar(q, e.Producto.Id))) { Listar(); P.Avisar("Producto quitado."); }
    }

    [RelayCommand]
    private async Task Corregir()
    {
        if (Elegido is not { } e || !PuedeStock) return;
        var r = await P.Mostrar(new CuadroCantidad($"Corregir stock de {e.Nombre}", e.Producto, aceptaCero: true)
        { TextoAceptar = "Guardar stock", MuestraTotal = false, PideMotivo = true, Motivos = ["Conteo", "Error al anotar", "Robo o pérdida"], Explicacion = $"La app dice que hay {e.Stock}. Escribe cuánto hay de verdad." });
        if (r is not null && await P.Hacer(q => C.N.Inventario.Ajustar(q, e.Producto.Id, r.Mil, r.Motivo))) { Listar(); P.Avisar("Stock corregido."); }
    }

    [RelayCommand]
    private async Task Merma()
    {
        if (Elegido is not { } e || !PuedeStock) return;
        var r = await P.Mostrar(new CuadroCantidad($"Merma de {e.Nombre}", e.Producto)
        { TextoAceptar = "Descontar", MuestraTotal = false, PideMotivo = true, Motivos = ["Se echó a perder", "Se rompió", "Venció"], Explicacion = $"Hay {e.Stock}. Escribe cuánto se perdió." });
        if (r is not null && await P.Hacer(q => C.N.Inventario.Merma(q, e.Producto.Id, r.Mil, r.Motivo))) { Listar(); P.Avisar("Merma anotada."); }
    }

    [RelayCommand]
    private async Task Exportar()
    {
        var (bien, hoja) = await P.Pedir(q => C.N.Importacion.Exportar(q));
        if (bien) await Guardar(hoja!, $"Productos {DateTime.Now:yyyy-MM-dd}");
    }

    [RelayCommand] private Task Plantilla() => Guardar(ServicioImportacion.Plantilla(), "Plantilla de productos");

    private Task Guardar(Hoja hoja, string nombre) => P.Intentar(() =>
    {
        if (Archivos.Guardar(nombre + ".xlsx", "Excel|*.xlsx|Texto separado por punto y coma|*.csv") is not { } ruta) return;
        Planillas.Guardar(ruta, hoja);
        P.Avisar("Archivo guardado.");
    });

    [RelayCommand]
    private async Task Importar()
    {
        if (Archivos.Abrir("Excel o CSV|*.xlsx;*.csv", "Importar productos") is not { } ruta) return;
        var (bien, plan) = await P.Pedir(_ => C.N.Importacion.Preparar(ruta));
        if (bien && await P.Mostrar(new CuadroImportacion(P, plan!))) { Listar(); P.Avisar($"Lista importada. Nuevos: {plan!.Nuevos}. Actualizados: {plan.Actualizados}."); }
    }

    // ---------- Compra ----------

    [RelayCommand]
    private async Task AgregarCompra()
    {
        if (await P.Mostrar(new CuadroElegirProducto(P)) is not { } x) return;
        if (Compra.All(l => l.Producto.Id != x.Id)) Compra.Add(new LineaCompraVista(x, C.EsDueno));
    }

    [RelayCommand] private void QuitarCompra(LineaCompraVista l) => Compra.Remove(l);
    [RelayCommand] private void UsarProveedor(string nombre) => Proveedor = nombre;

    [RelayCommand]
    private async Task GuardarCompra()
    {
        List<LineaCompra> lineas = [];
        foreach (var l in Compra)
        {
            if (!Cantidades.Leer(l.Cantidad, l.Producto.Unidad, out var mil) || mil == 0) { await P.Informar("Falta un dato", $"Escribe cuánto llegó de «{l.Nombre}»."); return; }
            if (!Dinero.Leer(l.Costo, out var costo)) { await P.Informar("Falta un dato", $"Escribe cuánto costó cada uno de «{l.Nombre}»."); return; }
            lineas.Add(new(l.Producto.Id, mil, costo, l.Vence is { } v ? DateOnly.FromDateTime(v) : null));
        }
        if (lineas.Count == 0) { P.Avisar("Agrega al menos un producto.", TipoAviso.Atencion); return; }
        var (clave, proveedor, documento) = (_claveCompra, Proveedor, DocumentoCompra);
        if (!await P.Hacer(q => C.N.Inventario.Comprar(q, clave, proveedor, documento, lineas))) return;
        _claveCompra = Guid.NewGuid().ToString("N");
        Compra.Clear();
        (Proveedor, DocumentoCompra) = ("", "");
        P.Avisar("Compra guardada. El stock ya está sumado.");
        Activar();
    }

    // ---------- Vencimientos y agregados ----------

    [RelayCommand]
    private async Task DarDeBaja(VencimientoVista v)
    {
        if (!await P.Preguntar($"¿Dar de baja {v.Producto}?", $"Se descuentan {Cantidades.Formato(v.Vencimiento.RestanteMil, v.Vencimiento.Unidad)} del stock como merma.", "Dar de baja", peligro: true)) return;
        if (await P.Hacer(q => C.N.Inventario.Merma(q, v.Vencimiento.ProductoId, v.Vencimiento.RestanteMil, "Venció", v.Vencimiento.LoteId))) { Activar(); P.Avisar("Descontado del stock."); }
    }

    [RelayCommand] private async Task EditarAgregado(Agregado? a) { if (await P.Mostrar(new CuadroAgregado(P, a))) Activar(); }

    [RelayCommand]
    private async Task QuitarAgregado(Agregado a)
    {
        if (await P.Preguntar($"¿Quitar «{a.Nombre}»?", "Deja de ofrecerse al vender.", "Quitar", peligro: true) && await P.Hacer(q => C.N.Catalogo.QuitarAgregado(q, a.Id))) Activar();
    }

    public override bool Tecla(KeyEventArgs e)
    {
        if (e.Key != Key.Enter || Vista != VistaProductos.Lista || Keyboard.FocusedElement is not System.Windows.Controls.TextBox) return false;
        _demora.Ahora();
        return true;
    }
}
