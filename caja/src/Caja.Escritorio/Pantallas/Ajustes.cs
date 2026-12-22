using System.Collections.ObjectModel;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using Caja.Escritorio.Impresion;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

public enum VistaAjustes { Negocio, Funciones, Ventas, Impresion, Personas, Respaldos, Registro, Practica }

public sealed partial class FuncionVista(Capacidades capacidad, bool activa) : ObservableObject
{
    public Capacidades Capacidad => capacidad;
    public string Nombre => Rubros.Describir(capacidad).Nombre;
    public string Detalle => Rubros.Describir(capacidad).Detalle;
    [ObservableProperty] public partial bool Activa { get; set; } = activa;
}

public sealed class AccionVista(AccionRegistrada a)
{
    public override string ToString() => $"{Fecha}, {Accion}, {Detalle}, {Quien}";
    public string Fecha => $"{a.Fecha:d MMM, HH:mm}";
    public string Accion => a.Accion;
    public string Detalle => a.Detalle;
    public string Quien => a.AutorizadoPor is null ? a.Usuario : $"{a.Usuario}, autorizó {a.AutorizadoPor}";
}

public sealed partial class AjustesVM(Principal p, TrabajoVM trabajo) : PantallaBase(p)
{
    public override string Titulo => "Ajustes";
    public override string[] Ayuda => Vista switch
    {
        VistaAjustes.Respaldos =>
        [
            "La app copia tus datos sola una vez al día y cada vez que cierras la caja.",
            "Elige una segunda carpeta en un pendrive o en una carpeta que se suba a la nube. Si el computador falla, esa copia te salva.",
            "Para volver atrás, elige un respaldo y toca «Recuperar». Antes de cambiar algo se guarda una copia de lo que hay ahora.",
        ],
        VistaAjustes.Personas => ["Cada persona entra con su nombre y su PIN.", "Quien atiende la caja puede vender y cerrar su turno. Anular, cambiar precios o corregir stock pide el PIN del dueño.", "Si olvidas tu PIN, lo recuperas con el código que te dio la app al empezar."],
        VistaAjustes.Funciones => ["Enciende solo lo que usas: lo demás desaparece de las pantallas.", "Puedes cambiar de rubro cuando quieras. Tus productos y ventas no se tocan."],
        _ => ["Los cambios se guardan al tocar «Guardar».", "Para cambiar los ajustes se necesita el PIN del dueño."],
    };

    [ObservableProperty] public partial VistaAjustes Vista { get; set; }
    partial void OnVistaChanged(VistaAjustes value) => Activar();

    // Negocio y funciones
    [ObservableProperty] public partial string Nombre { get; set; } = "";
    [ObservableProperty] public partial string Direccion { get; set; } = "";
    [ObservableProperty] public partial string Giro { get; set; } = "";
    public IReadOnlyList<Rubro> Rubros { get; } = Enum.GetValues<Rubro>();
    [ObservableProperty] public partial Rubro Rubro { get; set; }
    [ObservableProperty] public partial IReadOnlyList<FuncionVista> Funciones { get; private set; } = [];
    [ObservableProperty] public partial int Ejemplos { get; private set; }

    // Ventas
    [ObservableProperty] public partial string DescuentoCajero { get; set; } = "";
    [ObservableProperty] public partial string LimiteFiado { get; set; } = "";
    [ObservableProperty] public partial bool VentaLibre { get; set; }
    [ObservableProperty] public partial bool VenderSinStock { get; set; }
    [ObservableProperty] public partial IReadOnlyList<CajaRegistradora> Cajas { get; private set; } = [];
    public bool VeCajas => C.Tiene(Capacidades.VariasCajas);

    // Pantalla e impresión
    [ObservableProperty] public partial IReadOnlyList<string> Impresoras { get; private set; } = [];
    [ObservableProperty] public partial string Impresora { get; set; } = "";
    [ObservableProperty] public partial AnchoPapel Ancho { get; set; }
    [ObservableProperty] public partial bool ImprimirSiempre { get; set; }
    [ObservableProperty] public partial int Letra { get; set; } = 100;
    [ObservableProperty] public partial int Minutos { get; set; }
    public const string Preguntar = "Preguntar cada vez";

    [ObservableProperty] public partial IReadOnlyList<Usuario> Personas { get; private set; } = [];

    [ObservableProperty] public partial ObservableCollection<RespaldoVisto> Respaldos { get; private set; } = [];
    [ObservableProperty] public partial RespaldoVisto? Respaldo { get; set; }
    [ObservableProperty] public partial string UltimoRespaldo { get; private set; } = "";
    [ObservableProperty] public partial string? SegundaCarpeta { get; private set; }

    [ObservableProperty] public partial IReadOnlyList<AccionVista> Acciones { get; private set; } = [];

    public string Version => $"Caja {Registro.Version}";
    public string CarpetaDatos => C.N.Carpeta.Raiz;
    public bool EsReal => !C.EsPractica;

    public override void Activar()
    {
        var a = C.N.Ajustes;
        OnPropertyChanged(nameof(VeCajas));
        switch (Vista)
        {
            case VistaAjustes.Negocio:
                (Nombre, Direccion, Giro) = (C.Negocio.Nombre, C.Negocio.Direccion ?? "", C.Negocio.Giro ?? "");
                Ejemplos = C.N.Catalogo.ContarEjemplos();
                break;
            case VistaAjustes.Funciones:
                Rubro = C.Negocio.Rubro;
                Marcar(C.Negocio.Capacidades);
                break;
            case VistaAjustes.Ventas:
                DescuentoCajero = a.Obtener(ServicioAjustes.DescuentoCajero) ?? "0";
                LimiteFiado = a.Obtener(ServicioAjustes.LimiteFiado) ?? "0";
                VentaLibre = a.Si(ServicioAjustes.VentaLibre);
                VenderSinStock = a.Si(ServicioAjustes.VenderSinStock);
                Cajas = C.N.Turnos.Cajas();
                break;
            case VistaAjustes.Impresion:
                Impresoras = [Preguntar, .. Impresion.Impresora.Instaladas()];
                Impresora = a.Obtener(ServicioAjustes.Impresora) is { Length: > 0 } i && Impresoras.Contains(i) ? i : Preguntar;
                Ancho = a.Ancho();
                ImprimirSiempre = a.Si(ServicioAjustes.ImprimirSiempre);
                Letra = a.Numero(ServicioAjustes.TamanoLetra);
                Minutos = a.Numero(ServicioAjustes.MinutosBloqueo);
                break;
            case VistaAjustes.Personas: Personas = C.N.Usuarios.Listar(); break;
            case VistaAjustes.Respaldos: ListarRespaldos(); break;
            case VistaAjustes.Registro: _ = LeerRegistro(); break;
        }
    }

    private void Marcar(Capacidades activas) =>
        Funciones = [.. Enum.GetValues<Capacidades>().Where(c => c != Capacidades.Ninguna).Select(c => new FuncionVista(c, activas.HasFlag(c)))];

    [RelayCommand] private void Sugeridas() => Marcar(Dominio.Rubros.Iniciales(Rubro));

    [RelayCommand]
    private Task GuardarNegocio() => Guardar(new Negocio(Nombre, Direccion, Giro, C.Negocio.Rubro, C.Negocio.Capacidades));

    [RelayCommand]
    private Task GuardarFunciones() => Guardar(C.Negocio with { Rubro = Rubro, Capacidades = Funciones.Where(f => f.Activa).Aggregate(Capacidades.Ninguna, (t, f) => t | f.Capacidad) });

    private async Task Guardar(Negocio negocio)
    {
        if (!await P.Hacer(q => C.N.Ajustes.GuardarNegocio(q, negocio))) return;
        C.LeerNegocio();
        trabajo.ArmarDestinos();
        foreach (var d in trabajo.Destinos) d.Abierto = d.Nombre == "Ajustes";
        P.Avisar("Cambios guardados.");
    }

    [RelayCommand]
    private async Task QuitarEjemplos()
    {
        if (!await P.Preguntar("¿Quitar los productos de ejemplo?", $"Son {Ejemplos}. Los productos que creaste tú se quedan.", "Quitar ejemplos", peligro: true)) return;
        if (await P.Hacer(q => C.N.Catalogo.QuitarEjemplos(q))) { Activar(); P.Avisar("Productos de ejemplo quitados."); }
    }

    [RelayCommand]
    private async Task GuardarVentas()
    {
        if (!Dinero.Leer(DescuentoCajero, out var tope) || tope > 100) { await P.Informar("Revisa el descuento", "Escribe un porcentaje entre 0 y 100."); return; }
        if (!Dinero.Leer(LimiteFiado, out var limite)) { await P.Informar("Revisa el límite de fiado", "Escríbelo en pesos, solo con números."); return; }
        var (libre, sinStock) = (VentaLibre, VenderSinStock);
        if (await P.Hacer(q =>
            {
                C.N.Ajustes.Poner(q, ServicioAjustes.DescuentoCajero, tope.ToString());
                C.N.Ajustes.Poner(q, ServicioAjustes.LimiteFiado, limite.ToString());
                C.N.Ajustes.Poner(q, ServicioAjustes.VentaLibre, libre ? "1" : "0");
                C.N.Ajustes.Poner(q, ServicioAjustes.VenderSinStock, sinStock ? "1" : "0");
            })) P.Avisar("Cambios guardados.");
    }

    [RelayCommand]
    private async Task CajaNueva()
    {
        if (await P.Mostrar(new CuadroTexto("Agregar caja", "Nombre de la caja", "Agregar", true, $"Caja {Cajas.Count + 1}", "Caja rápida")) is not { } nombre) return;
        if (await P.Hacer(q => C.N.Turnos.AgregarCaja(q, nombre))) Activar();
    }

    [RelayCommand]
    private async Task GuardarImpresion()
    {
        var valores = new (string Clave, string Valor)[]
        {
            (ServicioAjustes.Impresora, Impresora == Preguntar ? "" : Impresora), (ServicioAjustes.AnchoPapelClave, Ancho.ToString()),
            (ServicioAjustes.ImprimirSiempre, ImprimirSiempre ? "1" : "0"), (ServicioAjustes.TamanoLetra, Letra.ToString()), (ServicioAjustes.MinutosBloqueo, Minutos.ToString()),
        };
        if (!await P.Hacer(q => { foreach (var (clave, valor) in valores) C.N.Ajustes.Poner(q, clave, valor); })) return;
        P.Letra = Letra / 100.0;
        P.Avisar("Cambios guardados.");
    }

    [RelayCommand]
    private Task ProbarImpresora() => P.Intentar(() => Impresion.Impresora.Imprimir(
        new Papel((int)Ancho).Centrado("Caja", EstiloLinea.Grande).Centrado("Prueba de impresión").Raya().Par("Si esta línea llega", "al borde")
            .Texto("el ancho del papel está bien elegido.").Raya().Centrado(EmisorSimulado.Leyenda).Terminar("Prueba"), C.N.Ajustes));

    [RelayCommand] private async Task PersonaNueva() { if (await P.Mostrar(new CuadroPersona(P, null))) { Activar(); P.Avisar("Persona agregada."); } }
    [RelayCommand] private async Task CambiarPin(Usuario u) { if (await P.Mostrar(new CuadroPersona(P, u))) P.Avisar($"PIN de {u.Nombre} cambiado."); }

    [RelayCommand]
    private async Task QuitarPersona(Usuario u)
    {
        if (!await P.Preguntar($"¿Quitar a {u.Nombre}?", "Ya no podrá entrar. Las ventas que hizo quedan con su nombre.", "Quitar", peligro: true)) return;
        if (await P.Hacer(q => C.N.Usuarios.Desactivar(q, u.Id))) Activar();
    }

    [RelayCommand]
    private async Task CodigoNuevo()
    {
        if (!await P.Preguntar("¿Crear otro código para recuperar el PIN?", "El código anterior deja de servir.", "Crear código")) return;
        var (bien, codigo) = await P.Pedir(q => C.N.Usuarios.NuevoCodigo(q));
        if (bien) await P.Mostrar(new CuadroCodigo(P, codigo!));
    }

    // ---------- Respaldos ----------

    private void ListarRespaldos()
    {
        Respaldos = [.. C.N.Respaldos.Listar().Select(r => new RespaldoVisto(r))];
        UltimoRespaldo = C.N.Respaldos.Ultimo() is { } u ? $"Último respaldo: {u:dddd d 'de' MMMM, HH:mm}" : "Todavía no hay respaldos.";
        SegundaCarpeta = C.N.Ajustes.Obtener(ServicioAjustes.RutaSegundoRespaldo) is { Length: > 0 } s ? s : null;
        Respaldo = null;
    }

    [RelayCommand] private async Task RespaldarAhora() { if (await P.Respaldar(MotivoRespaldo.Manual, C.Quien)) { ListarRespaldos(); if (P.AvisoTipo == TipoAviso.Bien || P.Aviso is null) P.Avisar("Respaldo hecho y revisado."); } }

    [RelayCommand]
    private async Task ElegirCarpeta()
    {
        if (Dialogos.Archivos.Carpeta("Elige dónde guardar la segunda copia") is not { } ruta) return;
        if (await P.Hacer(q => C.N.Respaldos.ElegirSegundaCarpeta(q, ruta)) && await P.Respaldar(MotivoRespaldo.Manual, C.Quien)) { ListarRespaldos(); P.Avisar("Segunda carpeta lista, con su primera copia."); }
    }

    [RelayCommand] private async Task QuitarCarpeta() { if (await P.Hacer(q => C.N.Respaldos.ElegirSegundaCarpeta(q, null))) ListarRespaldos(); }

    [RelayCommand]
    private void BuscarRespaldo()
    {
        if (Archivos.Abrir("Respaldos de Caja|caja_*.db|Todos los archivos|*.*", "Elegir respaldo") is not { } ruta) return;
        var visto = new RespaldoVisto(new ArchivoRespaldo(ruta, System.IO.File.GetLastWriteTime(ruta), MotivoRespaldo.Manual, 0, true));
        Respaldos.Insert(0, visto);
        Respaldo = visto;
    }

    [RelayCommand]
    private async Task Recuperar()
    {
        if (Respaldo is not { } r) return;
        ContenidoRespaldo contenido;
        try { contenido = await P.EnFondo(() => ServicioRespaldos.Examinar(r.Archivo.Ruta)); }
        catch (BaseInutilizableException ex) { await P.Informar("Ese respaldo no sirve", ex.Message); return; }
        catch (Exception ex) { await P.MostrarError(ex); return; }
        if (!await P.Preguntar("¿Recuperar este respaldo?", $"Es de «{contenido.Negocio}». " + DanadaVM.Describir(contenido) + " Lo que se hizo después desaparece de la app. Las personas y sus PIN vuelven a ser los de ese día. Antes se guarda una copia de lo que hay ahora.", "Recuperar", "No, dejar como está", peligro: true)) return;
        if (!await P.Hacer(q => C.N.Respaldos.Recuperar(q, r.Archivo.Ruta))) return;
        P.Reabrir();
        P.Avisar("Respaldo recuperado. Entra con tu PIN.");
    }

    private async Task LeerRegistro()
    {
        var (bien, lista) = await P.Pedir(q => C.N.Ajustes.Acciones(q));
        if (bien) Acciones = [.. lista!.Select(a => new AccionVista(a))];
    }

    [RelayCommand] private void Practicar() => P.EntrarPractica(true);
    [RelayCommand] private void PracticarSolo() => P.EntrarPractica(false);
    [RelayCommand] private Task ImprimirGuia() => P.Intentar(() => Impresion.Impresora.ImprimirGuia(GuiaImpresa.Crear(C.Negocio), "Guía de Caja"));
}
