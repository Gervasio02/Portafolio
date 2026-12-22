using Caja.Datos;
using Caja.Dominio;

// Ayuda para las pruebas: vende sin parar hasta que lo matan, para comprobar que un corte no deja ventas a medias.
var carpeta = new CarpetaDatos(args[0]);
using var n = Nucleo.Abrir(carpeta, iteracionesPin: 1000);
var quien = new Operador(n.Usuarios.Listar()[0].Id);
var turno = n.Turnos.Abierto(1)!;
var producto = n.Catalogo.Buscar(new FiltroProductos(Limite: 1))[0];
Console.WriteLine("vendiendo");
while (true)
{
    var carrito = new Carrito();
    for (var i = 0; i < 40; i++)
        carrito.Agregar(new LineaCarrito { ProductoId = producto.Id, Descripcion = producto.Nombre, PrecioBase = producto.Precio, Nota = $"{i}" });
    n.Ventas.Cobrar(quien, new SolicitudCobro(Guid.NewGuid().ToString(), turno.Id, carrito, [new PagoIngresado(MedioPago.Efectivo, carrito.Total + 10)]));
}
