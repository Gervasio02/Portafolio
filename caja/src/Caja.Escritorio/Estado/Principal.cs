using System.Collections.ObjectModel;
using System.IO;
using System.Windows.Input;
using System.Windows.Threading;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Pantallas;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Microsoft.Data.Sqlite;

namespace Caja.Escritorio.Estado;

public enum TipoAviso { Bien, Atencion }

/// <summary>Conduce la ventana: qué se ve (instalación, ingreso, trabajo), los cuadros encima y los avisos.</summary>
public sealed partial class Principal : ObservableObject
{
    private readonly DispatcherTimer _relojAviso = new() { Interval = TimeSpan.FromSeconds(6) };
    private readonly DispatcherTimer _relojOcioso = new() { Interval = TimeSpan.FromSeconds(15) };
    private DateTime _ultimaTecla = DateTime.UtcNow;
    private Contexto? _real;
    private TrabajoVM? _trabajoReal;

    private readonly Rubro? _demo;
    public bool EsDemostracion => _demo is not null;

    /// <param name="demo">Llena la carpeta con un negocio ficticio de ese rubro si todavía no tiene datos.</param>
    public Principal(CarpetaDatos carpeta, Rubro? demo = null)
    {
        Carpeta = carpeta;
        _demo = demo;
        _relojAviso.Tick += (_, _) => CerrarAviso();
        _relojOcioso.Tick += (_, _) => RevisarOcioso();
        _relojOcioso.Start();
        Cuadros.CollectionChanged += (_, _) => { if (HayCuadro && AvisoTipo == TipoAviso.Bien) CerrarAviso(); OnPropertyChanged(nameof(Cuadro)); OnPropertyChanged(nameof(HayCuadro)); };
    }

    public CarpetaDatos Carpeta { get; }
    /// <summary>El negocio va siempre en el título: así se distingue una ventana de otra en la barra de tareas.</summary>
    public string TituloVentana => Ctx is { } c && c.N.Ajustes.Negocio() is { } n ? $"Caja · {n.Nombre}" : "Caja";
    /// <summary>Otra ventana de Caja abierta con otros datos, para no vender en la equivocada.</summary>
    [ObservableProperty] public partial string? OtraVentana { get; private set; }
    public ObservableCollection<Cuadro> Cuadros { get; } = [];
    public Cuadro? Cuadro => Cuadros.LastOrDefault();
    public bool HayCuadro => Cuadros.Count > 0;

    [ObservableProperty, NotifyPropertyChangedFor(nameof(TituloVentana))] public partial Contexto? Ctx { get; private set; }
    [ObservableProperty] public partial object? Vista { get; set; }
    [ObservableProperty] public partial string? Aviso { get; private set; }
    [ObservableProperty] public partial TipoAviso AvisoTipo { get; private set; }
    [ObservableProperty] public partial bool Ocupado { get; private set; }
    [ObservableProperty] public partial double Letra { get; set; } = 1;
    [ObservableProperty] public partial GuiaPractica? Guia { get; set; }

    // ---------- Partida ----------

    public async void Iniciar()
    {
        var preparar = EsDemostracion && !File.Exists(Carpeta.Base) && !Carpeta.HayRespaldos;
        Vista = new AbriendoVM(this, preparar ? "Preparando un negocio de ejemplo" : "Revisando tus datos");
        try
        {
            if (preparar) await Task.Run(() => Demostracion.Crear(Carpeta, _demo!.Value));
            var respaldos = ServicioRespaldos.ListarEn(Carpeta);
            Ctx = new Contexto(await Task.Run(() => Nucleo.Abrir(Carpeta))); // la revisión de una base grande toma unos segundos
            // Una base sin dueño junto a respaldos no es un negocio nuevo: alguien movió o borró los datos. Se ofrece
            // recuperarlos cada vez, no solo la primera.
            if (!Ctx.N.Usuarios.HayDueno()) Vista = respaldos.Count > 0 ? new AsistenteVM(this, respaldos) : new BienvenidaVM(this, respaldos);
            else MostrarIngreso();
        }
        catch (BaseInutilizableException ex)
        {
            Registro.Anotar(ex, "abrir base");
            Vista = new DanadaVM(this, ex.Message);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or SqliteException or ReglaException)
        {
            Registro.Anotar(ex, "abrir base");
            Vista = new DanadaVM(this, FallaAlmacenamiento.Explicar(ex) ?? "El archivo con los datos no se pudo abrir.");
        }
    }

    /// <summary>Se cierra para pasar a otro negocio de prueba desde la entrada: la caja abierta queda guardada y no hace falta preguntar.</summary>
    public bool Cambiando { get; private set; }

    /// <summary>Abre un negocio ficticio en su propia carpeta, sin tocar esta, y cierra esta ventana.</summary>
    public void AbrirDemostracion(Rubro rubro)
    {
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Environment.ProcessPath!, ["--demo", rubro.ToString()]) { UseShellExecute = false })?.Dispose();
        Cambiando = true;
        System.Windows.Application.Current.MainWindow.Close();
    }

    public void MostrarIngreso()
    {
        Letra = Ctx!.N.Ajustes.Numero(ServicioAjustes.TamanoLetra) / 100.0;
        Ctx.LeerNegocio();
        OnPropertyChanged(nameof(TituloVentana));
        Ctx.LeerTurno();
        Vista = new IngresoVM(this);
        _ = RespaldoDelDia();
        if ((Ctx.N.AvisoReloj() ?? ServicioRespaldos.AvisoEspacio(Carpeta) ?? Carpeta.AvisoDosCarpetas()) is { } aviso) Avisar(aviso, TipoAviso.Atencion);
    }

    public void Entrar(Usuario usuario)
    {
        var mismo = _trabajoReal is not null && Ctx!.Usuario?.Id == usuario.Id;
        Ctx!.Usuario = usuario;
        if (!mismo) _trabajoReal = new TrabajoVM(this);
        Vista = _trabajoReal;
        _trabajoReal!.Pantalla.Activar();
        _ultimaTecla = DateTime.UtcNow;
    }

    /// <summary>Pide el PIN de nuevo. La venta a medio hacer se mantiene.</summary>
    public void Bloquear()
    {
        if (Ctx is null || Ctx.EsPractica || Vista is not TrabajoVM) return;
        // El código de recuperación se muestra una sola vez: taparlo sería perderlo.
        if (Cuadros.OfType<CuadroCodigo>().Any()) return;
        CerrarAviso();
        CerrarCuadros();
        Vista = new IngresoVM(this);
    }

    /// <summary>
    /// Los saca de inmediato: al cancelar, el código que espera el cuadro sigue recién cuando este termina, así
    /// que esperar a que se vayan solos dejaría la app pegada.
    /// </summary>
    private void CerrarCuadros()
    {
        foreach (var c in Cuadros.Reverse().ToList())
        {
            c.Cancelar();
            Cuadros.Remove(c);
        }
    }

    public void Actividad() => _ultimaTecla = DateTime.UtcNow;

    private void RevisarOcioso()
    {
        if (Vista is not TrabajoVM || Ctx is not { EsPractica: false } c || Ocupado) return;
        var minutos = c.N.Ajustes.Numero(ServicioAjustes.MinutosBloqueo);
        if (minutos > 0 && DateTime.UtcNow - _ultimaTecla > TimeSpan.FromMinutes(minutos)) Bloquear();
    }

    /// <summary>Después de recuperar un respaldo todo se lee de nuevo.</summary>
    public void Reabrir()
    {
        Ctx?.Dispose();
        _trabajoReal = null;
        Iniciar();
    }

    public void RevisarOtras() => OtraVentana = Ventanas.Otra(Carpeta) is { } titulo
        ? $"También está abierta «{titulo}», con otros datos. Lo que vendas en una no aparece en la otra." : null;

    // ---------- Práctica ----------

    public void EntrarPractica(bool conGuia)
    {
        if (Ctx is null || Ctx.EsPractica) return;
        var (nucleo, usuario) = Nucleo.AbrirPractica(Carpeta, Ctx.Negocio.Rubro, Ctx.Negocio.Capacidades);
        _real = Ctx;
        Ctx = new Contexto(nucleo) { Usuario = usuario };
        Ctx.LeerTurno();
        Vista = new TrabajoVM(this);
        ((TrabajoVM)Vista).Pantalla.Activar();
        if (conGuia) Guia = new GuiaPractica(this);
    }

    [RelayCommand]
    public void SalirPractica()
    {
        if (_real is null) return;
        Guia?.Detener();
        CerrarCuadros();
        Ctx!.Dispose();
        Ctx = _real;
        _real = null;
        // Quien practicó puede no ser quien entró: se pide el PIN otra vez. La venta a medio hacer se mantiene.
        Vista = new IngresoVM(this);
        Avisar("Volviste a tu negocio. Escribe tu PIN para seguir. Nada de la práctica quedó guardado aquí.");
    }

    // ---------- Avisos y cuadros ----------

    public void Avisar(string texto, TipoAviso tipo = TipoAviso.Bien)
    {
        Aviso = texto;
        AvisoTipo = tipo;
        _relojAviso.Stop();
        _relojAviso.Interval = TimeSpan.FromSeconds(tipo == TipoAviso.Bien ? 5 : 12);
        _relojAviso.Start();
    }

    [RelayCommand]
    public void CerrarAviso() { _relojAviso.Stop(); Aviso = null; }

    public async Task<T?> Mostrar<T>(Cuadro<T> cuadro)
    {
        cuadro.Al = this;
        Cuadros.Add(cuadro);
        try { return await cuadro.Espera; }
        finally { Cuadros.Remove(cuadro); }
    }

    public Task<bool> Preguntar(string titulo, string texto, string si, string no = "Volver", bool peligro = false, bool cautela = false) =>
        Mostrar(new CuadroMensaje(titulo, texto, si, no, peligro, cautela));

    public Task Informar(string titulo, string texto) => Mostrar(new CuadroMensaje(titulo, texto, "Entendido", null, false));

    // ---------- Hacer cosas con los datos ----------

    /// <summary>
    /// Ejecuta fuera del hilo de la pantalla. Si la acción necesita al dueño, pide su PIN y la repite
    /// autorizada. Los errores se muestran en palabras simples.
    /// </summary>
    public async Task<bool> Hacer(Action<Operador> accion) => (await Pedir(q => { accion(q); return true; })).Bien;

    public async Task<(bool Bien, T? Valor)> Pedir<T>(Func<Operador, T> accion)
    {
        if (Ocupado) return (false, default); // segundo clic mientras se guarda
        var quien = Ctx!.Quien;
        try
        {
            while (true)
            {
                try { return (true, await EnFondo(() => accion(quien))); }
                // Una venta puede necesitar más de un permiso: cada uno se muestra y se aprueba por separado.
                catch (FaltaPermisoException ex) when (!quien.TieneAutorizado(ex.Permiso))
                {
                    if (await Mostrar(new CuadroPin(this, quien, ex)) is not { } autorizado) return (false, default);
                    quien = autorizado;
                }
            }
        }
        catch (Exception ex)
        {
            await MostrarError(ex);
            return (false, default);
        }
    }

    public async Task<T> EnFondo<T>(Func<T> accion)
    {
        Ocupado = true;
        try { return await Task.Run(accion); }
        finally { Ocupado = false; }
    }

    /// <summary>Para lo que corre en el hilo de la pantalla, como imprimir o elegir archivos.</summary>
    public async Task<bool> Intentar(Action accion)
    {
        try { accion(); return true; }
        catch (Exception ex) { await MostrarError(ex); return false; }
    }

    public async Task MostrarError(Exception ex)
    {
        if (ex is ReglaException) { await Informar("No se pudo hacer", ex.Message); return; }
        Registro.Anotar(ex, Vista?.GetType().Name ?? "");
        await Informar("Algo falló", FallaAlmacenamiento.Explicar(ex)
            ?? "La app tuvo un problema y no guardó este cambio. Vuelve a intentarlo. Si se repite, anota la hora y avisa a quien te instaló la app.");
    }

    // ---------- Respaldos ----------

    private async Task RespaldoDelDia()
    {
        var c = Ctx!;
        if (c.EsPractica) return;
        try { if (await Task.Run(c.N.Respaldos.TocaHoy)) await Respaldar(MotivoRespaldo.Diario); }
        catch (Exception ex) when (ex is SqliteException or ObjectDisposedException) { Registro.Anotar(ex, "respaldo diario"); }
    }

    public async Task<bool> Respaldar(MotivoRespaldo motivo, Operador? quien = null)
    {
        var c = Ctx!;
        if (c.EsPractica) return true;
        try
        {
            var r = await Task.Run(() => c.N.Respaldos.Respaldar(motivo, quien));
            if (r.AvisoSegundaCarpeta is { } aviso) Avisar(aviso, TipoAviso.Atencion);
            return true;
        }
        catch (Exception ex)
        {
            Registro.Anotar(ex, "respaldo");
            Avisar("No se pudo hacer el respaldo. " + (FallaAlmacenamiento.Explicar(ex) ?? "Prueba de nuevo desde Ajustes."), TipoAviso.Atencion);
            return false;
        }
    }

    // ---------- Teclado ----------

    private IPidePin? PidePin => (HayCuadro ? Cuadro : Vista) as IPidePin;

    /// <returns>Verdadero si el texto era un número para el PIN que se está pidiendo.</returns>
    public bool Escribir(string texto) => PidePin?.Escribir(texto) ?? false;

    /// <returns>Verdadero si la tecla ya se usó.</returns>
    public bool Tecla(KeyEventArgs e)
    {
        Actividad();
        if (Ocupado) return e.Key is Key.Enter or Key.Escape;
        if (e.Key == Key.Back && PidePin is { } pin) return pin.Borrar();
        if (Cuadro is { } c)
        {
            if (e.Key == Key.Escape) { c.Cancelar(); return true; }
            // Ctrl + Enter es solo de cobrar: un toque de más no debe mandar un PIN vacío ni cerrar el vuelto.
            if (e.Key == Key.Enter && e.KeyboardDevice.Modifiers == ModifierKeys.Control && c is not CuadroCobro) return true;
            return c.Tecla(e);
        }
        return (Vista as PantallaBase)?.Tecla(e) ?? false;
    }
}

/// <summary>Base de las pantallas completas.</summary>
public abstract partial class PantallaBase(Principal p) : ObservableObject
{
    public Principal P { get; } = p;
    public Contexto C => P.Ctx!;
    public virtual string Titulo => "";
    public virtual string[] Ayuda => [];
    public virtual void Activar() { }
    public virtual bool Tecla(KeyEventArgs e) => false;
}
