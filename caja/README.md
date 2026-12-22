# Caja

Punto de venta de escritorio para negocios chicos. Funciona sin internet en Windows
10 y 11, y está pensada para alguien que atiende un local y casi no usa computador.

![Pantalla de venta de un almacén](docs/capturas/vender-almacen.png)

> **La boleta es una simulación, sin validez tributaria.** La app no emite documentos
> al SII ni cobra con tarjeta: solo registra el medio de pago.

## Qué hace

- **Vender** con mouse, pantalla táctil, teclado o lector de código de barras. Venta
  por unidad, kilo, metro o litro, descuentos y ventas en espera.
- **Cobrar** en efectivo con vuelto y redondeo a la decena, tarjeta, transferencia,
  fiado o varias formas a la vez.
- **Boleta simulada** en pantalla, PDF e impresora de 58 u 80 mm. Historial con
  búsqueda, anulación y devolución parcial.
- **Caja** por turnos: se cuenta el efectivo antes de ver cuánto debía haber.
- **Fiado**, con abonos, límite y antigüedad de la deuda.
- **Productos**, stock, compras, vencimientos, merma, importación y exportación en
  CSV y Excel.
- **Informes** del día, la semana y el mes, con ganancia estimada.
- **Dueño y cajero** con PIN, bloqueo por intentos y registro de acciones sensibles.
- **Práctica guiada** con datos separados, ayuda en cada pantalla y guía en papel.
- **Respaldos** automáticos y revisados, con segunda carpeta opcional.

El rubro (almacén, ferretería, pescadería, comida rápida u otro) solo decide qué
funciones parten encendidas. Todo se cambia después en Ajustes.

| Ferretería | Comida rápida |
| --- | --- |
| ![Venta por metro en una ferretería](docs/capturas/vender-ferreteria.png) | ![Botones grandes en comida rápida](docs/capturas/vender-comida-rapida.png) |

## Abrirla

Al abrir `Caja.exe` a secas por primera vez, la pantalla inicial ofrece cinco negocios
de prueba y, aparte, **Usarla en mi negocio**, que parte de cero.

![Pantalla inicial con los negocios de prueba](docs/capturas/inicio.png)

Para ir directo a uno, con la carpeta ya publicada:

```powershell
.\publicado\Caja\Caja.exe --demo Almacen
```

`--demo` abre un negocio ficticio. Acepta `Almacen`, `Ferreteria`, `Pescaderia`,
`ComidaRapida` y `Otro`. Cada uno tiene una sola carpeta, `%USERPROFILE%\Caja-demo\<rubro>`,
sin importar qué copia del programa se abra: así lo que se vende en la demostración
aparece siempre. Con `--datos <carpeta>` se usa otra. La entrada muestra estos PIN,
solo si los datos son de demostración:

| Persona | PIN |
| --- | --- |
| Marta, dueña | `2580` |
| Benjamín, cajero | `1470` |

Sin `--demo` ni `--datos` usa `%LOCALAPPDATA%\Caja`, o la variable `CAJA_DATOS`. Si
hay datos de cuando la app se llamaba Caja de Barrio, sigue con ellos donde están.

## Desarrollar

Necesitas Windows y el SDK de .NET 10. Las carpetas `datos-prueba/` y `publicado/`
están fuera de git.

```powershell
dotnet run --project src\Caja.Escritorio -- --datos .\datos-prueba\almacen --demo Almacen
```

```powershell
dotnet test tests\Caja.Pruebas
```

```powershell
dotnet test tests\Caja.PruebasEscritorio
```

La prueba de carga (10.000 productos y 100.000 ventas) está en la categoría `Carga`.
Para saltarla agrega `--filter "Tipo!=Carga"`.

### Publicar

```powershell
.\scripts\publicar.ps1
```

Corre las pruebas y deja en `publicado/` la carpeta portable y el `.zip`, con su
SHA-256. La carpeta lleva su propio runtime de .NET: el computador del negocio no
instala nada. Usa `-Dotnet <ruta>` si el SDK no está en el PATH. La versión se cambia
solo en `Directory.Build.props`.

## Cómo está hecha

| Carpeta | Qué tiene |
| --- | --- |
| `src/Caja.Dominio` | Reglas sin base ni pantalla: dinero, IVA, redondeo, cantidades, devoluciones, permisos, comprobante |
| `src/Caja.Datos` | SQLite: esquema y migraciones, ventas, turnos, stock, respaldos, importación |
| `src/Caja.Escritorio` | WPF: pantallas, cuadros, impresión, PDF y guía de práctica |
| `tests/Caja.Pruebas` | Dominio, datos, seguridad, corte a mitad de venta y carga |
| `tests/Caja.PruebasEscritorio` | Lo que pasa entre pantallas y cuadros |
| `tests/Caja.Corte` | Proceso que se mata a mitad de una venta |

Decisiones que conviene conocer antes de tocar el código:

- **Dinero en pesos enteros y cantidades en milésimas.** Nunca `double` ni `float`.
- **Una venta es una transacción**, con una clave que impide cobrarla dos veces.
- **Los movimientos de caja y stock no se editan ni borran**: lo impiden triggers de
  la base. Una anulación agrega el movimiento contrario.
- **Los permisos se revisan en la capa de datos**, no solo en la pantalla. El PIN del
  dueño autoriza una acción, no la sesión.
- **La emisión está detrás de `IEmisorComprobantes`** para conectar más adelante un
  proveedor autorizado. Hoy solo existe el emisor simulado.
- **Los PIN de la entrada salen de una marca que solo pone `Demostracion`** al crear sus
  datos. Un negocio real no la tiene y quien cambia su PIN sale de la lista.
- **El turno es de la caja**, no de la persona ni de la sesión: cerrar la app no lo cierra.
- **Los respaldos usan el mecanismo de SQLite** y se revisan antes de darse por buenos.

Dependencias, todas con licencia que permite uso comercial:
[docs/LICENCIAS.txt](docs/LICENCIAS.txt).

## Documentación

- [Manual](docs/manual.md): instalar, capacitar, respaldar, cambiar de computador y actualizar.
- [Diseño](docs/diseno.md): paleta, letra, medidas e íconos.
- [Informe](docs/informe.md): decisiones, pruebas y límites pendientes.

## Datos personales

De cada cliente se guarda solo el nombre y un contacto opcional, y se pueden borrar.
**La base y los respaldos no van cifrados**: hay que proteger el equipo con clave de
Windows y, si se puede, BitLocker. El registro de errores no guarda datos del negocio.
