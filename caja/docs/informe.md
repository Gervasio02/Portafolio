# Caja (diciembre de 2026)

Hasta la versión 1.0 se llamaba «Caja de Barrio». Es una app nueva en `caja/`.

## Resumen

Es un punto de venta de escritorio para negocios chicos, en C# con .NET 10, WPF y
SQLite. Funciona completo sin internet y se entrega como carpeta portable. Sirve para
una **prueba acompañada** en un negocio. Antes de dejarla sola con un cliente faltan
los puntos de «Límites pendientes», sobre todo la boleta autorizada, la firma del
programa y probar con impresora y lector reales.

Cubre los nueve grupos de funciones pedidos: venta, boleta simulada, seguimiento, caja,
fiado, productos y stock, informes, perfiles y tutorial. El detalle está en
[`caja/README.md`](../README.md) y el uso en
[`caja/docs/manual.md`](manual.md).

## Versión 1.1: cambios pedidos después de probarla

| Lo que pasó | Causa real | Corrección |
| --- | --- | --- |
| Se perdía la primera tecla del PIN | Al elegir el perfil con el mouse, el foco quedaba en la lista de personas y no en el teclado del PIN | Los números llegan al PIN desde cualquier parte de la pantalla, con la fila de números y el teclado numérico, también con «Bloq Num» apagado |
| La caja abierta aparecía cerrada al volver a entrar | Eran **dos carpetas de datos**. El turno 22 quedó bien guardado y abierto en `caja\datos-prueba\almacen` de la copia principal; la ventana donde se volvió a entrar usaba la de otra copia del proyecto, con el mismo nombre de negocio | Todas las copias usan una sola carpeta por demostración, `%USERPROFILE%\Caja-demo\<rubro>`. La entrada dice si la caja está abierta, desde cuándo y por quién, muestra la carpeta de datos y avisa si hay otra ventana con otros datos |
| Al buscar esa causa apareció otra falla | La app partía siempre en Caja 1: un turno abierto en Caja 2 también se veía cerrado | Recuerda la caja que se estaba usando |
| F12 apaga el wifi en muchos notebooks | Teclas F compartidas con funciones del equipo | Cobrar es Ctrl + Enter y la ayuda Ctrl + H. Nada depende de una tecla F |
| Rol y PIN a la vista en la demostración | Pedido | Solo si los datos los creó `--demo`. Si alguien cambia su PIN, deja de mostrarse |
| Quien baja la app la abre a secas | La primera pantalla empezaba a crear un negocio real y la demostración era un botón secundario, solo con el almacén | La primera pantalla ofrece los cinco negocios de prueba y, aparte, «Usarla en mi negocio». Desde la entrada de una demostración, «Probar otro negocio» pasa a otra. Solo mirar no crea ningún negocio |
| Publicar en un equipo limpio | `publicar.ps1` buscaba el runtime junto al `dotnet` del PATH, que puede ser un enlace | Le pregunta al propio SDK dónde está. Sin rutas de este PC |
| Al reabrirla muy rápido podía decir que los datos estaban dañados | Se pedía el modo de la base antes de fijar cuánto esperar si estaba ocupada. Lo encontró GitHub, donde fallaba a veces | Ahora espera y reintenta, y al cerrar termina el respaldo en curso |
| Nombre | Pedido | «Caja · nombre del negocio» en la ventana, los documentos, el ejecutable y el zip. Si existe `%LOCALAPPDATA%\Caja de Barrio`, sigue leyendo esos datos |

## Decisiones

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Rubros | Diez capacidades que se encienden o apagan; el rubro solo elige con cuáles se parte | Un solo código y todo se puede cambiar después |
| Dinero | Pesos enteros; cantidades en milésimas | Evita errores de coma flotante |
| IVA | Se calcula desde el total de la venta | El precio de venta ya lo incluye y el neto más el IVA siempre suma el total |
| Efectivo | Redondeo a la decena según la Ley 20.956: 1 a 5 baja, 6 a 9 sube; solo sobre lo pagado en efectivo | Con tarjeta o transferencia se cobra exacto |
| Doble cobro | Cada cobro lleva una clave única; repetirla devuelve la misma venta | Un doble clic o un reintento no duplica |
| Historial | Caja y stock son libros que no se editan: triggers de la base lo impiden | Una anulación se ve como lo que es, un movimiento contrario |
| Cierre | Se cuenta antes de ver lo esperado, y el cajero no ve el efectivo esperado | Si se muestra antes, siempre «cuadra» |
| PIN | PBKDF2 con sal y 600.000 vueltas; esperas de 1, 5, 15 y 60 minutos desde el quinto error | Un PIN corto solo resiste si probar es lento |
| Autorización | El PIN del dueño autoriza una acción concreta, con su monto, y queda anotada | Así no queda la sesión abierta con permisos |
| Recuperar el PIN | Código de un solo uso que se muestra al crear el dueño; se guarda solo su hash | Sin internet no hay a quién pedirle ayuda, y no existe una clave maestra |
| Cifrado | La base no va cifrada | Cifrarla sin una clave que alguien recuerde da falsa seguridad y arriesga perder todo. Se recomienda clave de Windows y BitLocker |
| Boleta | Detrás de `IEmisorComprobantes`, con un único emisor simulado | Permite conectar un proveedor autorizado sin rehacer la venta |
| Dependencias | Tres paquetes: SQLite, su binario nativo y MVVM Toolkit. PDF, Excel y CSV propios | Menos licencias y menos que actualizar |
| Runtime | Va dentro de la carpeta, en `runtime/` | El computador del cliente no instala nada |

## Pruebas

Última corrida, el 22 de diciembre de 2026, con el mismo código que se publicó:

| Grupo | Resultado |
| --- | --- |
| `Caja.Pruebas`: dinero, IVA, redondeo, stock, fiado, cierre, anulaciones, permisos, migraciones, respaldo, recuperación, doble cobro y contraste | 192 pasan, 0 fallan |
| `Caja.PruebasEscritorio`: PIN con teclado, entrada, bloqueo, autorizaciones, doble Ctrl + Enter y práctica | 17 pasan, 0 fallan |
| Carga | 1 pasa, 0 fallan |

Las dos primeras también pasan simulando un Windows en inglés y en hora UTC, como los
equipos de GitHub.

El corte a mitad de una venta se prueba matando un proceso real que vende sin parar;
después se comprueba que no quede ninguna venta a medias y que todo cuadre.

### Carga: 10.000 productos y 100.000 ventas

Con otras sesiones usando el computador al máximo, los tiempos llegaron a ser entre
dos y tres veces mayores.

| Operación | Tiempo |
| --- | --- |
| Buscar por texto / por código de barras | 13 ms / menos de 1 ms |
| Cobrar | 5 ms |
| Historial del día / por producto / por número | 17 / 6 / 3 ms |
| Informe del mes / más vendidos | 13 / 13 ms |
| Abrir la base con revisión rápida | 1,5 s |
| Respaldo con revisión completa, en segundo plano | 6,7 s |
| Tamaño de la base | 67 MB |

### Recorrido con la app abierta

Se manejó la app real con automatización de Windows y se miraron las capturas. En los
**cinco rubros** se abrió la caja y se revisó la venta.

| Recorrido | Resultado |
| --- | --- |
| Primer uso completo y tutorial de 16 pasos | Bien |
| Almacén: venta mixta con peso, vuelto, boleta, fiado, informes | Bien |
| Ferretería: venta por metro, cotización convertida en venta | Bien |
| Pescadería: venta por kilo y por monto, merma | Bien |
| Comida rápida: agregados, combo, pedido de «en preparación» a «entregado» | Bien |
| Otro: pago mixto, devolución parcial, cierre que cuadra | Bien |
| Venta solo con teclado y con texto rápido, como lo envía un lector | Bien |
| Cajero que necesita el PIN del dueño | Bien |
| Recuperar el PIN del dueño con el código | Bien |
| Segunda carpeta de respaldo | Bien |
| Base dañada: PIN malo rechazado, elegir respaldo y volver a entrar | Falló la primera vez; corregido y repetido |
| PIN con teclas reales: recién abierta, al elegir perfil, tras un PIN errado, al desbloquear y en el PIN del dueño | Bien, desde la primera |
| Vender, salir con la caja abierta y volver a entrar con la misma persona y con la otra | La caja sigue abierta y se puede vender; igual tras cerrar el programa a la fuerza |
| Ctrl + Enter dos veces seguidas | Abre el cobro y no cobra solo |
| Práctica guiada de principio a fin y pedido de comida rápida | Bien; se corrigieron textos y avisos que tapaban un botón |
| Segunda instancia | No abre otra |
| Carpeta definitiva, abriendo la app sin opciones desde una terminal normal | Crea su carpeta en `%LOCALAPPDATA%` del perfil real (probado en la 1.0); se borró al terminar |
| Zip extraído en una ruta con espacio y ñ | Abre y usa su propio runtime |
| 1920 × 1080, 1366 × 768, 1280 × 720 y 911 × 512 (1366 × 768 al 150 %) | Bien |
| Letra «Muy grande» en 1366 × 768 | Bien |

### Fallas que aparecieron al usarla

Las pruebas unitarias pasaban en todos estos casos.

- **La recuperación de una base muy dañada no funcionaba.** La app dejaba tomado el
  archivo que debía apartar. Ahora lo suelta, y si algo falla a mitad de camino deja
  todo como estaba. Tiene pruebas con tres tipos de daño.
- En 1920 × 1080 la interfaz se veía chica. Ahora crece hasta 1,3 veces.
- «Producto en mal estado» dejaba marcado que volvía al stock.
- La guía en papel nombraba un botón que ya no existía.

### Revisión de seguridad

La hizo el agente `revisor-seguridad` sobre PIN, permisos, respaldos y dinero.
Encontró 2 problemas altos, 10 medios y 11 bajos. Se corrigieron todos los altos y
medios. De los bajos quedan los dos que se explican en los límites.

| Gravedad | Hallazgo principal | Corrección |
| --- | --- | --- |
| Alta | Con el reloj mal puesto, la rotación podía borrar los respaldos buenos | Cuenta días con respaldo e ignora fechas futuras |
| Alta | El bloqueo por inactividad con un cuadro abierto colgaba la app | El cuadro se cierra antes de bloquear |
| Media | Repetir la tecla de cobrar podía cobrar sin mirar | Hay una pausa y se ignora la tecla sostenida |
| Media | Una autorización del dueño servía para más de una acción | Vale solo para el permiso y el monto mostrados |
| Media | El cajero podía ver el costo y la ganancia | Ocultos; se muestran con el PIN del dueño |
| Media | Un respaldo ajeno podía traer un esquema alterado | Se compara la huella del esquema antes de aceptarlo |

Los cambios de la 1.1 pasaron por una segunda revisión: ninguna falla crítica, 3 altas,
5 medias y 5 bajas. Se corrigieron todas y las principales tienen prueba.

| Gravedad | Hallazgo principal | Corrección |
| --- | --- | --- |
| Alta | Un respaldo de la demostración se podía recuperar sobre un negocio real, que quedaba con los PIN a la vista | Se rechaza en los dos sentidos y la confirmación dice de qué negocio es |
| Alta | Soltar Ctrl antes del segundo toque de Ctrl + Enter cobraba sin mirar | La pausa cubre todo Enter y cuenta desde que el cuadro se ve |
| Alta | Abrir la 1.1 sin terminar el primer uso podía esconder los datos de la carpeta anterior | Una base sin dueño no cuenta como negocio; si hay dos, se avisa |
| Media | Con «Bloq Num» apagado se perdía la coma: 0,5 kg pasaba a 5 kg | La coma se reconoce |
| Media | Un Ctrl + Enter de más gastaba un intento del PIN del dueño o cerraba el vuelto | Solo actúa al cobrar |
| Media | `--demo` podía tapar un negocio que perdió su base, y mal escrito abría el negocio real | Se rechaza y se avisa |
| Media | Cambiar de caja con una venta a medias dejaba una copia ya cobrada | La venta pendiente se va con la persona |

## Límites pendientes antes de usarla con un cliente

**Imprescindibles**

1. **No emite boletas válidas.** Un negocio obligado a dar boleta debe emitirla por
   otra vía. Falta contratar e integrar un proveedor autorizado.
2. **No está firmada.** SmartScreen avisa al abrirla. Hace falta un certificado de
   firma de código.
3. **No se probó con equipos reales**: impresora térmica de 58 y 80 mm, lector de
   códigos ni pantalla táctil. El lector se simuló con teclado rápido y la impresión
   se revisó en PDF.
4. **No se probó en un computador limpio**, sin herramientas de desarrollo. La carpeta
   portable sí se abrió desde otra ruta y usó su propio runtime.
5. El escalado de Windows de 125 y 150 % se probó con el tamaño de ventana
   equivalente, no cambiando la configuración de Windows.
6. Nadie que atienda un negocio la ha usado todavía. Ese es el mejor próximo paso.

**Que el dueño debe conocer**

- La base y los respaldos no van cifrados. Con el archivo en la mano, un PIN de
  cuatro números se puede adivinar.
- El cajero puede retirar efectivo. Queda anotado con motivo y se ve en el cierre.
- «Vender algo sin registrar» permite escribir un precio. Se apaga en Ajustes.
- El límite de fiado se puede esquivar creando otro cliente.
- Quien falla el PIN del dueño a propósito lo deja esperando, y adelantar la hora de
  Windows salta esa espera. En la pantalla de datos dañados, los intentos se cuentan
  solo mientras la app sigue abierta.
- Borrar los datos de un cliente no los quita de los respaldos anteriores ni de notas
  escritas a mano.
- Una instalación es un solo computador. No sincroniza locales ni cajas en red.
- No hay actualización automática: se cambia la carpeta.

**Para el repositorio**

- El flujo `caja.yml` prueba y empaqueta en Windows en cada cambio.
