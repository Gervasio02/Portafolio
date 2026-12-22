using Caja.Dominio;
using U = Caja.Dominio.Unidad;

namespace Caja.Datos;

/// <summary>Categorías y productos de ejemplo por rubro. Nombres genéricos, códigos y precios inventados.</summary>
public static class Semillas
{
    private sealed record Ej(string Nombre, long Precio, long Costo, decimal Stock, decimal Minimo, U Unidad = U.Unidad, bool Favorito = false,
        string? Medida = null, int? VenceEnDias = null, bool SinStock = false);

    /// <summary>Código EAN-13 inventado, con dígito verificador correcto para que lo acepte cualquier lector.</summary>
    internal static string Codigo(int n)
    {
        var doce = $"7800000{n:00000}";
        var suma = doce.Select((c, i) => (c - '0') * (i % 2 == 0 ? 1 : 3)).Sum();
        return doce + (10 - suma % 10) % 10;
    }

    public static void Sembrar(Nucleo nucleo, Operador quien, Rubro rubro)
    {
        var bd = nucleo.Bd;
        var ids = bd.Escribir(cn =>
        {
            var creados = new Dictionary<string, long>();
            var n = 1;
            foreach (var (categoria, productos) in Para(rubro))
                foreach (var e in productos)
                {
                    var conCodigo = rubro is Rubro.Almacen or Rubro.Ferreteria or Rubro.Otro && e.Unidad == U.Unidad && !e.SinStock;
                    var id = ServicioCatalogo.Guardar(cn, bd.Ahora, quien, new DatosProducto
                    {
                        Nombre = e.Nombre, Categoria = categoria, CodigoBarras = conCodigo ? Codigo(n) : null, Unidad = e.Unidad,
                        Precio = e.Precio, Costo = e.Costo, Medida = e.Medida, ControlaStock = !e.SinStock,
                        StockInicialMil = (long)(e.Stock * 1000), MinimoMil = (long)(e.Minimo * 1000), Favorito = e.Favorito, EsEjemplo = true,
                    });
                    if (e.VenceEnDias is { } dias)
                        cn.Ejecutar("INSERT INTO lotes (producto_id, vence, restante_mil) VALUES ($p, $v, $q)",
                            ("p", id), ("v", DateOnly.FromDateTime(bd.Ahora).AddDays(dias)), ("q", (long)(e.Stock * 1000)));
                    creados[e.Nombre] = id;
                    n++;
                }
            return creados;
        });
        if (rubro == Rubro.ComidaRapida) SembrarAgregados(nucleo, quien, ids);
    }

    private static void SembrarAgregados(Nucleo nucleo, Operador quien, Dictionary<string, long> ids)
    {
        var agregados = new (string Nombre, long Precio)[] { ("Palta", 800), ("Queso", 700), ("Huevo", 600), ("Tocino", 900), ("Ají verde", 300), ("Sin mayo", 0) }
            .Select(a => nucleo.Catalogo.GuardarAgregado(quien, null, a.Nombre, a.Precio)).ToList();
        foreach (var nombre in new[] { "Completo italiano", "Completo dinámico", "Churrasco", "Hamburguesa", "Papas fritas grandes" })
        {
            var p = nucleo.Catalogo.PorId(ids[nombre])!;
            nucleo.Catalogo.Guardar(quien, new DatosProducto
            {
                Id = p.Id, Nombre = p.Nombre, Categoria = p.Categoria, Unidad = p.Unidad, Precio = p.Precio, Costo = p.Costo,
                ControlaStock = p.ControlaStock, MinimoMil = p.MinimoMil, Favorito = p.Favorito, EsEjemplo = true,
                Agregados = nombre.StartsWith("Papas", StringComparison.Ordinal) ? [agregados[1], agregados[3]] : agregados,
            });
        }
        ItemCombo Item(string nombre) => new(ids[nombre], nombre, Cantidades.Una);
        nucleo.Catalogo.Guardar(quien, new DatosProducto { Nombre = "Combo completo + bebida", Categoria = "Combos", Precio = 3500, Favorito = true, EsEjemplo = true, Combo = [Item("Completo italiano"), Item("Bebida en lata")] });
        nucleo.Catalogo.Guardar(quien, new DatosProducto { Nombre = "Combo churrasco con papas", Categoria = "Combos", Precio = 6500, Favorito = true, EsEjemplo = true, Combo = [Item("Churrasco"), Item("Papas fritas chicas"), Item("Bebida en lata")] });
    }

    private static (string Categoria, Ej[] Productos)[] Para(Rubro rubro) => rubro switch
    {
        Rubro.Almacen =>
        [
            ("Panadería", [
                new("Marraqueta", 2190, 1500, 25, 5, U.Kilo, true), new("Hallulla", 2290, 1550, 18, 5, U.Kilo, true),
                new("Pan de molde blanco", 2490, 1750, 12, 4, VenceEnDias: 6), new("Queque de vainilla", 1990, 1300, 6, 2, VenceEnDias: 9)]),
            ("Abarrotes", [
                new("Arroz grado 2, 1 kg", 1490, 1080, 40, 10, Favorito: true), new("Azúcar, 1 kg", 1390, 1050, 36, 10), new("Aceite vegetal, 900 ml", 2390, 1790, 24, 6),
                new("Fideos spaghetti, 400 g", 890, 590, 48, 12), new("Salsa de tomate, 200 g", 590, 380, 60, 15), new("Harina sin polvos, 1 kg", 1290, 930, 22, 6),
                new("Té en bolsitas, 100 un", 2590, 1850, 15, 4), new("Café instantáneo, 170 g", 5490, 4100, 9, 3), new("Sal fina, 1 kg", 590, 350, 20, 5),
                new("Porotos, 1 kg", 2690, 1950, 14, 4), new("Atún en agua, 160 g", 1290, 890, 34, 10)]),
            ("Bebidas", [
                new("Bebida cola, 1,5 L", 1890, 1350, 30, 8, Favorito: true), new("Bebida naranja, 1,5 L", 1890, 1350, 18, 8), new("Agua mineral, 1,6 L", 1090, 690, 26, 8),
                new("Jugo en caja, 1 L", 1190, 780, 20, 6, VenceEnDias: 60), new("Bebida individual, 350 ml", 900, 560, 48, 12, Favorito: true)]),
            ("Lácteos y fiambres", [
                new("Leche entera, 1 L", 1150, 850, 36, 12, Favorito: true, VenceEnDias: 12), new("Yogur frutilla", 390, 250, 40, 12, VenceEnDias: 4),
                new("Mantequilla, 250 g", 2690, 2050, 10, 4, VenceEnDias: 35), new("Queso laminado", 9990, 7200, 6, 1.5m, U.Kilo, true), new("Jamón de pierna", 7990, 5600, 5, 1.5m, U.Kilo, true),
                new("Huevos, bandeja 12", 3290, 2500, 14, 4, VenceEnDias: 18)]),
            ("Aseo", [
                new("Papel higiénico, 4 rollos", 2290, 1600, 20, 6), new("Detergente, 800 g", 2990, 2150, 11, 4), new("Cloro, 1 L", 1190, 750, 16, 5), new("Lavalozas, 500 ml", 1490, 980, 3, 5)]),
            ("Confites", [
                new("Galletas de vino", 690, 430, 30, 8), new("Chocolate de leche, 100 g", 1590, 1050, 18, 6), new("Papas fritas, 200 g", 1990, 1390, 16, 6), new("Caramelo a granel", 5990, 3600, 4, 1, U.Kilo)]),
            ("Verduras", [
                new("Tomate", 1490, 900, 20, 5, U.Kilo, true), new("Papa", 990, 580, 35, 8, U.Kilo, true), new("Cebolla", 1090, 620, 22, 5, U.Kilo), new("Palta hass", 4990, 3400, 9, 3, U.Kilo), new("Lechuga", 1290, 700, 12, 4)]),
        ],
        Rubro.Ferreteria =>
        [
            ("Tornillos y clavos", [
                new("Tornillo madera", 45, 18, 1200, 200, Medida: "6 x 1\"", Favorito: true), new("Tornillo madera", 60, 25, 900, 200, Medida: "8 x 1 1/2\""),
                new("Tornillo volcanita", 25, 10, 2000, 400, Medida: "6 x 1 1/4\"", Favorito: true), new("Clavo corriente", 2490, 1600, 18, 4, U.Kilo, true, "2 1/2\""),
                new("Clavo corriente", 2490, 1600, 12, 4, U.Kilo, Medida: "4\""), new("Tarugo plástico", 40, 15, 800, 150, Medida: "8 mm")]),
            ("Gasfitería", [
                new("Tubo PVC sanitario", 2190, 1450, 48, 12, U.Metro, true, "110 mm"), new("Tubo PVC presión", 990, 620, 60, 12, U.Metro, Medida: "20 mm"),
                new("Codo PVC 90°", 490, 260, 80, 20, Medida: "20 mm"), new("Teflón", 590, 310, 70, 15, Medida: "1/2\" x 10 m"), new("Llave de paso", 5990, 3900, 14, 4, Medida: "1/2\""),
                new("Flexible para lavamanos", 2990, 1850, 2, 5, Medida: "40 cm")]),
            ("Electricidad", [
                new("Cable eléctrico", 690, 420, 180, 40, U.Metro, true, "1,5 mm"), new("Cable eléctrico", 990, 640, 140, 40, U.Metro, Medida: "2,5 mm"),
                new("Enchufe doble", 3490, 2200, 20, 5), new("Interruptor simple", 2290, 1400, 22, 5), new("Ampolleta LED", 1690, 990, 45, 12, Medida: "9 W", Favorito: true), new("Huincha aisladora", 1190, 690, 30, 8, Medida: "19 mm x 10 m")]),
            ("Construcción", [
                new("Cemento, saco 25 kg", 4990, 3950, 40, 10, Favorito: true), new("Arena fina", 90, 45, 900, 150, U.Kilo), new("Yeso, saco 25 kg", 6490, 5100, 12, 4),
                new("Fierro estriado", 1290, 890, 96, 24, U.Metro, Medida: "8 mm"), new("Malla de gallinero", 1990, 1250, 45, 10, U.Metro, Medida: "1 m de alto"), new("Pino cepillado", 1590, 1050, 64, 15, U.Metro, Medida: "2 x 3\"")]),
            ("Pintura", [
                new("Látex blanco, galón", 15990, 11200, 9, 3), new("Esmalte al agua, 1/4 galón", 7990, 5400, 11, 3), new("Diluyente, 1 L", 2990, 1900, 15, 4), new("Brocha", 2190, 1200, 18, 5, Medida: "3\""), new("Rodillo chiporro", 3490, 2100, 10, 3, Medida: "18 cm")]),
            ("Herramientas", [
                new("Martillo carpintero", 8990, 5800, 6, 2, Medida: "16 oz"), new("Huincha de medir", 4990, 2900, 12, 3, Medida: "5 m"), new("Destornillador cruz", 2990, 1700, 14, 4, Medida: "PH2"), new("Alicate universal", 6990, 4300, 7, 2, Medida: "8\"")]),
        ],
        Rubro.Pescaderia =>
        [
            ("Pescados", [
                new("Merluza entera", 3990, 2500, 22, 5, U.Kilo, true, VenceEnDias: 2), new("Filete de merluza", 7990, 5200, 9, 3, U.Kilo, true, VenceEnDias: 2), new("Reineta entera", 5990, 3900, 16, 4, U.Kilo, true, VenceEnDias: 2),
                new("Salmón, filete", 13990, 9800, 11, 3, U.Kilo, true, VenceEnDias: 3), new("Congrio, trozos", 10990, 7600, 7, 2, U.Kilo, VenceEnDias: 2), new("Jurel entero", 2490, 1400, 18, 4, U.Kilo, VenceEnDias: 1), new("Sierra", 4490, 2900, 8, 3, U.Kilo, VenceEnDias: 2)]),
            ("Mariscos", [
                new("Chorito maltón", 2490, 1500, 30, 8, U.Kilo, true, VenceEnDias: 2), new("Almeja", 3990, 2500, 20, 5, U.Kilo, true, VenceEnDias: 2), new("Camarón con cáscara", 11990, 8200, 6, 2, U.Kilo, VenceEnDias: 3),
                new("Macha", 12990, 9100, 3, 1, U.Kilo, VenceEnDias: 1), new("Piure, unidad", 1500, 900, 24, 6), new("Jaiba cocida", 3500, 2200, 12, 4, VenceEnDias: 2)]),
            ("Congelados", [
                new("Kanikama, 250 g", 2290, 1500, 18, 5, VenceEnDias: 120), new("Camarón cocido, 500 g", 7490, 5300, 12, 4, VenceEnDias: 150), new("Surtido de mariscos, 500 g", 4990, 3300, 14, 4, VenceEnDias: 140)]),
            ("Para acompañar", [
                new("Limón", 1990, 1100, 15, 4, U.Kilo, true), new("Cilantro, atado", 700, 350, 20, 5, VenceEnDias: 3), new("Cebolla", 1090, 620, 14, 4, U.Kilo), new("Ajo, cabeza", 400, 180, 40, 10)]),
        ],
        Rubro.ComidaRapida =>
        [
            ("Completos", [
                new("Completo italiano", 2500, 1100, 0, 0, Favorito: true, SinStock: true), new("Completo dinámico", 2800, 1250, 0, 0, Favorito: true, SinStock: true), new("As italiano", 3900, 1900, 0, 0, SinStock: true), new("Vienesa sola", 1500, 600, 0, 0, SinStock: true)]),
            ("Sándwiches", [
                new("Churrasco", 4500, 2200, 0, 0, Favorito: true, SinStock: true), new("Hamburguesa", 4200, 2000, 0, 0, Favorito: true, SinStock: true), new("Barros Luco", 4800, 2350, 0, 0, SinStock: true), new("Ave palta", 3800, 1800, 0, 0, SinStock: true)]),
            ("Papas y fritos", [
                new("Papas fritas chicas", 1800, 700, 0, 0, Favorito: true, SinStock: true), new("Papas fritas grandes", 2900, 1150, 0, 0, SinStock: true), new("Salchipapas", 3500, 1500, 0, 0, Favorito: true, SinStock: true), new("Empanada de queso", 1500, 650, 40, 10), new("Sopaipilla", 400, 130, 80, 20, Favorito: true)]),
            ("Para tomar", [
                new("Bebida en lata", 1200, 620, 96, 24, Favorito: true), new("Agua mineral, 500 ml", 1000, 450, 48, 12), new("Jugo natural", 2000, 800, 0, 0, SinStock: true), new("Café", 1000, 300, 0, 0, SinStock: true), new("Té", 800, 200, 0, 0, SinStock: true)]),
        ],
        _ =>
        [
            ("Productos", [
                new("Producto de ejemplo A", 1000, 600, 20, 5, Favorito: true), new("Producto de ejemplo B", 2500, 1500, 12, 3, Favorito: true), new("Producto por kilo", 3990, 2500, 10, 2, U.Kilo, true), new("Producto por metro", 1290, 800, 30, 5, U.Metro)]),
            ("Servicios", [
                new("Servicio corto", 5000, 0, 0, 0, SinStock: true, Favorito: true), new("Servicio completo", 12000, 0, 0, 0, SinStock: true)]),
        ],
    };
}

/// <summary>Reloj que se puede mover: sirve para fabricar semanas de ventas ficticias y para las pruebas.</summary>
public sealed class RelojManual(DateTimeOffset inicio) : TimeProvider
{
    public DateTimeOffset Actual { get; set; } = inicio;
    public override DateTimeOffset GetUtcNow() => Actual.ToUniversalTime();
    public void Avanzar(TimeSpan cuanto) => Actual += cuanto;
}

/// <summary>Negocio ficticio con semanas de historia, para mostrar la app. Usa los mismos servicios que una venta real.</summary>
public static class Demostracion
{
    public const string PinDueno = "2580";
    public const string PinCajero = "1470";

    internal static PerfilDemo Perfil(long id, Rol rol) => rol == Rol.Dueno ? new(id, "Dueña", PinDueno) : new(id, "Cajero", PinCajero);

    public static void Crear(CarpetaDatos carpeta, Rubro rubro, int dias = 21, int semilla = 7, DateTime? fecha = null)
    {
        // Con respaldos y sin base, es un negocio que perdió sus datos: hay que ofrecer recuperarlos, no taparlos.
        if (carpeta.HayRespaldos || File.Exists(carpeta.Base) || File.Exists(carpeta.Base + "-wal")) throw new ReglaException("Esa carpeta ya tiene datos. Usa una carpeta vacía para la demostración.");
        var azar = new Random(semilla);
        var hoy = new DateTimeOffset((fecha ?? DateTime.Today).Date.AddHours(9));
        var reloj = new RelojManual(hoy.AddDays(-dias));
        // Se arma aparte y se pone en su lugar al final: si se corta la luz a la mitad, no queda un negocio a medias.
        var armado = Path.Combine(carpeta.Raiz, ".caja-demo-preparando");
        if (Directory.Exists(armado)) Directory.Delete(armado, true);
        using (var n = Nucleo.Abrir(new CarpetaDatos(armado), reloj)) Llenar(n, reloj, hoy, azar, rubro, dias);
        File.Move(Path.Combine(armado, "caja.db"), carpeta.Base);
        foreach (var respaldo in Directory.GetFiles(Path.Combine(armado, "respaldos")))
        {
            Directory.CreateDirectory(carpeta.Respaldos);
            File.Move(respaldo, Path.Combine(carpeta.Respaldos, Path.GetFileName(respaldo)), true);
        }
        Directory.Delete(armado, true);
    }

    public static string Nombre(Rubro rubro) => Datos(rubro).Nombre;

    private static (string Nombre, string Direccion, string Giro) Datos(Rubro rubro) => rubro switch
    {
        Rubro.Almacen => ("Almacén Don Lucho", "Pasaje Los Aromos 245", "Abarrotes y verduras"),
        Rubro.Ferreteria => ("Ferretería La Tuerca", "Avenida Ejemplo 1180", "Ferretería y materiales"),
        Rubro.Pescaderia => ("Pescadería Caleta Sur", "Costanera Ficticia 32", "Pescados y mariscos"),
        Rubro.ComidaRapida => ("El Carrito de la Esquina", "Plaza Inventada s/n", "Comida al paso"),
        _ => ("Bazar Todo Junto", "Calle de Ejemplo 100", "Ventas varias"),
    };

    private static void Llenar(Nucleo n, RelojManual reloj, DateTimeOffset hoy, Random azar, Rubro rubro, int dias)
    {
        var (nombre, direccion, giro) = Datos(rubro);
        n.Ajustes.GuardarNegocio(null, new Negocio(nombre, direccion, giro, rubro, Rubros.Iniciales(rubro)));
        var (dueno, _) = n.Usuarios.CrearPrimerDueno("Marta", PinDueno);
        var jefa = new Operador(dueno.Id);
        var cajero = new Operador(n.Usuarios.Crear(jefa, "Benjamín", Rol.Cajero, PinCajero).Id);
        n.Usuarios.MarcarDemostracion(jefa.UsuarioId, cajero.UsuarioId);
        Semillas.Sembrar(n, jefa, rubro);
        if (rubro == Rubro.Almacen) n.Turnos.AgregarCaja(jefa, "Caja 2");
        var clientes = new[] { ("Rosa Ejemplo", "Casa 14"), ("Pedro Ficticio", (string?)null), ("Junta de Vecinos", "sede"), ("Carla Inventada", null) }
            .Select(c => n.Clientes.Guardar(jefa, null, c.Item1, c.Item2, null)).ToArray();
        var productos = n.Catalogo.Buscar(new FiltroProductos(Limite: 200));
        var frecuentes = productos.Where(p => p.Favorito).ToList();

        for (var dia = 0; dia < dias; dia++)
        {
            reloj.Actual = hoy.AddDays(dia - dias);
            var turno = n.Turnos.Abrir(cajero, 1, 40_000);
            var ventas = azar.Next(6, 13) + (reloj.Actual.DayOfWeek is DayOfWeek.Friday or DayOfWeek.Saturday ? 5 : 0);
            for (var v = 0; v < ventas; v++)
            {
                reloj.Avanzar(TimeSpan.FromMinutes(azar.Next(12, 45)));
                Vender(n, cajero, turno.Id, azar, frecuentes, productos, clientes);
            }
            foreach (var pedido in n.Ventas.Pedidos()) n.Ventas.CambiarEstado(cajero, pedido.VentaId, EstadoPedido.Entregado);
            if (dia % 4 == 2)
                foreach (var c in n.Clientes.Buscar(soloConDeuda: true).Take(2))
                    n.Clientes.Abonar(cajero, $"abono-{dia}-{c.Id}", c.Id, Math.Min(c.Saldo, Math.Max(1000, c.Saldo / 2000 * 1000)), MedioPago.Efectivo, turno.Id);
            if (dia % 5 == 1) n.Turnos.Retirar(cajero, turno.Id, 10_000, "Pago a proveedor");
            if (dia % 7 == 3 && n.Ventas.Buscar(new FiltroVentas(Limite: 1)) is [var ultima])
                n.Ventas.Devolver(jefa, $"dev-{dia}", ultima.Id, turno.Id, "Producto en mal estado", false);
            reloj.Actual = hoy.AddDays(dia - dias).AddHours(12);
            var esperado = n.Bd.Leer(cn => ServicioTurnos.EfectivoEnCaja(cn, turno.Id));
            n.Turnos.Cerrar(cajero, turno.Id, esperado + azar.Next(6) switch { 0 => -500, 1 => 200, _ => 0 }, "");
            if (dia % 2 == 1) Reponer(n, jefa, dia, dias - dia <= 4);
        }
        // Los que quedaron sin reponer terminan con un poco, para que el aviso sea creíble.
        var justos = n.Catalogo.Buscar(new FiltroProductos(Limite: 200)).Where(p => p.ControlaStock && p.StockMil < 0)
            .Select(p => new LineaCompra(p.Id, -p.StockMil / 1000 * 1000 + 2000, p.Costo, null)).ToList();
        if (justos.Count > 0) n.Inventario.Comprar(jefa, "compra-final", "Distribuidora de Ejemplo", "F-1999", justos);
        reloj.Actual = DateTimeOffset.Now;
        n.Respaldos.Respaldar(MotivoRespaldo.Diario);
    }

    private static void Reponer(Nucleo n, Operador jefa, int dia, bool alFinal)
    {
        var lineas = n.Catalogo.Buscar(new FiltroProductos(Limite: 200)).Where(p => p.ControlaStock && p.StockMil < p.MinimoMil * 3 && p.MinimoMil > 0 && (!alFinal || p.Id % 9 != 4)) // alguno queda sin reponer, para que se vea el aviso
            .Select(p => new LineaCompra(p.Id, p.MinimoMil * 4, p.Costo, null)).ToList();
        if (lineas.Count > 0) n.Inventario.Comprar(jefa, $"compra-{dia}", "Distribuidora de Ejemplo", $"F-{1000 + dia}", lineas);
    }

    private static void Vender(Nucleo n, Operador quien, long turnoId, Random azar, List<Producto> frecuentes, IReadOnlyList<Producto> todos, long[] clientes)
    {
        var carrito = new Carrito();
        for (var i = azar.Next(1, 6); i > 0; i--)
        {
            var p = azar.Next(10) < 7 ? frecuentes[azar.Next(frecuentes.Count)] : todos[azar.Next(todos.Count)];
            carrito.Agregar(new LineaCarrito
            {
                ProductoId = p.Id, Descripcion = p.Medida is null ? p.Nombre : $"{p.Nombre} {p.Medida}", Unidad = p.Unidad, PrecioBase = p.Precio,
                CantidadMil = p.Unidad == U.Unidad ? azar.Next(1, p.Precio < 100 ? 40 : 4) * 1000 : azar.Next(4, 45) * 50,
            });
        }
        var medio = azar.Next(20) switch { < 10 => MedioPago.Efectivo, < 16 => MedioPago.Tarjeta, < 18 => MedioPago.Transferencia, _ => MedioPago.Fiado };
        if (carrito.Total == 0) return;
        if (medio == MedioPago.Fiado && carrito.Total > 12_000) medio = MedioPago.Tarjeta;
        var recibido = medio == MedioPago.Efectivo ? Cobro.BilletesSugeridos(Redondeo.Efectivo(carrito.Total)).FirstOrDefault(carrito.Total + 10) : carrito.Total;
        try
        {
            n.Ventas.Cobrar(quien, new SolicitudCobro(Guid.NewGuid().ToString(), turnoId, carrito, [new PagoIngresado(medio, recibido)],
                medio == MedioPago.Fiado ? clientes[azar.Next(clientes.Length)] : null));
        }
        catch (FaltaPermisoException) { /* Fiado sobre el límite: en la demostración esa venta no se hace. */ }
    }
}
