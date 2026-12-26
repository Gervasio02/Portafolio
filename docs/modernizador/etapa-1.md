# Etapa 1: prueba de factibilidad

Fecha: 26 de diciembre de 2026. **Etapa cerrada: el mismo DLL antiguo da exactamente lo mismo en .NET
Framework sobre Windows y en .NET 10 sobre Linux.** No hace falta el plan B.

## Qué se probó

1. El código original de OpenCBS compila sin cambiar una línea, para .NET Framework 4.0.
2. Una consola calcula créditos ficticios por el mismo camino que las pantallas originales y guarda
   número, fecha, capital, interés y saldo de cada cuota, sin redondear.
3. Los mismos DLL, sin recompilar, se cargan en .NET 10 y se comparan los archivos byte por byte.

| Entorno | Casos | Rechazados | Cuotas | Tiempo |
| --- | --- | --- | --- | --- |
| .NET Framework 4.8 en Windows 10 | 20.736 | 6.912 | 107.136 | 367 s |
| .NET 10.0.16 en Windows 10 | 20.736 | 6.912 | 107.136 | 132 s |
| .NET 10.0.16 en Ubuntu 26.04 (GitHub Actions) | 20.736 | 6.912 | 107.136 | 24 s |

Diferencias: **cero**. Los tres archivos tienen la misma huella SHA-256 (`cabed285…`). Los tiempos no se
comparan entre sí: son equipos distintos. Los rechazados son los créditos con tantas cuotas de gracia como cuotas, que el
sistema no permite: todos los entornos los rechazan igual.

La malla combina cuatro créditos (fin de mes, primera cuota corrida, año bisiesto y tasa cero) con los
tres tipos de crédito, cuatro bases de días, tres períodos, ajuste al inicio o al final, con y sin
decimales, tres tratamientos de días inhábiles, gracia e interés en gracia. No reemplaza a los casos
elegidos de la etapa 3.

## Controles

- **El empaquetado no altera el cálculo.** Con los DLL compilados desde los proyectos originales de
  Visual Studio, una muestra de 1.596 casos da el mismo archivo.
- **La comparación detecta cambios.** Al alterar un interés en una unidad, la comparación falla.
- **La copia es fiel.** Los archivos de `antiguo/original/` son idénticos a los del repositorio de origen.

## Qué se confirmó del sistema antiguo

- **Fin de mes:** un crédito que vence el 31 de enero pasa al 28 de febrero y después al 28 de marzo. No
  vuelve al 31.
- **Interés en gracia:** ese ajuste cambia el resultado aunque el crédito no tenga gracia: en 1.744 de
  3.456 casos.
- En los casos calculados, el capital de las cuotas suma siempre el monto y no hay valores negativos.

Son comportamientos para el diagnóstico de la etapa 2. No se corrige ninguno sin aprobación.

## Qué hubo que resolver

- El motor va en su propio DLL. Al partir revisa todas las clases de su ensamblado, y si está junto a las que
  usan ventanas de Windows, .NET 10 no puede cargarlo.
- La fábrica de políticas se crea una sola vez, como en la aplicación original. Crearla en cada crédito
  bajaba la velocidad a unos 8 créditos por segundo.

## La prueba en Linux

El flujo `.github/workflows/modernizador.yml` compila y graba en Windows con .NET Framework, pasa los mismos
DLL a Ubuntu, calcula con .NET 10 y compara sin tolerancia. La
[primera ejecución](https://github.com/Gervasio02/Portafolio/actions/runs/51962561397) pasó sin diferencias, y
se repite en cada cambio de `modernizador/`.

La mayor duda era `Math.Pow`, que usa la cuota fija y depende de la biblioteca matemática de cada sistema. En
estos casos no produjo ninguna diferencia; los que se agreguen en la etapa 3 pasan por la misma comparación.
