# Manual de Caja

Para quien instala la app y capacita en el negocio. Lo que necesita la persona que
atiende está dentro de la app: el modo práctica, la ayuda de cada pantalla y
una guía en papel que se imprime desde **Ajustes, Practicar**.

## 1. Instalar

Necesitas Windows 10 u 11 de 64 bits, una pantalla de 1366 × 768 o más y unos
500 MB libres. No hace falta internet ni permisos de administrador.

1. Copia `Caja-1.1.0-win-x64.zip` al computador.
2. Clic derecho, **Extraer todo**. No abras el programa desde dentro del zip.
3. Deja la carpeta `Caja` en un lugar fijo, por ejemplo `C:\Caja`.
4. Abre `Caja.exe`.
5. Clic derecho en `Caja.exe`, **Enviar a, Escritorio (crear acceso directo)**.

### El aviso «Windows protegió su PC»

Aparece porque el programa todavía no tiene firma digital: Windows no puede decir
quién lo hizo. No significa que haya encontrado un virus. Comprueba que el zip sea
el que entregaste (el script de publicación muestra su SHA-256):

```powershell
Get-FileHash .\Caja-1.1.0-win-x64.zip
```

Si coincide, toca **Más información** y después **Ejecutar de todas formas**. No
desactives SmartScreen ni el antivirus. Para que el aviso no salga hay que comprar
un certificado de firma de código y firmar cada versión.

### Mostrarla con datos inventados

Al abrir la app sin datos, la primera pantalla ofrece cinco negocios ficticios con tres
semanas de ventas. **Probar otro negocio**, en la entrada, cambia de uno a otro. La
entrada muestra el rol y el PIN de cada persona, y desaparecen
si se cambian. Esos datos van aparte, en `%USERPROFILE%\Caja-demo`, y son los mismos
aunque haya varias copias del programa. En un negocio real los PIN no se muestran nunca.

### El primer uso

En la primera pantalla toca **Usarla en mi negocio**. La app pregunta el nombre
del negocio y el rubro, y pide crear el dueño con su PIN. Después muestra un **código de recuperación**. Es la única forma de cambiar el PIN
del dueño si se olvida y se muestra una sola vez: anótalo o imprímelo, y que quede
fuera del local.

Deja listo antes de irte:

- [ ] Datos de la boleta en **Ajustes, Mi negocio**.
- [ ] Una persona por cada cajero, con su propio PIN (**Personas y PIN**).
- [ ] Impresora, ancho del papel (58 u 80 mm) y una prueba impresa (**Pantalla e impresora**).
- [ ] Segunda carpeta de respaldo (**Respaldos**).
- [ ] Productos reales cargados y los de ejemplo borrados (**Mi negocio**).
- [ ] Hora y fecha de Windows correctas.

### Cargar los productos

En **Productos** puedes crearlos de a uno, o usar **Importar** con un archivo Excel
o CSV. **Bajar una planilla vacía** entrega las columnas correctas. Antes de guardar,
la app muestra qué productos son nuevos, cuáles se actualizan y qué filas tienen
problemas. También hace un respaldo.

## 2. Capacitar

Dura cerca de media hora. Lo mejor es que la persona maneje el computador desde el
principio y tú solo mires.

1. **Práctica guiada, 10 minutos.** En **Ajustes, Practicar**, toca **Practicar con
   la guía**. Una franja avisa que es práctica y nada de lo que pase ahí toca los
   datos del negocio. La guía muestra dónde tocar para abrir la caja, vender,
   cobrar, fiar, anular y cerrar.
2. **Práctica libre, 10 minutos.** Pídele tres ventas parecidas a las de un día
   normal: una con vuelto, una con dos productos iguales y una fiada.
3. **El primer día real.** Quédate hasta el primer cierre de caja.
4. **Deja la guía en papel** junto al computador, con tu nombre y teléfono.

Lo que más conviene repetir:

- La tarjeta se cobra en la máquina de siempre. La app solo la anota.
- La boleta es una simulación. Si el negocio debe dar boleta, se emite aparte.
- Se cuenta el efectivo **antes** de ver cuánto debía haber.
- Cada persona usa su PIN. El candado de arriba cambia de persona.

### Teclas

Todo se puede hacer con el mouse. No se usan las teclas F, porque en muchos notebooks
apagan el wifi, el brillo o el sonido.

| Tecla | Qué hace | Tecla | Qué hace |
| --- | --- | --- | --- |
| Ctrl + Enter | Cobrar | Ctrl + 5 | Fiado |
| Ctrl + 1 | Vender | Ctrl + 6 | Productos |
| Ctrl + 2 | Pedidos, si están activos | Ctrl + 7 | Caja |
| Ctrl + 3 | Cotizaciones, si están activas | Ctrl + 8 | Informes |
| Ctrl + 4 | Boletas | Ctrl + 9 | Ajustes |
| Ctrl + H | Ayuda de la pantalla | Escape | Volver |

El PIN se escribe con los números del teclado, los del costado o los de la pantalla.
Los del costado sirven aunque la tecla «Bloq Num» esté apagada.

### Quién puede hacer qué

| | Cajero | Dueño |
| --- | --- | --- |
| Vender, cobrar, abrir y cerrar caja, recibir abonos | Sí | Sí |
| Ingresar o retirar efectivo, con motivo | Sí, queda anotado | Sí |
| Descuento sobre el tope o vender con otro precio | Con el PIN del dueño | Sí |
| Anular, devolver, cambiar precios, corregir stock | Con el PIN del dueño | Sí |
| Ver costos y ganancias, recuperar respaldos, ajustes | Con el PIN del dueño | Sí |

Después de cinco PIN equivocados hay que esperar 1 minuto; si se sigue fallando,
5, 15 y 60.

## 3. Respaldos

La app respalda sola una vez al día, al cerrar cada caja y antes de importar,
actualizar o recuperar. Revisa cada copia después de hacerla. Conserva las 20
últimas de los dos días más recientes, una por día de los últimos 30 y una por mes
de los últimos 12.

**La segunda carpeta es la que salva al negocio si se roban o se echa a perder el
computador.** Elige en **Ajustes, Respaldos** un pendrive o una carpeta que se
sincronice con la nube. Si no está disponible, la app avisa y sigue funcionando.

Para volver atrás, elige un respaldo en esa misma pantalla y toca **Recuperar el
respaldo elegido**. La app dice cuántas ventas tiene y de cuándo es la última. Lo
que se vendió después se pierde, por eso guarda antes una copia de lo actual.

Si al abrir aparece **No se pueden abrir los datos**, elige el respaldo más nuevo y
escribe el PIN del dueño. El archivo dañado queda aparte, no se borra.

## 4. Cambiar de computador

1. En el computador antiguo: **Ajustes, Respaldos, Respaldar ahora**, con un pendrive
   como segunda carpeta. Cierra la app.
2. Instala la app en el nuevo y completa el primer uso con cualquier nombre y PIN.
3. **Ajustes, Respaldos, Buscar un respaldo en otra carpeta**. Elige el archivo más
   nuevo del pendrive y recupéralo.
4. Entra con los nombres y PIN de siempre. Revisa la última boleta y elige otra vez
   la impresora y la segunda carpeta.
5. Deja de usar el computador antiguo. Si venden en los dos, son dos negocios
   separados: los datos no se juntan.

## 5. Actualizar

1. Cierra la caja y la app.
2. Cambia el nombre de la carpeta `Caja` a `Caja-anterior`.
3. Extrae la versión nueva en el mismo lugar y ábrela. Si tiene que adaptar los
   datos, primero los respalda.
4. Revisa la versión en **Ajustes** y haz una venta de prueba en el modo práctica.
5. Cuando todo esté bien, borra la carpeta anterior.

Una versión antigua no abre datos de una más nueva: avisa y no los toca.

## 6. Dónde está cada cosa

| Qué | Dónde |
| --- | --- |
| Programa | La carpeta que elegiste. Se puede borrar sin perder datos |
| Datos | `%LOCALAPPDATA%\Caja\caja.db` |
| Respaldos | `%LOCALAPPDATA%\Caja\respaldos` |
| Errores | `%LOCALAPPDATA%\Caja\registros` |
| Práctica | `%LOCALAPPDATA%\Caja\practica` |

Quien ya usaba la app con su nombre anterior sigue con sus datos en
`%LOCALAPPDATA%\Caja de Barrio`. No se mueven ni se copian.

Los datos son del usuario de Windows que abre la app. Si el local usa más de un
usuario, define la variable `CAJA_DATOS` con una carpeta común.

El registro de errores guarda el tipo de error y el punto del programa, sin nombres,
montos ni productos. Puedes pedirlo para diagnosticar.

## 7. Datos personales

De cada cliente se guarda solo el nombre y un contacto opcional. **Borrar sus datos**,
en **Fiado**, quita ambos; las ventas quedan sin su nombre. No los quita de los
respaldos anteriores ni de lo que alguien haya escrito a mano en una nota.

**La base de datos y los respaldos no van cifrados.** Quien tenga el computador o el
pendrive puede leerlos. Usa clave en Windows, activa BitLocker si está disponible y
no dejes el pendrive en el local.

## 8. Problemas frecuentes

| Qué pasa | Qué hacer |
| --- | --- |
| El lector no agrega el producto | Pruébalo en el Bloc de notas: debe escribir el código y pasar a la línea siguiente. Si no, configura el sufijo Enter según su manual |
| La boleta sale cortada | Revisa el ancho del papel en Ajustes y en las propiedades de la impresora |
| La app dice que ya está abierta | Búscala en la barra de tareas. Solo puede haber una por negocio |
| La caja aparece cerrada y ayer quedó abierta | Mira la entrada: dice si hay una caja abierta, desde cuándo y quién la abrió. Si no calza, estás en otra ventana o con otros datos. El título muestra el negocio y **Ajustes, Respaldos** la carpeta |
| Avisa que falta espacio | Borra archivos que no uses. Sin espacio no se puede guardar la venta |
| Olvidaron el PIN del dueño | **Olvidé el PIN del dueño**, con el código de recuperación |
| Olvidaron el PIN de un cajero | El dueño lo cambia en **Ajustes, Personas y PIN** |
| La fecha está mala | Corrige la hora de Windows antes de vender |
