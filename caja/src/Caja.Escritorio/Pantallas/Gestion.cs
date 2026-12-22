using System.Collections.ObjectModel;
using System.Windows.Input;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Caja.Escritorio.Pantallas;

// ---------- Pedidos ----------

public sealed class PedidoVista(Pedido pedido)
{
    public override string ToString() => $"{Numero} {Nombre}";
    public Pedido Pedido => pedido;
    public string Numero => pedido.Numero.ToString();
    public string? Nombre => pedido.Nombre;
    public string Hora => pedido.Fecha.Date == DateTime.Today ? $"{pedido.Fecha:HH:mm}" : $"{pedido.Fecha:d MMM}";
    public IReadOnlyList<string> Lineas => pedido.Lineas;
    public string Accion => pedido.Estado == EstadoPedido.EnPreparacion ? "Está listo" : "Entregado";
    public bool Listo => pedido.Estado == EstadoPedido.Listo;
}

public sealed partial class PedidosVM(Principal p) : PantallaBase(p)
{
    public override string Titulo => "Pedidos";
    public override string[] Ayuda =>
    [
        "Cada venta entra aquí con su número. Los más antiguos van primero.",
        "Cuando el pedido esté preparado, toca «Está listo» y llama al cliente por su número.",
        "Al entregarlo toca «Entregado» y desaparece de la lista.",
    ];
    [ObservableProperty] public partial IReadOnlyList<PedidoVista> EnPreparacion { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<PedidoVista> Listos { get; private set; } = [];

    public override void Activar()
    {
        var todos = C.N.Ventas.Pedidos().Select(x => new PedidoVista(x)).ToList();
        EnPreparacion = [.. todos.Where(x => x.Pedido.Estado == EstadoPedido.EnPreparacion)];
        Listos = [.. todos.Where(x => x.Listo)];
    }

    [RelayCommand]
    private async Task Avanzar(PedidoVista v)
    {
        var nuevo = v.Listo ? EstadoPedido.Entregado : EstadoPedido.Listo;
        if (await P.Hacer(q => C.N.Ventas.CambiarEstado(q, v.Pedido.VentaId, nuevo))) Activar();
    }

    [RelayCommand]
    private async Task Devolver(PedidoVista v)
    {
        if (await P.Hacer(q => C.N.Ventas.CambiarEstado(q, v.Pedido.VentaId, EstadoPedido.EnPreparacion))) Activar();
    }
}

// ---------- Cotizaciones ----------

public sealed class CotizacionVista(Cotizacion c, DateOnly hoy)
{
    public override string ToString() => $"{Numero}, {Cliente}, {Total}, {Estado}";
    public Cotizacion Cotizacion => c;
    public string Numero => $"N° {c.Numero}";
    public string Cliente => c.Cliente.Length == 0 ? "Sin nombre" : c.Cliente;
    public string Total => Dinero.Formato(c.Carrito.Total);
    public bool Vendida => c.NumeroVenta is not null;
    public string Estado => c.NumeroVenta is { } n ? $"Vendida, boleta N° {n}" : c.ValidaHasta < hoy ? $"Venció el {c.ValidaHasta:d 'de' MMMM}" : $"Vale hasta el {c.ValidaHasta:d 'de' MMMM}";
}

public sealed partial class CotizacionesVM(Principal p, TrabajoVM trabajo) : PantallaBase(p)
{
    public override string Titulo => "Cotizaciones";
    public override string[] Ayuda =>
    [
        "Para hacer una cotización, arma la venta en «Vender» y toca «Cotizar» en vez de «Cobrar».",
        "Aquí quedan guardadas con el precio de ese día. Toca «Pasar a venta» cuando el cliente se decida.",
        "Si la cotización venció, la app avisa y usa los precios de hoy.",
    ];
    [ObservableProperty] public partial IReadOnlyList<CotizacionVista> Lista { get; private set; } = [];
    [ObservableProperty] public partial CotizacionVista? Elegida { get; set; }

    public override void Activar()
    {
        var antes = Elegida?.Cotizacion.Id;
        Lista = [.. C.N.Ventas.Cotizaciones().Select(c => new CotizacionVista(c, DateOnly.FromDateTime(DateTime.Now)))];
        Elegida = Lista.FirstOrDefault(c => c.Cotizacion.Id == antes) ?? Lista.FirstOrDefault();
    }

    [RelayCommand]
    private Task Ver() => Elegida is { Cotizacion: var c }
        ? P.Mostrar(new CuadroPapel(P, $"Cotización N° {c.Numero}", Papeles.DeCotizacion(C.Negocio, c, C.N.Ajustes.Ancho()), $"Cotizacion {c.Numero}"))
        : Task.CompletedTask;

    [RelayCommand]
    private async Task Vender()
    {
        if (Elegida is not { Vendida: false } v) return;
        if (!trabajo.VentaVacia && !await P.Preguntar("Hay una venta a medio hacer", "Si sigues, se descarta lo que está en «Vender» y entra la cotización.", "Seguir")) return;
        await P.Intentar(() =>
        {
            var (carrito, vencida) = C.N.Ventas.AbrirCotizacion(v.Cotizacion.Id);
            trabajo.VenderCotizacion(carrito, v.Cotizacion.Id);
            if (vencida) P.Avisar("La cotización estaba vencida: la venta usa los precios de hoy.", TipoAviso.Atencion);
        });
    }
}

// ---------- Boletas ----------

public enum Periodo { Hoy, Ayer, Semana, Mes, Todo }

public static class Periodos
{
    public static (DateOnly Desde, DateOnly Hasta) Rango(this Periodo p)
    {
        var hoy = DateOnly.FromDateTime(DateTime.Now);
        return p switch
        {
            Periodo.Hoy => (hoy, hoy),
            Periodo.Ayer => (hoy.AddDays(-1), hoy.AddDays(-1)),
            Periodo.Semana => (hoy.AddDays(-6), hoy), // siete días completos: un lunes la semana calendario diría lo mismo que «Hoy»
            Periodo.Mes => (new DateOnly(hoy.Year, hoy.Month, 1), hoy),
            _ => (new DateOnly(2000, 1, 1), hoy),
        };
    }
}

public sealed class VentaVista(VentaResumen v)
{
    public override string ToString() => $"Boleta {Numero}, {Fecha}, {Total}, {Detalle} {Marca}";
    public VentaResumen Venta => v;
    public string Numero => $"N° {v.Numero}";
    public string Fecha => v.Fecha.Date == DateTime.Today ? $"Hoy, {v.Fecha:HH:mm}" : $"{v.Fecha:ddd d MMM, HH:mm}";
    public string Total => Dinero.Formato(v.Total);
    public string Detalle => string.Join(", ", new[] { v.Medios, v.Cliente }.Where(t => !string.IsNullOrEmpty(t)));
    public string? Marca => v.Anulada ? "Anulada" : v.Devuelto > 0 ? $"Devolvió {Dinero.Formato(v.Devuelto)}" : null;
}

public sealed partial class BoletasVM(Principal p) : PantallaBase(p)
{
    private readonly Demora _demora = new(250);

    public override string Titulo => "Boletas";
    public override string[] Ayuda =>
    [
        "Aquí está cada venta que se ha hecho. Busca por número de boleta, cliente o producto.",
        "Toca una venta para ver su detalle, imprimirla de nuevo o guardarla en PDF.",
        "Si te equivocaste al vender, usa «Anular». La boleta queda en la lista marcada como anulada: nada se borra.",
        "Si el cliente devuelve solo una parte, usa «Devolver productos».",
    ];
    [ObservableProperty] public partial Periodo Periodo { get; set; } = Periodo.Hoy;
    [ObservableProperty] public partial string Texto { get; set; } = "";
    [ObservableProperty] public partial DateTime? Dia { get; set; }
    public ObservableCollection<VentaVista> Ventas { get; } = [];
    [ObservableProperty] public partial VentaVista? Elegida { get; set; }
    [ObservableProperty] public partial VentaDetalle? Detalle { get; private set; }
    [ObservableProperty] public partial Documento? Papel { get; private set; }
    [ObservableProperty] public partial bool HayMas { get; private set; }
    public bool Vacio => Ventas.Count == 0;
    public bool PuedeAnular => Detalle is { TodoDevuelto: false };
    public IReadOnlyList<string> Devoluciones => Detalle is null ? [] : [.. Detalle.Devoluciones.Select(d =>
        $"{(d.EsAnulacion ? "Anulada" : "Devolución")} el {d.Fecha:d 'de' MMMM, HH:mm} por {d.Usuario}: {Dinero.Formato(d.Total)}. Motivo: {d.Motivo}")];

    partial void OnPeriodoChanged(Periodo value) { if (Dia is not null) Dia = null; else Cargar(false); }
    partial void OnDiaChanged(DateTime? value) => Cargar(false);
    partial void OnTextoChanged(string value) => _demora.Pedir(() => Cargar(false));

    partial void OnElegidaChanged(VentaVista? value)
    {
        Detalle = value is null ? null : C.N.Ventas.Detalle(value.Venta.Id);
        Papel = Detalle is null ? null : C.N.Emisor.Emitir(C.Negocio, Detalle, C.N.Ajustes.Ancho()).Documento;
        OnPropertyChanged(nameof(PuedeAnular));
        OnPropertyChanged(nameof(Devoluciones));
    }

    public override void Activar() => Cargar(false);

    private void Cargar(bool mas)
    {
        var antes = Elegida?.Venta.Id;
        var (desde, hasta) = Dia is { } d ? (DateOnly.FromDateTime(d), DateOnly.FromDateTime(d)) : Periodo.Rango();
        var filtro = new FiltroVentas(desde, hasta, Texto, AntesDeId: mas ? Ventas[^1].Venta.Id : null, Limite: 60);
        var nuevas = C.N.Ventas.Buscar(filtro);
        if (!mas) Ventas.Clear();
        foreach (var v in nuevas) Ventas.Add(new VentaVista(v));
        HayMas = nuevas.Count == 60;
        if (!mas) Elegida = Ventas.FirstOrDefault(v => v.Venta.Id == antes) ?? Ventas.FirstOrDefault();
        OnPropertyChanged(nameof(Vacio));
    }

    [RelayCommand] private void VerMas() => Cargar(true);
    [RelayCommand] private Task Abrir() => Detalle is { } d ? VenderVM.MostrarBoleta(P, d, false) : Task.CompletedTask;
    [RelayCommand] private Task Anular() => Quitar(true);
    [RelayCommand] private Task DevolverProductos() => Quitar(false);

    private async Task Quitar(bool completa)
    {
        if (Detalle is not { } d || await P.Mostrar(new CuadroDevolucion(P, d, completa)) is not { } v) return;
        P.Avisar(completa ? $"Boleta N° {v.Numero} anulada." : "Devolución registrada.");
        Cargar(false);
    }

    public override bool Tecla(KeyEventArgs e)
    {
        if (e.Key != Key.Enter || Keyboard.FocusedElement is System.Windows.Controls.Button) return false;
        _demora.Ahora();
        return true;
    }
}

// ---------- Fiado ----------

public sealed class ClienteVista(Cliente c)
{
    public override string ToString() => $"{Nombre}, {Saldo} {Desde}";
    public Cliente Cliente => c;
    public string Nombre => c.Nombre;
    public string Saldo => c.Saldo > 0 ? Dinero.Formato(c.Saldo) : c.Saldo < 0 ? $"A favor {Dinero.Formato(-c.Saldo)}" : "Al día";
    public bool Debe => c.Saldo > 0;
    public int Dias => c.DebeDesde is { } d ? (DateTime.Today - d.Date).Days : 0;
    public string? Desde => !Debe || c.DebeDesde is null ? null : Dias == 0 ? "Debe desde hoy" : Dias == 1 ? "Debe desde ayer" : $"Debe desde hace {Dias} días";
    public bool Atrasado => Dias > 30;
}

public sealed class MovimientoVista(MovimientoCliente m)
{
    public override string ToString() => $"{Detalle}, {Monto}, {Fecha}";
    public string Fecha => $"{m.Fecha:d MMM yyyy, HH:mm}";
    public string Detalle => m.Detalle;
    public string Monto => m.Monto > 0 ? $"+{Dinero.Formato(m.Monto)}" : $"−{Dinero.Formato(-m.Monto)}";
    public bool Baja => m.Monto < 0;
}

public sealed partial class FiadoVM(Principal p) : PantallaBase(p)
{
    public override string Titulo => "Fiado";
    public override string[] Ayuda =>
    [
        "Aquí ves quién debe, cuánto y desde cuándo.",
        "Para fiar, cobra la venta y elige «Fiado». Se suma sola a la cuenta del cliente.",
        "Cuando el cliente pague, tócalo y usa «Recibir abono». Puede pagar todo o una parte.",
        "Solo se guarda el nombre y, si quieres, un contacto. Cuando la cuenta esté en cero puedes borrar esos datos.",
    ];
    [ObservableProperty] public partial string Texto { get; set; } = "";
    [ObservableProperty] public partial bool SoloDeuda { get; set; } = true;
    [ObservableProperty] public partial IReadOnlyList<ClienteVista> Clientes { get; private set; } = [];
    [ObservableProperty] public partial ClienteVista? Elegido { get; set; }
    [ObservableProperty] public partial IReadOnlyList<MovimientoVista> Movimientos { get; private set; } = [];
    [ObservableProperty] public partial string TotalDeuda { get; private set; } = "";
    public string? Limite => Elegido is null ? null : $"Límite {Dinero.Formato(Elegido.Cliente.Limite ?? C.N.Ajustes.Numero(ServicioAjustes.LimiteFiado))}";

    partial void OnTextoChanged(string value) => Activar();
    partial void OnSoloDeudaChanged(bool value) => Activar();
    partial void OnElegidoChanged(ClienteVista? value)
    {
        Movimientos = value is null ? [] : [.. C.N.Clientes.Movimientos(value.Cliente.Id).Select(m => new MovimientoVista(m))];
        OnPropertyChanged(nameof(Limite));
    }

    public override void Activar()
    {
        var antes = Elegido?.Cliente.Id;
        Clientes = [.. C.N.Clientes.Buscar(Texto, SoloDeuda).Select(c => new ClienteVista(c))];
        TotalDeuda = Dinero.Formato(C.N.Clientes.Buscar(null, true).Sum(c => Math.Max(0, c.Saldo)));
        Elegido = Clientes.FirstOrDefault(c => c.Cliente.Id == antes) ?? Clientes.FirstOrDefault();
    }

    [RelayCommand] private async Task Nuevo() { if (await P.Mostrar(new CuadroCliente(P, null, Texto)) is > 0 and var id) Mostrar(id); }
    [RelayCommand] private async Task Editar() { if (Elegido is { } e && await P.Mostrar(new CuadroCliente(P, e.Cliente)) is > 0 and var id) Mostrar(id); }

    private void Mostrar(long id)
    {
        SoloDeuda = false;
        Texto = "";
        Activar();
        Elegido = Clientes.FirstOrDefault(c => c.Cliente.Id == id);
    }

    [RelayCommand]
    private async Task Abonar()
    {
        if (Elegido is not { Debe: true } e) return;
        var clave = Guid.NewGuid().ToString("N");
        var pago = await P.Mostrar(new CuadroMonto($"Abono de {e.Nombre}", "¿Cuánto paga?", "Recibir abono")
        { PideMedio = true, Explicacion = $"Debe {Dinero.Formato(e.Cliente.Saldo)}.", Monto = Dinero.Formato(e.Cliente.Saldo)[1..] });
        if (pago is null) return;
        var turno = C.Turno?.Id;
        var (bien, recibe) = await P.Pedir(q => C.N.Clientes.Abonar(q, clave, e.Cliente.Id, pago.Monto, pago.Medio, turno));
        if (!bien) return;
        Activar();
        P.Avisar((recibe == pago.Monto ? "" : $"Recibe {Dinero.Formato(recibe)} en efectivo. ") + (pago.Monto >= e.Cliente.Saldo ? $"{e.Nombre} quedó al día." : $"Abono recibido. {e.Nombre} queda debiendo {Dinero.Formato(e.Cliente.Saldo - pago.Monto)}."));
    }

    [RelayCommand]
    private async Task Borrar()
    {
        if (Elegido is not { } e) return;
        if (!await P.Preguntar($"¿Borrar los datos de {e.Nombre}?", "Se borran su nombre y contacto. Sus boletas quedan, pero sin decir de quién son. No se puede deshacer."
            + (e.Cliente.Saldo < 0 ? $" Ojo: tiene {Dinero.Formato(-e.Cliente.Saldo)} a favor, que se pierden." : ""), "Borrar datos", peligro: true)) return;
        if (await P.Hacer(q => C.N.Clientes.BorrarDatos(q, e.Cliente.Id))) { Elegido = null; Activar(); P.Avisar("Datos borrados."); }
    }
}

// ---------- Caja ----------

public sealed class MovimientoCajaVista(MovimientoCaja m)
{
    public override string ToString() => $"{Hora}, {Detalle}, {Monto}";
    public string Hora => $"{m.Fecha:HH:mm}";
    public string Detalle => m.Tipo switch
    {
        TipoMovimientoCaja.Fondo => "Fondo inicial",
        TipoMovimientoCaja.Ingreso => $"Ingreso: {m.Motivo}",
        TipoMovimientoCaja.Retiro => $"Retiro: {m.Motivo}",
        TipoMovimientoCaja.Abono => "Abono de fiado",
        TipoMovimientoCaja.Devolucion => "Devolución",
        _ => "Venta",
    };
    public string Usuario => m.Usuario;
    public string Monto => m.Monto < 0 ? $"−{Dinero.Formato(-m.Monto)}" : Dinero.Formato(m.Monto);
}

public sealed class TurnoVista(Turno t)
{
    public override string ToString() => $"{Fecha}, {Quien}, {Diferencia}";
    public Turno Turno => t;
    public string Fecha => $"{t.CerradoEn:ddd d 'de' MMMM, HH:mm}";
    public string Quien => $"{t.Caja}, cerró {t.Cerro}";
    public string Diferencia => t.Diferencia switch { 0 => "Cuadró", > 0 and var d => $"Sobró {Dinero.Formato(d)}", { } d => $"Faltó {Dinero.Formato(-d)}", _ => "" };
    public bool Falto => t.Diferencia < 0;
}

public sealed partial class CajaVM(Principal p) : PantallaBase(p)
{
    public override string Titulo => "Caja";
    public override string[] Ayuda =>
    [
        "Al empezar el día abre la caja y anota con cuánto efectivo partes.",
        "Si sacas plata para pagar algo, usa «Retirar». Si agregas sencillo, usa «Ingresar».",
        "Al terminar toca «Cerrar la caja», cuenta los billetes y monedas y recién ahí la app dice si sobra o falta.",
        "La app no muestra cuánto debería haber antes de contar, para que el conteo sea de verdad.",
    ];
    [ObservableProperty, NotifyPropertyChangedFor(nameof(VentasDelTurno))] public partial ResumenTurno? Resumen { get; private set; }
    public string VentasDelTurno => Resumen?.Ventas switch { null or 0 => "Todavía no hay ventas en este turno.", 1 => "1 venta en este turno.", var n => $"{n} ventas en este turno." };
    [ObservableProperty] public partial IReadOnlyList<MovimientoCajaVista> Movimientos { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<TurnoVista> Cierres { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<CajaRegistradora> Cajas { get; private set; } = [];
    public bool VariasCajas => C.Tiene(Capacidades.VariasCajas) && Cajas.Count > 1;
    public bool Abierta => C.CajaAbierta;
    public string Estado => C.Turno is { } t ? $"Abierta {Desde(t)}" : "Está cerrada. Ábrela para empezar a vender.";
    internal static string Desde(Turno t) => $"desde {(t.AbiertoEn.Date == DateTime.Today ? $"las {t.AbiertoEn:HH:mm}" : $"el {t.AbiertoEn:dddd d, HH:mm}")} por {t.Abrio}";
    public CajaRegistradora CajaElegida
    {
        get => Cajas.FirstOrDefault(c => c.Id == C.Caja.Id) ?? C.Caja;
        set { if (value is not null && value.Id != C.Caja.Id) { C.Caja = value; Activar(); } }
    }

    public override void Activar()
    {
        Cajas = C.N.Turnos.Cajas();
        C.LeerTurno();
        Resumen = C.Turno is { } t ? C.N.Turnos.Resumen(t.Id) : null;
        // Las ventas en efectivo no van en la lista: con ellas se sabría lo esperado antes de contar.
        Movimientos = C.Turno is { } x ? [.. C.N.Turnos.Movimientos(x.Id).Where(m => m.Tipo != TipoMovimientoCaja.Venta).Select(m => new MovimientoCajaVista(m))] : [];
        Cierres = [.. C.N.Turnos.Cerrados(40).Select(c => new TurnoVista(c))];
        foreach (var n in new[] { nameof(VariasCajas), nameof(Abierta), nameof(Estado), nameof(CajaElegida) }) OnPropertyChanged(n);
    }

    [RelayCommand]
    private async Task Abrir()
    {
        var fondo = await P.Mostrar(new CuadroMonto("Abrir la caja", "¿Con cuánto efectivo partes?", "Abrir la caja") { AceptaCero = true, Explicacion = "Cuenta los billetes y monedas que hay para dar vuelto." });
        if (fondo is null) return;
        if (await P.Hacer(q => C.N.Turnos.Abrir(q, C.Caja.Id, fondo.Monto))) { Activar(); P.Avisar($"Caja abierta con {Dinero.Formato(fondo.Monto)}."); }
    }

    [RelayCommand] private Task Ingresar() => Mover(true);
    [RelayCommand] private Task Retirar() => Mover(false);

    private async Task Mover(bool entra)
    {
        if (C.Turno is not { } t) return;
        var m = await P.Mostrar(new CuadroMonto(entra ? "Ingresar efectivo" : "Retirar efectivo", entra ? "¿Cuánto entra?" : "¿Cuánto sacas?", entra ? "Ingresar" : "Retirar")
        { PideMotivo = true, Motivos = entra ? ["Sencillo para vuelto", "Aporte del dueño"] : ["Pago a proveedor", "Depósito en el banco", "Gasto del local"] });
        if (m is null) return;
        if (await P.Hacer(q => { if (entra) C.N.Turnos.Ingresar(q, t.Id, m.Monto, m.Motivo); else C.N.Turnos.Retirar(q, t.Id, m.Monto, m.Motivo); })) { Activar(); P.Avisar("Anotado."); }
    }

    [RelayCommand]
    private async Task Cerrar()
    {
        if (C.Turno is not { } t) return;
        if (await P.Mostrar(new CuadroCierre(P, t.Id)) is not { } r) return;
        Activar();
        _ = P.Respaldar(MotivoRespaldo.Cierre);
        await MostrarCierre(r, true);
    }

    [RelayCommand] private Task Ver(TurnoVista v) => MostrarCierre(C.N.Turnos.Resumen(v.Turno.Id), false);

    private Task MostrarCierre(ResumenTurno r, bool recien)
    {
        var d = r.Turno.Diferencia ?? 0;
        return P.Mostrar(new CuadroPapel(P, recien ? "Caja cerrada" : "Cierre de caja", Papeles.Cierre(C.Negocio, r, C.N.Ajustes.Ancho()), $"Cierre {r.Turno.CerradoEn:yyyy-MM-dd HHmm}")
        {
            Destacado = d == 0 ? "La caja cuadró" : d > 0 ? "Sobró" : "Faltó",
            DestacadoMonto = d == 0 ? Dinero.Formato(r.Turno.Contado ?? 0) : Dinero.Formato(Math.Abs(d)),
        });
    }
}

// ---------- Informes ----------

public sealed record BarraDia(string Etiqueta, string Detalle, double Alto, bool MuestraEtiqueta, string? Valor);
public sealed record MedioVista(string Nombre, string Monto, string Parte, double Ancho);
public sealed record MasVendidoVista(int Lugar, string Producto, string Cantidad, string Total);

public sealed partial class InformesVM(Principal p) : PantallaBase(p)
{
    public const double AltoGrafico = 150;
    private ResumenPeriodo? _resumen;
    private IReadOnlyList<VentaPorDia> _dias = [];
    private IReadOnlyList<MasVendido> _mas = [];

    public override string Titulo => "Informes";
    public override string[] Ayuda =>
    [
        "Elige hoy, los últimos 7 días o este mes para ver cuánto se vendió.",
        "«Vendido» ya tiene restadas las devoluciones.",
        "La ganancia es estimada: precio menos costo, sin IVA. Solo cuenta los productos que tienen costo anotado.",
        "La ganancia la ve solo el dueño, con su PIN.",
    ];
    [ObservableProperty] public partial Periodo Periodo { get; set; } = Periodo.Hoy;
    [ObservableProperty] public partial string Vendido { get; private set; } = "";
    [ObservableProperty] public partial string Ventas { get; private set; } = "";
    [ObservableProperty] public partial string Promedio { get; private set; } = "";
    [ObservableProperty] public partial string Devuelto { get; private set; } = "";
    [ObservableProperty] public partial string? Ganancia { get; private set; }
    [ObservableProperty] public partial string? NotaGanancia { get; private set; }
    [ObservableProperty] public partial string? Merma { get; private set; }
    [ObservableProperty] public partial IReadOnlyList<BarraDia> Barras { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<MedioVista> Medios { get; private set; } = [];
    [ObservableProperty] public partial IReadOnlyList<MasVendidoVista> Mas { get; private set; } = [];
    public bool HayBarras => Barras.Count > 1;
    public bool Vacio => _resumen is { Ventas: 0 };

    partial void OnPeriodoChanged(Periodo value) => Activar();

    public override void Activar()
    {
        var (desde, hasta) = Periodo.Rango();
        _resumen = C.N.Informes.Resumen(C.Quien, desde, hasta);
        _dias = C.N.Informes.PorDia(desde, hasta);
        _mas = C.N.Informes.MasVendidos(desde, hasta);
        Vendido = Dinero.Formato(_resumen.Neto);
        Ventas = _resumen.Ventas.ToString("#,0");
        Promedio = Dinero.Formato(_resumen.Promedio);
        Devuelto = Dinero.Formato(_resumen.Devuelto);
        Ganancia = _resumen.Ganancia is { } g ? Dinero.Formato(g) : null;
        NotaGanancia = _resumen.LineasSinCosto > 0 ? $"Faltan costos en {_resumen.LineasSinCosto} ventas de productos." : null;
        Merma = _resumen.Merma is > 0 and var m ? Dinero.Formato(m) : null;

        var porDia = _dias.ToDictionary(d => d.Dia);
        var maximo = Math.Max(1, _dias.Count == 0 ? 1 : _dias.Max(d => d.Total));
        var dias = hasta.DayNumber - desde.DayNumber + 1;
        var mejor = _dias.Count == 0 ? (DateOnly?)null : _dias.MaxBy(d => d.Total)!.Dia;
        Barras = dias is < 2 or > 31 ? [] : [.. Enumerable.Range(0, dias).Select(i =>
        {
            var dia = desde.AddDays(i);
            var (n, total) = porDia.TryGetValue(dia, out var d) ? (d.Ventas, d.Total) : (0, 0);
            return new BarraDia(dias <= 7 ? $"{dia:ddd d}" : $"{dia.Day}", $"{dia:dddd d 'de' MMMM}: {Dinero.Formato(total)} en {n} ventas",
                total <= 0 ? 0 : Math.Max(3, AltoGrafico * total / maximo), dias <= 7 || dia.Day % 5 == 1 || dias < 12, dias <= 7 || dia == mejor ? Dinero.Formato(total) : null);
        })];
        var suma = Math.Max(1, _resumen.PorMedio.Values.Sum());
        Medios = [.. _resumen.PorMedio.Where(x => x.Value > 0).OrderByDescending(x => x.Value).Select(x => new MedioVista(Dominio.Medios.Nombre(x.Key), Dinero.Formato(x.Value), $"{Math.Round(100.0 * x.Value / suma)} %", 240.0 * x.Value / suma))];
        Mas = [.. _mas.Select((x, i) => new MasVendidoVista(i + 1, x.Producto, Cantidades.Formato(x.CantidadMil, x.Unidad), Dinero.Formato(x.Total)))];
        OnPropertyChanged(nameof(HayBarras));
        OnPropertyChanged(nameof(Vacio));
    }

    [RelayCommand]
    private async Task VerGanancia()
    {
        var (desde, hasta) = Periodo.Rango();
        var (bien, r) = await P.Pedir(q => C.N.Informes.Resumen(q, desde, hasta) is { Ganancia: not null } con ? con : throw new FaltaPermisoException(Permiso.VerGanancias, "Las ganancias las ve solo el dueño. Escribe su PIN."));
        if (bien) Ganancia = Dinero.Formato(r!.Ganancia!.Value);
    }

    [RelayCommand]
    private Task Exportar() => P.Intentar(() =>
    {
        if (_resumen is null || Archivos.Guardar($"Ventas {Periodo.ToString().ToLowerInvariant()} {DateTime.Now:yyyy-MM-dd}.xlsx", "Excel|*.xlsx|Texto separado por punto y coma|*.csv") is not { } ruta) return;
        var filas = new List<IReadOnlyList<object?>>();
        filas.AddRange(_dias.Select(d => (IReadOnlyList<object?>)[$"{d.Dia:yyyy-MM-dd}", (long)d.Ventas, d.Total]));
        filas.Add(["Vendido menos devoluciones", (long)_resumen.Ventas, _resumen.Neto]);
        filas.Add(["IVA incluido", null, _resumen.Iva]);
        if (_resumen.Ganancia is { } g) filas.Add(["Ganancia estimada", null, g]);
        filas.AddRange(_resumen.PorMedio.Select(m => (IReadOnlyList<object?>)[Dominio.Medios.Nombre(m.Key), null, m.Value]));
        filas.AddRange(_mas.Select(m => (IReadOnlyList<object?>)[$"{m.Producto} ({Cantidades.Formato(m.CantidadMil, m.Unidad)})", null, m.Total]));
        Planillas.Guardar(ruta, new Hoja("Ventas", ["Detalle", "Ventas", "Monto"], filas));
        P.Avisar("Informe guardado.");
    });
}
