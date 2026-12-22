using System.Collections.ObjectModel;
using System.Windows.Controls;
using System.Windows.Input;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Dialogos;

/// <summary>Cuadro que aparece sobre la pantalla. Enter acepta y Escape vuelve, siempre.</summary>
public abstract partial class Cuadro : ObservableObject
{
    public Principal Al { get; set; } = null!;
    public virtual string Titulo => "";
    public virtual double Ancho => 520;
    [ObservableProperty] public partial string? Error { get; set; }

    [RelayCommand] public abstract void Cancelar();
    [RelayCommand] public abstract Task Aceptar();

    public virtual bool Tecla(KeyEventArgs e)
    {
        // Un botón con foco se activa con Enter como en cualquier programa; en el resto, Enter acepta el cuadro.
        if (e.Key != Key.Enter || Keyboard.FocusedElement is Button || Keyboard.FocusedElement is TextBox { AcceptsReturn: true }) return false;
        // Un cuadro sostenido con Enter apretado no debe aceptar el siguiente.
        if (!e.IsRepeat) AceptarCommand.Execute(null);
        return true;
    }

    /// <summary>Muestra una regla incumplida dentro del cuadro, sin cerrar ni perder lo escrito.</summary>
    protected async Task Probar(Func<Task> accion)
    {
        Error = null;
        try { await accion(); }
        catch (ReglaException ex) { Error = ex.Message; }
        catch (Exception ex) { await Al.MostrarError(ex); }
    }

    protected Task Probar(Action accion) => Probar(() => { accion(); return Task.CompletedTask; });
}

public abstract class Cuadro<T> : Cuadro
{
    private readonly TaskCompletionSource<T?> _fin = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public Task<T?> Espera => _fin.Task;
    protected void Cerrar(T valor) => _fin.TrySetResult(valor);
    public override void Cancelar() => _fin.TrySetResult(default);
}

public sealed class CuadroMensaje(string titulo, string texto, string si, string? no, bool peligro, bool cautela = false) : Cuadro<bool>
{
    public override string Titulo => titulo;
    public string Texto => texto;
    public string Si => si;
    public string? No => no;
    public bool Peligro => peligro;
    /// <summary>En lo delicado, Enter no confirma: parte marcado el botón de volver.</summary>
    public bool FocoEnSi => !((peligro || cautela) && no is not null);
    public bool FocoEnNo => !FocoEnSi;
    public override Task Aceptar() { Cerrar(true); return Task.CompletedTask; }
}

public sealed partial class CuadroTexto(string titulo, string etiqueta, string aceptar, bool obligatorio, params string[] sugerencias) : Cuadro<string>
{
    public override string Titulo => titulo;
    public string Etiqueta => etiqueta;
    public string TextoAceptar => aceptar;
    public string? Explicacion { get; init; }
    public string[] Sugerencias => sugerencias;
    [ObservableProperty] public partial string Texto { get; set; } = "";

    [RelayCommand] private void Usar(string sugerencia) => Texto = sugerencia;

    public override Task Aceptar()
    {
        if (obligatorio && string.IsNullOrWhiteSpace(Texto)) Error = $"Falta: {etiqueta.ToLowerInvariant()}.";
        else Cerrar(Texto.Trim());
        return Task.CompletedTask;
    }
}

public sealed record MontoIngresado(long Monto, string Motivo, MedioPago Medio);

/// <summary>Pide un monto con teclado grande y, si hace falta, un motivo o el medio de pago.</summary>
public sealed partial class CuadroMonto(string titulo, string etiqueta, string aceptar) : Cuadro<MontoIngresado>
{
    public override string Titulo => titulo;
    public override double Ancho => PideMotivo || PideMedio ? 760 : 480;
    public string Etiqueta => etiqueta;
    public string TextoAceptar => aceptar;
    public string? Explicacion { get; init; }
    public bool PideMotivo { get; init; }
    public bool PideMedio { get; init; }
    public bool AlLado => PideMotivo || PideMedio;
    public bool AceptaCero { get; init; }
    public string[] Motivos { get; init; } = [];
    [ObservableProperty] public partial string Monto { get; set; } = "";
    [ObservableProperty] public partial string Motivo { get; set; } = "";
    [ObservableProperty] public partial MedioPago Medio { get; set; } = MedioPago.Efectivo;

    [RelayCommand] private void UsarMotivo(string motivo) => Motivo = motivo;

    public override Task Aceptar()
    {
        if (!Dinero.Leer(Monto, out var pesos) || (pesos == 0 && !AceptaCero)) Error = "Escribe el monto en pesos, solo con números.";
        else if (PideMotivo && string.IsNullOrWhiteSpace(Motivo)) Error = "Escribe o elige el motivo.";
        else Cerrar(new MontoIngresado(pesos, Motivo.Trim(), Medio));
        return Task.CompletedTask;
    }
}

/// <summary>El dueño autoriza con su PIN una acción puntual.</summary>
public sealed partial class CuadroPin : Cuadro<Operador>, IPidePin
{
    private readonly Principal _p;
    private readonly Operador _quien;
    private readonly Permiso _permiso;

    public CuadroPin(Principal p, Operador quien, FaltaPermisoException falta)
    {
        _p = p;
        _quien = quien;
        _permiso = falta.Permiso;
        Explicacion = falta.Message;
        Duenos = [.. p.Ctx!.N.Usuarios.Listar().Where(u => u.Rol == Rol.Dueno)];
        Dueno = Duenos.FirstOrDefault();
    }

    public override string Titulo => "PIN del dueño";
    public override double Ancho => 420;
    public string Explicacion { get; }
    public IReadOnlyList<Usuario> Duenos { get; }
    public bool VariosDuenos => Duenos.Count > 1;
    [ObservableProperty] public partial Usuario? Dueno { get; set; }
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial bool Revisando { get; set; }

    public override async Task Aceptar()
    {
        if (Revisando || Dueno is null || Pin.Length == 0) return;
        Revisando = true;
        // Se vacía antes de revisar: lo que se escriba mientras tanto ya es del intento siguiente.
        var (pin, dueno) = (Pin, Dueno.Id);
        Pin = "";
        await Probar(async () => Cerrar(await Task.Run(() => _p.Ctx!.N.Usuarios.Autorizar(_quien, dueno, pin, _permiso))));
        Revisando = false;
    }
}

public sealed record CantidadElegida(long Mil, string Motivo);

/// <summary>Cantidad, peso o medida de un producto. También acepta «dos mil pesos de…».</summary>
public sealed partial class CuadroCantidad : Cuadro<CantidadElegida>
{
    private readonly bool _aceptaCero;

    public CuadroCantidad(string titulo, Producto producto, long? inicial = null, bool aceptaCero = false)
    {
        Titulo = titulo;
        Producto = producto;
        _aceptaCero = aceptaCero;
        Texto = inicial is { } i ? Cantidades.Formato(i).Replace(".", "") : "";
        Recalcular();
    }

    public override string Titulo { get; }
    public override double Ancho => PideMotivo ? 760 : 480;
    public Producto Producto { get; }
    public string TextoAceptar { get; init; } = "Agregar";
    public bool MuestraTotal { get; init; } = true;
    public bool PuedePorDinero => MuestraTotal && Producto.Unidad != Unidad.Unidad && Producto.Precio > 0;
    public bool PideMotivo { get; init; }
    public string[] Motivos { get; init; } = [];
    public string? Explicacion { get; init; }
    [ObservableProperty] public partial string Motivo { get; set; } = "";
    [ObservableProperty] public partial bool PorDinero { get; set; }
    [ObservableProperty] public partial string Texto { get; set; }
    [ObservableProperty] public partial string Resultado { get; private set; } = "";
    public string Etiqueta => PorDinero ? "¿Cuánta plata quiere llevar?" : Producto.Unidad switch
    {
        Unidad.Kilo => "Peso en kilos",
        Unidad.Metro => "Largo en metros",
        Unidad.Litro => "Litros",
        _ => "Cantidad",
    };
    public string TextoPorCantidad => Producto.Unidad switch { Unidad.Kilo => "Por peso", Unidad.Metro => "Por metros", _ => "Por litros" };
    public string Ejemplo => PorDinero ? "Por ejemplo 2000" : Producto.Unidad == Unidad.Unidad ? "" : Producto.Unidad == Unidad.Metro ? "Por ejemplo 2,5" : "Por ejemplo 0,350";
    public string PrecioTexto => $"{Dinero.Formato(Producto.Precio)} {(Producto.Unidad == Unidad.Unidad ? "cada uno" : $"el {Cantidades.Abreviatura(Producto.Unidad)}")}";

    partial void OnTextoChanged(string value) => Recalcular();
    partial void OnPorDineroChanged(bool value) { Texto = ""; OnPropertyChanged(nameof(Etiqueta)); OnPropertyChanged(nameof(Ejemplo)); }
    [RelayCommand] private void UsarMotivo(string motivo) => Motivo = motivo;

    private long? Leer()
    {
        if (PorDinero) return Dinero.Leer(Texto, out var pesos) ? Cantidades.PorDinero(pesos, Producto.Precio) : null;
        return Cantidades.Leer(Texto, Producto.Unidad, out var mil) ? mil : null;
    }

    private void Recalcular() => Resultado = MuestraTotal && Leer() is { } mil and > 0
        ? $"{Cantidades.Formato(mil, Producto.Unidad)} son {Dinero.Formato(Cantidades.Importe(Producto.Precio, mil))}" : "";

    public override Task Aceptar()
    {
        if (Leer() is not { } mil) Error = Producto.Unidad == Unidad.Unidad ? "Escribe un número entero, por ejemplo 3." : "Escribe un número, con coma si hace falta: 1,250.";
        else if (mil == 0 && !_aceptaCero) Error = "La cantidad no puede ser cero.";
        else if (mil > Cantidades.Maxima) Error = "Esa cantidad es demasiado grande.";
        else if (PideMotivo && string.IsNullOrWhiteSpace(Motivo)) Error = "Escribe o elige el motivo.";
        else Cerrar(new CantidadElegida(mil, Motivo.Trim()));
        return Task.CompletedTask;
    }
}

public sealed partial class OpcionAgregado(Agregado agregado, bool elegido) : ObservableObject
{
    public Agregado Agregado => agregado;
    public string Texto => agregado.Precio == 0 ? agregado.Nombre : $"{agregado.Nombre}  +{Dinero.Formato(agregado.Precio)}";
    [ObservableProperty] public partial bool Elegido { get; set; } = elegido;
}

/// <summary>Cambia una línea de la venta: cantidad, agregados, descuento y nota.</summary>
public sealed partial class CuadroLinea : Cuadro<LineaCarrito>
{
    private readonly LineaCarrito _linea;

    public CuadroLinea(LineaCarrito linea, IReadOnlyList<Agregado> agregados, bool nueva)
    {
        _linea = linea;
        Nueva = nueva;
        Agregados = [.. agregados.Select(a => new OpcionAgregado(a, linea.Agregados.Any(e => e.Id == a.Id)))];
        foreach (var a in Agregados) a.PropertyChanged += (_, _) => OnPropertyChanged(nameof(Total));
        Cantidad = Cantidades.Formato(linea.CantidadMil).Replace(".", "");
        Nota = linea.Nota ?? "";
        EnPesos = linea.Descuento.Tipo == TipoDescuento.Pesos;
        Descuento = linea.Descuento.Valor == 0 ? "" : linea.Descuento.Valor.ToString();
    }

    public override string Titulo => _linea.Descripcion;
    public override double Ancho => 620;
    public bool Nueva { get; }
    public string TextoAceptar => Nueva ? "Agregar" : "Guardar";
    public ObservableCollection<OpcionAgregado> Agregados { get; }
    public string EtiquetaCantidad => _linea.Unidad == Unidad.Unidad ? "Cantidad" : $"Cantidad en {Cantidades.Abreviatura(_linea.Unidad)}";
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Total))] public partial string Cantidad { get; set; }
    [ObservableProperty] public partial string Nota { get; set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Total))] public partial string Descuento { get; set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Total))] public partial bool EnPesos { get; set; }

    public string Total => Armar() is { } l ? Dinero.Formato(l.Total) : "";

    [RelayCommand]
    private void Sumar(string cuanto)
    {
        if (!Cantidades.Leer(Cantidad, _linea.Unidad, out var mil)) mil = 0;
        mil = Math.Clamp(mil + long.Parse(cuanto) * Cantidades.Una, _linea.Unidad == Unidad.Unidad ? Cantidades.Una : 1, Cantidades.Maxima);
        Cantidad = Cantidades.Formato(mil).Replace(".", "");
    }

    private LineaCarrito? Armar()
    {
        if (!Cantidades.Leer(Cantidad, _linea.Unidad, out var mil) || mil == 0) return null;
        long descuento = 0;
        if (Descuento.Trim().Length > 0 && (!Dinero.Leer(Descuento, out descuento) || (!EnPesos && descuento > 100))) return null;
        return new LineaCarrito
        {
            Id = _linea.Id, ProductoId = _linea.ProductoId, Descripcion = _linea.Descripcion, Unidad = _linea.Unidad, PrecioBase = _linea.PrecioBase, CantidadMil = mil,
            Agregados = [.. Agregados.Where(a => a.Elegido).Select(a => new AgregadoElegido(a.Agregado.Id, a.Agregado.Nombre, a.Agregado.Precio))],
            Descuento = descuento == 0 ? Dominio.Descuento.Ninguno : new(EnPesos ? TipoDescuento.Pesos : TipoDescuento.Porcentaje, descuento),
            Nota = string.IsNullOrWhiteSpace(Nota) ? null : Textos.Limpiar(Nota, 80),
        };
    }

    public override Task Aceptar()
    {
        if (Armar() is { } linea) Cerrar(linea);
        else Error = "Revisa la cantidad y el descuento.";
        return Task.CompletedTask;
    }
}

public sealed partial class CuadroDescuento(long subtotal, Descuento actual) : Cuadro<Descuento?>
{
    public override string Titulo => "Descuento a toda la venta";
    public override double Ancho => 480;
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Resultado))] public partial string Valor { get; set; } = actual.Valor == 0 ? "" : actual.Valor.ToString();
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Resultado))] public partial bool EnPesos { get; set; } = actual.Tipo == TipoDescuento.Pesos;
    public bool HabiaDescuento => actual.Valor > 0;

    private Descuento? Leer() => Dinero.Leer(Valor, out var n) && (EnPesos || n <= 100) ? new(EnPesos ? TipoDescuento.Pesos : TipoDescuento.Porcentaje, n) : null;
    public string Resultado => Leer() is { } d ? $"Descuenta {Dinero.Formato(d.Sobre(subtotal))}. Queda en {Dinero.Formato(subtotal - d.Sobre(subtotal))}." : "";

    [RelayCommand] private void Quitar() => Cerrar(Descuento.Ninguno);

    public override Task Aceptar()
    {
        if (Leer() is { } d) Cerrar(d.Valor == 0 ? Descuento.Ninguno : d);
        else Error = EnPesos ? "Escribe el descuento en pesos." : "Escribe un porcentaje entre 1 y 100.";
        return Task.CompletedTask;
    }
}

public sealed record VentaLibre(string Descripcion, long Precio);

public sealed partial class CuadroLibre : Cuadro<VentaLibre>
{
    public override string Titulo => "Producto sin registrar";
    public override double Ancho => 760;
    [ObservableProperty] public partial string Descripcion { get; set; } = "";
    [ObservableProperty] public partial string Monto { get; set; } = "";

    public override Task Aceptar()
    {
        if (!Dinero.Leer(Monto, out var pesos) || pesos == 0) Error = "Escribe el precio.";
        else Cerrar(new VentaLibre(string.IsNullOrWhiteSpace(Descripcion) ? "Varios" : Textos.Limpiar(Descripcion, 80), pesos));
        return Task.CompletedTask;
    }
}
