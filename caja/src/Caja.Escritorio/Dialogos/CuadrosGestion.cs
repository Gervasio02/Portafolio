using System.Collections.ObjectModel;
using System.Windows.Media.Imaging;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Dialogos;

public sealed partial class CuadroCliente(Principal p, Cliente? cliente, string nombre = "") : Cuadro<long>
{
    public override string Titulo => cliente is null ? "Cliente nuevo" : "Datos del cliente";
    [ObservableProperty] public partial string Nombre { get; set; } = cliente?.Nombre ?? nombre;
    [ObservableProperty] public partial string Contacto { get; set; } = cliente?.Contacto ?? "";
    [ObservableProperty] public partial string Limite { get; set; } = cliente?.Limite?.ToString() ?? "";
    public string PistaLimite { get; } = $"El general: {Dinero.Formato(long.Parse(p.Ctx!.N.Ajustes.Obtener(ServicioAjustes.LimiteFiado)!))}";

    public override Task Aceptar() => Probar(async () =>
    {
        long? limite = null;
        if (Limite.Trim().Length > 0) limite = Dinero.Leer(Limite, out var l) ? l : throw new ReglaException("Escribe el límite en pesos, o déjalo vacío.");
        Textos.Exigir(Nombre, 60, "Escribe el nombre del cliente.");
        var (n, c) = (Nombre, Contacto);
        var (bien, id) = await p.Pedir(q => p.Ctx!.N.Clientes.Guardar(q, cliente?.Id, n, c, limite));
        if (bien) Cerrar(id);
    });
}

public sealed partial class CuadroElegirProducto : Cuadro<Producto>
{
    private readonly Principal _p;
    public CuadroElegirProducto(Principal p) { _p = p; Buscar(); }
    public override string Titulo => "Elegir producto";
    public override double Ancho => 620;
    [ObservableProperty] public partial string Texto { get; set; } = "";
    [ObservableProperty] public partial Producto? Elegido { get; set; }
    public ObservableCollection<Producto> Productos { get; } = [];
    partial void OnTextoChanged(string value) => Buscar();

    private void Buscar()
    {
        Productos.Clear();
        foreach (var x in _p.Ctx!.N.Catalogo.Buscar(new FiltroProductos(Texto, Limite: 60)).Where(x => !x.EsCombo)) Productos.Add(x);
        Elegido = Productos.FirstOrDefault();
    }

    [RelayCommand] private void Tomar(Producto producto) => Cerrar(producto);
    public override Task Aceptar() { if (Elegido is { } e) Cerrar(e); return Task.CompletedTask; }
}

public sealed partial class ParteCombo(ItemCombo item) : ObservableObject
{
    public long ProductoId => item.ProductoId;
    public string Nombre => item.Nombre;
    [ObservableProperty] public partial string Cantidad { get; set; } = Cantidades.Formato(item.CantidadMil).Replace(".", "");
}

public sealed partial class CuadroProducto : Cuadro<bool>
{
    private readonly Principal _p;
    private readonly Producto? _producto;
    private byte[]? _foto;
    private bool _cambioFoto;

    public CuadroProducto(Principal p, Producto? producto, string codigo = "")
    {
        _p = p;
        _producto = producto;
        var c = p.Ctx!;
        Categorias = [.. c.N.Catalogo.Categorias().Select(x => x.Nombre)];
        Nombre = producto?.Nombre ?? "";
        Codigo = producto?.CodigoBarras ?? codigo;
        Categoria = producto?.Categoria ?? "";
        Unidad = producto?.Unidad ?? Unidad.Unidad;
        Precio = producto?.Precio.ToString() ?? "";
        Costo = VeCosto && producto is { Costo: > 0 } ? producto.Costo.ToString() : "";
        Medida = producto?.Medida ?? "";
        ControlaStock = producto?.ControlaStock ?? true;
        Minimo = producto is { MinimoMil: > 0 } ? Cantidades.Formato(producto.MinimoMil).Replace(".", "") : "";
        Favorito = producto?.Favorito ?? false;
        var puestos = producto is null ? [] : c.N.Catalogo.Agregados(producto.Id).Select(a => a.Id).ToHashSet();
        Agregados = [.. c.N.Catalogo.Agregados().Select(a => new OpcionAgregado(a, puestos.Contains(a.Id)))];
        Partes = producto is { EsCombo: true } ? [.. c.N.Catalogo.Combo(producto.Id).Select(i => new ParteCombo(i))] : [];
        if (producto is { TieneFoto: true }) Foto = Fotos.Abrir(c.N.Catalogo.Foto(producto.Id));
    }

    public override string Titulo => EsNuevo ? "Producto nuevo" : "Editar producto";
    public override double Ancho => 860;
    public bool EsNuevo => _producto is null;
    /// <summary>Quien no es dueño puede proponer un cambio, pero no ve el costo ni la ganancia.</summary>
    public bool VeCosto => _p.Ctx!.EsDueno;
    public bool VeMedida => _p.Ctx!.Tiene(Capacidades.Medidas);
    public bool VeCodigo => _p.Ctx!.Tiene(Capacidades.CodigoBarras);
    public bool VeUnidad => _p.Ctx!.Tiene(Capacidades.PesoYMedida);
    public bool VeAgregados => _p.Ctx!.Tiene(Capacidades.Agregados);
    public IReadOnlyList<string> Categorias { get; }
    public ObservableCollection<OpcionAgregado> Agregados { get; }
    public ObservableCollection<ParteCombo> Partes { get; }
    [ObservableProperty] public partial string Nombre { get; set; }
    [ObservableProperty] public partial string Codigo { get; set; }
    [ObservableProperty] public partial string Categoria { get; set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(EtiquetaPrecio))] public partial Unidad Unidad { get; set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Margen))] public partial string Precio { get; set; }
    [ObservableProperty, NotifyPropertyChangedFor(nameof(Margen))] public partial string Costo { get; set; }
    [ObservableProperty] public partial string Medida { get; set; }
    [ObservableProperty] public partial bool ControlaStock { get; set; }
    [ObservableProperty] public partial string Stock { get; set; } = "";
    [ObservableProperty] public partial string Minimo { get; set; }
    [ObservableProperty] public partial bool Favorito { get; set; }
    [ObservableProperty] public partial BitmapImage? Foto { get; set; }

    public string EtiquetaPrecio => Unidad switch { Unidad.Kilo => "Precio por kilo", Unidad.Metro => "Precio por metro", Unidad.Litro => "Precio por litro", _ => "Precio de venta" };
    public string Margen => Dinero.Leer(Precio, out var precio) && Dinero.Leer(Costo, out var costo) && precio > 0 && costo > 0
        ? precio >= costo ? $"Ganas {Dinero.Formato(Iva.Desglosar(precio).Neto - Iva.Desglosar(costo).Neto)} por cada {Una}, sin contar el IVA." : "Ojo: el costo es mayor que el precio."
        : "";
    private string Una => Unidad switch { Unidad.Kilo => "kilo", Unidad.Metro => "metro", Unidad.Litro => "litro", _ => "unidad" };

    [RelayCommand] private void UsarCategoria(string nombre) => Categoria = nombre;

    [RelayCommand]
    private Task ElegirFoto() => Probar(() =>
    {
        if (Archivos.Abrir("Fotos|*.jpg;*.jpeg;*.png;*.bmp", "Elegir foto del producto") is not { } ruta) return;
        _foto = Fotos.Reducir(ruta);
        _cambioFoto = true;
        Foto = Fotos.Abrir(_foto);
    });

    [RelayCommand] private void QuitarFoto() { _foto = null; _cambioFoto = true; Foto = null; }

    [RelayCommand]
    private async Task AgregarParte()
    {
        if (await _p.Mostrar(new CuadroElegirProducto(_p)) is not { } x || Partes.Any(i => i.ProductoId == x.Id)) return;
        Partes.Add(new ParteCombo(new ItemCombo(x.Id, x.Nombre, Cantidades.Una)));
    }

    [RelayCommand] private void QuitarParte(ParteCombo parte) => Partes.Remove(parte);

    public override Task Aceptar() => Probar(async () =>
    {
        Textos.Exigir(Nombre, 80, "Escribe el nombre del producto.");
        var datos = new DatosProducto
        {
            Id = _producto?.Id,
            Nombre = Nombre,
            CodigoBarras = Codigo,
            Categoria = Categoria,
            Unidad = Unidad,
            Precio = Dinero.Leer(Precio, out var precio) ? precio : throw new ReglaException("Escribe el precio en pesos, solo con números."),
            Costo = !VeCosto ? null : Costo.Trim().Length == 0 ? 0 : Dinero.Leer(Costo, out var costo) ? costo : throw new ReglaException("Escribe el costo en pesos, o déjalo vacío."),
            Medida = Medida,
            ControlaStock = ControlaStock,
            MinimoMil = Mil(Minimo, "el aviso de poco stock", Unidad),
            StockInicialMil = EsNuevo && ControlaStock ? Mil(Stock, "el stock", Unidad) : 0,
            Favorito = Favorito,
            Agregados = [.. Agregados.Where(a => a.Elegido).Select(a => a.Agregado.Id)],
            Combo = [.. Partes.Select(i => new ItemCombo(i.ProductoId, i.Nombre, Mil(i.Cantidad, $"la cantidad de «{i.Nombre}»", Unidad.Kilo)))],
        };
        if (datos.Combo.Any(i => i.CantidadMil == 0)) throw new ReglaException("Una parte del combo está en cero.");
        if (!await _p.Hacer(q =>
            {
                var id = _p.Ctx!.N.Catalogo.Guardar(q, datos);
                if (_cambioFoto) _p.Ctx!.N.Catalogo.GuardarFoto(q, id, _foto);
            })) return;
        Cerrar(true);

        static long Mil(string texto, string que, Unidad unidad) => texto.Trim().Length == 0 ? 0
            : Cantidades.Leer(texto, unidad, out var mil) ? mil : throw new ReglaException($"Revisa {que}: escribe un número{(unidad == Unidad.Unidad ? " entero" : ", con coma si hace falta")}.");
    });
}

/// <summary>Persona nueva o cambio de PIN.</summary>
public sealed partial class CuadroPersona(Principal p, Usuario? usuario) : Cuadro<bool>
{
    public override string Titulo => usuario is null ? "Agregar persona" : $"PIN nuevo para {usuario.Nombre}";
    public bool EsNueva => usuario is null;
    public bool CambiaPin => usuario is not null;
    [ObservableProperty] public partial string Nombre { get; set; } = usuario?.Nombre ?? "";
    [ObservableProperty] public partial bool EsDueno { get; set; }
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial string Repetido { get; set; } = "";

    public override Task Aceptar() => Probar(async () =>
    {
        Textos.Exigir(Nombre, 40, "Escribe el nombre de la persona.");
        Dominio.Pin.Validar(Pin);
        if (Pin != Repetido) throw new ReglaException("Los dos PIN no son iguales. Escríbelos de nuevo.");
        var (n, pin, rol) = (Nombre, Pin, EsDueno ? Rol.Dueno : Rol.Cajero);
        if (await p.Hacer(q => { if (usuario is null) p.Ctx!.N.Usuarios.Crear(q, n, rol, pin); else p.Ctx!.N.Usuarios.CambiarPin(q, usuario.Id, pin); })) Cerrar(true);
    });
}

/// <summary>Código de recuperación: se muestra una vez y hay que confirmar que se guardó.</summary>
public sealed partial class CuadroCodigo(Principal p, string codigo) : Cuadro<bool>
{
    public override string Titulo => "Código para recuperar el PIN";
    public override double Ancho => 620;
    public string Codigo => codigo;
    [ObservableProperty] public partial bool Guardado { get; set; }
    private const string Falta = "Copia o imprime el código y marca la casilla. No se vuelve a mostrar.";

    [RelayCommand]
    private Task Imprimir() => p.Intentar(() => Impresion.Impresora.Imprimir(Hoja(p, codigo), p.Ctx!.N.Ajustes));

    internal static Documento Hoja(Principal p, string codigo) => new Papel((int)p.Ctx!.N.Ajustes.Ancho())
        .Centrado("Caja", EstiloLinea.Grande).Centrado(p.Ctx.Negocio.Nombre).Raya()
        .Texto("Código para recuperar el PIN del dueño:").Espacio()
        .Centrado(codigo[..11], EstiloLinea.Grande).Centrado(codigo[12..], EstiloLinea.Grande).Espacio()
        .Texto("Guárdalo fuera del local. Quien lo tenga puede cambiar el PIN del dueño. Al usarlo, la app entrega uno nuevo.").Terminar("Código de recuperación");

    // Cerrar sin guardarlo dejaría al dueño sin forma de recuperar su PIN: se explica qué falta.
    public override void Cancelar() => Error = Falta;

    public override Task Aceptar()
    {
        if (Guardado) Cerrar(true);
        else Error = Falta;
        return Task.CompletedTask;
    }
}

public sealed partial class CuadroRecuperarPin(Principal p) : Cuadro<bool>
{
    public override string Titulo => "Recuperar el PIN del dueño";
    public override double Ancho => 620;
    public IReadOnlyList<Usuario> Duenos { get; } = [.. p.Ctx!.N.Usuarios.Listar().Where(u => u.Rol == Rol.Dueno)];
    public bool VariosDuenos => Duenos.Count > 1;
    [ObservableProperty] public partial Usuario? Dueno { get; set; } = p.Ctx!.N.Usuarios.Listar().First(u => u.Rol == Rol.Dueno);
    [ObservableProperty] public partial string Codigo { get; set; } = "";
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial string Repetido { get; set; } = "";

    public override Task Aceptar() => Probar(async () =>
    {
        Dominio.Pin.Validar(Pin);
        if (Pin != Repetido) throw new ReglaException("Los dos PIN no son iguales. Escríbelos de nuevo.");
        var (codigo, pin, dueno) = (Codigo, Pin, Dueno!.Id);
        var nuevo = await p.EnFondo(() => p.Ctx!.N.Usuarios.RecuperarDueno(dueno, codigo, pin));
        await p.Mostrar(new CuadroCodigo(p, nuevo));
        Cerrar(true);
    });
}

public sealed class CuadroImportacion(Principal p, PlanImportacion plan) : Cuadro<bool>
{
    public override string Titulo => "Revisar antes de importar";
    public override double Ancho => 860;
    public string Resumen => $"Productos nuevos: {plan.Nuevos}. Se actualizan: {plan.Actualizados}." + (plan.Errores.Count > 0 ? $" Filas con problemas, que no se importan: {plan.Errores.Count}." : "");
    public IReadOnlyList<ErrorFila> Errores => plan.Errores;
    public IReadOnlyList<FilaImportada> Muestra { get; } = [.. plan.Filas.Take(100)];
    public bool HayFilas => plan.Filas.Count > 0;

    public override async Task Aceptar()
    {
        if (!HayFilas) { Cancelar(); return; }
        if (await p.Hacer(q => p.Ctx!.N.Importacion.Aplicar(q, plan))) Cerrar(true);
    }
}

public sealed partial class CuadroAgregado(Principal p, Agregado? agregado) : Cuadro<bool>
{
    public override string Titulo => agregado is null ? "Agregado nuevo" : "Editar agregado";
    [ObservableProperty] public partial string Nombre { get; set; } = agregado?.Nombre ?? "";
    [ObservableProperty] public partial string Precio { get; set; } = agregado?.Precio.ToString() ?? "";

    public override Task Aceptar() => Probar(async () =>
    {
        if (!Dinero.Leer(Precio.Trim().Length == 0 ? "0" : Precio, out var pesos)) throw new ReglaException("Escribe el precio en pesos.");
        Textos.Exigir(Nombre, 40, "Escribe el nombre del agregado.");
        var n = Nombre;
        if (await p.Hacer(q => p.Ctx!.N.Catalogo.GuardarAgregado(q, agregado?.Id, n, pesos))) Cerrar(true);
    });
}


public sealed partial class Conteo(long valor, Action cambio) : ObservableObject
{
    public long Valor => valor;
    public string Nombre => $"{(valor >= 1000 ? "Billetes" : "Monedas")} de {Dinero.Formato(valor)}";
    [ObservableProperty] public partial string Cuantos { get; set; } = "";
    public long Suma => int.TryParse(Cuantos.Trim(), out var n) && n is >= 0 and < 100_000 ? n * valor : 0;
    public bool Mal => Cuantos.Trim().Length > 0 && !(int.TryParse(Cuantos.Trim(), out var n) && n is >= 0 and < 100_000);
    partial void OnCuantosChanged(string value) { OnPropertyChanged(nameof(Suma)); cambio(); }
}

/// <summary>Cierre: primero se cuenta el efectivo, a ciegas; la diferencia aparece al terminar.</summary>
public sealed partial class CuadroCierre : Cuadro<ResumenTurno>
{
    private readonly Principal _p;
    private readonly long _turno;

    public CuadroCierre(Principal p, long turno)
    {
        _p = p;
        _turno = turno;
        Conteos = [.. new long[] { 20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10 }.Select(v => new Conteo(v, () => { if (Conteos!.Any(c => c.Cuantos.Trim().Length > 0)) Total = Dinero.Formato(Conteos!.Sum(c => c.Suma))[1..]; }))];
    }

    public override string Titulo => "Cerrar la caja";
    public override double Ancho => 860;
    public ObservableCollection<Conteo> Conteos { get; }
    [ObservableProperty] public partial string Total { get; set; } = "";
    [ObservableProperty] public partial string Nota { get; set; } = "";

    public override Task Aceptar() => Probar(async () =>
    {
        if (Conteos.FirstOrDefault(c => c.Mal) is { } mal) throw new ReglaException($"Revisa la cantidad de {mal.Nombre.ToLowerInvariant()}.");
        if (!Dinero.Leer(Total, out var contado)) throw new ReglaException("Cuenta el efectivo y escribe el total.");
        if (!await _p.Preguntar("¿Cerrar la caja?", $"Contaste {Dinero.Formato(contado)}. Después de cerrar no se puede cambiar este número.", "Cerrar la caja")) return;
        var nota = Nota;
        var (bien, resumen) = await _p.Pedir(q => _p.Ctx!.N.Turnos.Cerrar(q, _turno, contado, nota));
        if (bien) Cerrar(resumen!);
    });
}

public sealed class CuadroAyuda(string titulo, string[] pasos, Principal p) : Cuadro<bool>
{
    public override string Titulo => titulo;
    public override double Ancho => 680;
    public string[] Pasos => pasos;
    public bool PuedePracticar => p.Ctx is { EsPractica: false } && p.Vista is Pantallas.TrabajoVM;
    public IAsyncRelayCommand Practicar => new AsyncRelayCommand(() => { Cerrar(true); p.EntrarPractica(true); return Task.CompletedTask; });
    public IAsyncRelayCommand Guia => new AsyncRelayCommand(() => p.Intentar(() => Impresion.Impresora.ImprimirGuia(Impresion.GuiaImpresa.Crear(p.Ctx!.Negocio), "Guía de Caja")));
    public override Task Aceptar() { Cerrar(true); return Task.CompletedTask; }
}
