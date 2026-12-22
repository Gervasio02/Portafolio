using System.Collections.ObjectModel;
using System.Windows.Input;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

public sealed class AbriendoVM(Principal p, string texto) : PantallaBase(p)
{
    public string Texto => texto;
}

public sealed class PersonaVista(Usuario usuario, PerfilDemo? demo)
{
    public Usuario Usuario => usuario;
    public string Nombre => usuario.Nombre;
    /// <summary>Rol y PIN, solo en la demostración. En un negocio real va vacío.</summary>
    public string? Demo => demo is null ? null : $"{demo.Rol}, PIN {demo.Pin}";
    public override string ToString() => demo is null ? Nombre : $"{Nombre}, {Demo}";
}

/// <summary>Quién va a usar la caja, con su PIN.</summary>
public sealed partial class IngresoVM : PantallaBase, IPidePin
{
    public IngresoVM(Principal p) : base(p)
    {
        var usuarios = p.Ctx!.N.Usuarios;
        var demo = usuarios.PerfilesDemo();
        Personas = [.. usuarios.Listar().Select(u => new PersonaVista(u, demo.FirstOrDefault(d => d.UsuarioId == u.Id)))];
        Persona = Personas.FirstOrDefault(u => u.Usuario.Id == p.Ctx.Usuario?.Id) ?? Personas[0];
        EsDemo = usuarios.EsDemostracion();
        EstadoCaja = p.Ctx.N.Turnos.Abiertos() is { Count: > 0 } turnos
            ? string.Join(" ", turnos.Take(3).Select(t => $"{t.Caja} abierta {CajaVM.Desde(t)}.")) : "La caja está cerrada.";
        p.RevisarOtras();
        Bloqueada = p.Ctx.Usuario is not null;
    }

    public override string Titulo => C.Negocio.Nombre;
    public bool Bloqueada { get; }
    public IReadOnlyList<PersonaVista> Personas { get; }
    /// <summary>A la vista antes de entrar: si la caja quedó abierta, se sabe altiro y se nota si estos no son los datos que uno cree.</summary>
    public string EstadoCaja { get; }
    public bool EsDemo { get; }
    /// <summary>Con alguien adentro no: dejaría su venta a medias.</summary>
    public bool PuedeCambiar => EsDemo && !Bloqueada;
    [RelayCommand] private void CambiarNegocio() => P.Vista = new BienvenidaVM(P, []);
    public string Carpeta => P.Carpeta.Raiz.Replace(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "%USERPROFILE%", StringComparison.OrdinalIgnoreCase); // sirve igual en el Explorador y no muestra la cuenta de Windows
    [ObservableProperty] public partial PersonaVista Persona { get; set; }
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial string? Error { get; set; }
    [ObservableProperty] public partial bool Revisando { get; set; }

    partial void OnPersonaChanged(PersonaVista value) { Pin = ""; Error = null; }

    [RelayCommand]
    private async Task Entrar()
    {
        if (Revisando || Pin.Length == 0) return;
        Revisando = true;
        Error = null;
        var (id, pin) = (Persona.Usuario.Id, Pin);
        Pin = "";
        try { P.Entrar(await Task.Run(() => C.N.Usuarios.Entrar(id, pin))); }
        catch (ReglaException ex) { Error = ex.Message; }
        catch (Exception ex) { await P.MostrarError(ex); }
        finally { Revisando = false; }
    }

    [RelayCommand]
    private async Task Olvide()
    {
        if (await P.Mostrar(new CuadroRecuperarPin(P))) P.Avisar("PIN cambiado. Entra con el nuevo.");
    }

    public override bool Tecla(KeyEventArgs e)
    {
        if (e.Key != Key.Enter || Keyboard.FocusedElement is System.Windows.Controls.Button) return false;
        EntrarCommand.Execute(null);
        return true;
    }
}

public sealed record OpcionRubro(Rubro Rubro, string Icono)
{
    public string Nombre => Rubros.Nombre(Rubro);
    public string Detalle => Rubros.Explicar(Rubro);
}

/// <summary>Un negocio inventado para probar la app.</summary>
public sealed record NegocioDemo(Rubro Rubro, string Icono)
{
    public string Nombre => Demostracion.Nombre(Rubro);
    public string Detalle => Rubros.Explicar(Rubro);
    public override string ToString() => $"{Nombre}. {Detalle}";
}

/// <summary>
/// Lo primero que ve quien abre el programa sin datos: probar con un negocio inventado o usarlo en el suyo. Van
/// separados para que nadie cree un negocio real solo por mirar. Desde una demostración sirve para pasar a otra.
/// </summary>
public sealed partial class BienvenidaVM(Principal p, IReadOnlyList<ArchivoRespaldo> encontrados) : PantallaBase(p)
{
    public IReadOnlyList<NegocioDemo> Negocios { get; } =
        [new(Rubro.Almacen, "IcoLocal"), new(Rubro.Ferreteria, "IcoTornillo"), new(Rubro.Pescaderia, "IcoPescado"), new(Rubro.ComidaRapida, "IcoComida"), new(Rubro.Otro, "IcoProductos")];
    public bool EnDemostracion { get; } = p.Ctx?.N.Usuarios.EsDemostracion() == true;

    [RelayCommand]
    private Task Probar(NegocioDemo negocio)
    {
        if (P.Carpeta.Raiz.Equals(CarpetaDatos.DeDemostracion(negocio.Rubro), StringComparison.OrdinalIgnoreCase)) { P.MostrarIngreso(); return Task.CompletedTask; }
        return P.Intentar(() => P.AbrirDemostracion(negocio.Rubro));
    }

    [RelayCommand] private void MiNegocio() => P.Vista = new AsistenteVM(P, encontrados);
    [RelayCommand] private void Volver() => P.MostrarIngreso();
}

/// <summary>Primer uso: negocio, rubro, dueño y código de recuperación.</summary>
public sealed partial class AsistenteVM(Principal p, IReadOnlyList<ArchivoRespaldo> encontrados) : PantallaBase(p)
{
    public const int Pasos = 4;
    [ObservableProperty, NotifyPropertyChangedFor(nameof(TextoPaso), nameof(TextoSeguir), nameof(PuedeVolver), nameof(PuedeTraer))] public partial int Paso { get; set; } = 1;
    public string TextoPaso => $"Paso {Paso} de {Pasos}";
    public bool PuedeVolver => Paso is 2 or 3;
    public bool PuedeTraer => Paso < 4;
    public string TextoSeguir => Paso == Pasos ? "Empezar a vender" : "Seguir";
    public bool HayRespaldos => encontrados.Count > 0;

    [ObservableProperty] public partial string Nombre { get; set; } = "";
    [ObservableProperty] public partial string Direccion { get; set; } = "";
    public IReadOnlyList<OpcionRubro> Opciones { get; } =
        [new(Rubro.Almacen, "IcoLocal"), new(Rubro.Ferreteria, "IcoTornillo"), new(Rubro.Pescaderia, "IcoPescado"), new(Rubro.ComidaRapida, "IcoComida"), new(Rubro.Otro, "IcoProductos")];
    [ObservableProperty] public partial OpcionRubro? Opcion { get; set; }
    [ObservableProperty] public partial bool ConEjemplos { get; set; } = true;
    [ObservableProperty] public partial string Dueno { get; set; } = "";
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial string Repetido { get; set; } = "";
    [ObservableProperty] public partial string Codigo { get; private set; } = "";
    [ObservableProperty] public partial bool CodigoGuardado { get; set; }
    [ObservableProperty] public partial string? Error { get; set; }
    private Usuario? _creado;

    [RelayCommand] private void Volver() { Error = null; Paso--; }

    [RelayCommand]
    private async Task Seguir()
    {
        Error = null;
        try
        {
            switch (Paso)
            {
                case 1: Textos.Exigir(Nombre, 40, "Escribe el nombre de tu negocio."); Paso = 2; break;
                case 2: if (Opcion is null) throw new ReglaException("Elige qué vendes. Después puedes cambiarlo."); Paso = 3; break;
                case 3: await Crear(); break;
                case 4:
                    if (!CodigoGuardado) throw new ReglaException("Guarda el código y marca la casilla. No se vuelve a mostrar.");
                    P.Ctx!.LeerNegocio();
                    P.Entrar(_creado!);
                    _ = P.Respaldar(MotivoRespaldo.Diario);
                    break;
            }
        }
        catch (ReglaException ex) { Error = ex.Message; }
        catch (Exception ex) { await P.MostrarError(ex); }
    }

    private async Task Crear()
    {
        Textos.Exigir(Dueno, 40, "Escribe tu nombre.");
        Dominio.Pin.Validar(Pin);
        if (Pin != Repetido) throw new ReglaException("Los dos PIN no son iguales. Escríbelos de nuevo.");
        var rubro = Opcion!.Rubro;
        var (nombre, direccion, dueno, pin, ejemplos) = (Nombre, Direccion, Dueno, Pin, ConEjemplos);
        (_creado, Codigo) = await P.EnFondo(() =>
        {
            C.N.Ajustes.GuardarNegocio(null, new Negocio(nombre, direccion, null, rubro, Rubros.Iniciales(rubro)));
            var creado = C.N.Usuarios.CrearPrimerDueno(dueno, pin);
            if (ejemplos) Semillas.Sembrar(C.N, new Operador(creado.Dueno.Id), rubro);
            return creado;
        });
        P.Ctx!.LeerNegocio();
        Paso = 4;
    }

    [RelayCommand]
    private Task Imprimir() => P.Intentar(() => Impresion.Impresora.Imprimir(CuadroCodigo.Hoja(P, Codigo), C.N.Ajustes));

    /// <summary>Computador nuevo: trae el negocio desde un respaldo.</summary>
    [RelayCommand]
    private Task Recuperar() => HayRespaldos ? RecuperarDesde(encontrados[0].Ruta) : BuscarRespaldo();

    [RelayCommand]
    private async Task BuscarRespaldo()
    {
        if (Archivos.Abrir("Respaldos de Caja|caja_*.db|Todos los archivos|*.*", "Elegir respaldo") is { } ruta) await RecuperarDesde(ruta);
    }

    private async Task RecuperarDesde(string ruta)
    {
        try
        {
            var r = await P.EnFondo(() => ServicioRespaldos.Examinar(ruta));
            if (!await P.Preguntar($"¿Recuperar {r.Negocio}?", DanadaVM.Describir(r) + " Vas a necesitar el PIN de siempre para entrar.", "Recuperar")) return;
            P.Ctx!.Dispose();
            await P.EnFondo(() => { ServicioRespaldos.RecuperarSinBase(P.Carpeta, ruta, TimeProvider.System, P.EsDemostracion); return true; });
            P.Reabrir();
            P.Avisar("Negocio recuperado.");
        }
        catch (Exception ex) { await P.MostrarError(ex is BaseInutilizableException ? new ReglaException(ex.Message) : ex); }
    }

    /// <summary>Para quien solo quería mirarla.</summary>
    [RelayCommand] private void VerDemostraciones() => P.Vista = new BienvenidaVM(P, encontrados);

    public override bool Tecla(KeyEventArgs e)
    {
        if (e.Key != Key.Enter || Keyboard.FocusedElement is System.Windows.Controls.Button) return false;
        SeguirCommand.Execute(null);
        return true;
    }
}

public sealed record RespaldoVisto(ArchivoRespaldo Archivo)
{
    public override string ToString() => $"{Texto}, {Detalle}";
    public string Texto => $"{Archivo.Fecha:dddd d 'de' MMMM, HH:mm}";
    public string Detalle => Archivo.Motivo switch
    {
        MotivoRespaldo.Diario => "Automático del día",
        MotivoRespaldo.Cierre => "Al cerrar la caja",
        MotivoRespaldo.Manual => "Hecho a mano",
        MotivoRespaldo.AntesDeActualizar => "Antes de actualizar la app",
        MotivoRespaldo.AntesDeRecuperar => "Antes de recuperar otro respaldo",
        _ => "Antes de importar productos",
    } + (Archivo.SegundaCarpeta ? ", en la segunda carpeta" : "");
}

/// <summary>Los datos no abren: explica y ofrece el último respaldo bueno.</summary>
public sealed partial class DanadaVM : PantallaBase
{
    private int _fallos;

    public DanadaVM(Principal p, string motivo) : base(p)
    {
        Motivo = motivo;
        Respaldos = [.. ServicioRespaldos.ListarEn(p.Carpeta).Take(30).Select(r => new RespaldoVisto(r))];
        Elegido = Respaldos.FirstOrDefault();
    }

    public string Motivo { get; }
    public ObservableCollection<RespaldoVisto> Respaldos { get; }
    public bool Hay => Respaldos.Count > 0;
    [ObservableProperty] public partial RespaldoVisto? Elegido { get; set; }
    [ObservableProperty] public partial string Pin { get; set; } = "";
    [ObservableProperty] public partial string? Error { get; set; }

    internal static string Describir(ContenidoRespaldo r) =>
        $"Tiene {r.Ventas:#,0} ventas y {r.Productos:#,0} productos." + (r.UltimaVenta is { } u ? $" La última venta es del {u:d 'de' MMMM 'a las' HH:mm}." : "");

    [RelayCommand]
    private void Buscar()
    {
        if (Archivos.Abrir("Respaldos de Caja|caja_*.db|Todos los archivos|*.*", "Elegir respaldo") is not { } ruta) return;
        var visto = new RespaldoVisto(new ArchivoRespaldo(ruta, System.IO.File.GetLastWriteTime(ruta), MotivoRespaldo.Manual, 0, true));
        Respaldos.Insert(0, visto);
        Elegido = visto;
        OnPropertyChanged(nameof(Hay));
    }

    [RelayCommand]
    private async Task Recuperar()
    {
        if (Elegido is null || P.Ocupado) return;
        Error = null;
        var (ruta, pin) = (Elegido.Archivo.Ruta, Pin);
        try
        {
            var contenido = await P.EnFondo(() =>
            {
                // Cada error alarga la espera: aquí no hay base donde contar los intentos.
                if (_fallos > 2) Thread.Sleep(TimeSpan.FromSeconds(Math.Min(60, 5 * _fallos)));
                var c = ServicioRespaldos.Examinar(ruta);
                if (c.Duenos.Any(d => ServicioRespaldos.PinDeDuenoEnRespaldo(ruta, d.Id, pin))) return c;
                _fallos++;
                throw new ReglaException("Ese no es el PIN del dueño en ese respaldo.");
            });
            if (!await P.Preguntar("¿Usar este respaldo?", $"Es de «{contenido.Negocio}». " + Describir(contenido) + " Lo que se vendió después no está en él. El archivo dañado se guarda aparte, no se borra.", "Usar este respaldo")) return;
            await P.EnFondo(() => { ServicioRespaldos.RecuperarSinBase(P.Carpeta, ruta, TimeProvider.System, P.EsDemostracion); return true; });
            P.Reabrir();
            P.Avisar("Datos recuperados.");
        }
        catch (Exception ex) when (ex is ReglaException or BaseInutilizableException) { Error = ex.Message; }
        catch (Exception ex) { await P.MostrarError(ex); }
        Pin = "";
    }
}
