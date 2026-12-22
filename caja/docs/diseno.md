# Diseño de Caja

Todo vive en un solo diccionario: `src/Caja.Escritorio/Recursos/Tema.xaml`. Las
pantallas no definen colores propios. Una prueba (`TemaPruebas.cs`) calcula el
contraste de las combinaciones en uso y falla si bajan de WCAG AA.

## Idea

La loza enlozada de cocina: azul sobre blanco, el borde marcado, y el amarillo del
toldo. Los productos son **etiquetas de precio de estantería**: nombre arriba y una
banda de color con el precio abajo, porque eso es lo que se busca con la vista. El
toldo a rayas solo aparece al entrar; en las pantallas de trabajo no hay adornos.

## Paleta

| Rol | Color | Uso |
| --- | --- | --- |
| Estructura | `#0E2C4D` | Menú lateral, total de la venta, toldo |
| Acción | `#17508A` | Botones principales, foco, selección |
| Acción suave | `#DCE8F4` | Fila elegida, explicaciones |
| **Cobrar** | `#0B6E3F` | Solo cuando entra plata: «Cobrar» y «Recibir abono» |
| **Alerta** | `#FFC53D` sobre `#5C4000`, fondo `#FFF1CC` | Avisos, modo práctica, toldo |
| **Peligro** | `#B3261E`, fondo `#FBE3E0` | Anular, quitar, stock bajo, falta dinero |
| Neutros | `#E9EEF3` `#FFFFFF` `#C3CDD8` `#708296` `#47586A` `#15222F` | Fondo, superficie, líneas, bordes de control, texto suave y texto |

El verde no se usa para decir «todo bien». Así, el botón verde siempre significa lo
mismo. El color nunca va solo: lo acompaña un texto o un ícono.

Colores de categoría, asignados en este orden:
`#2F6DB5` `#BC5318` `#2E7D4F` `#8A4B9E` `#B5303C` `#0F7C85` `#8A6A00` `#5B6B7C`.
Sirven para ubicar productos; llevan el precio en blanco encima.

## Letra

- **Bahnschrift** para cifras, títulos y botones de dinero. Es la letra de las señales
  de tránsito: se lee de lejos y sus números tienen el mismo ancho.
- **Segoe UI** para el resto. **Consolas** para la boleta.
- Tamaños de 14 a 34 px, y 17 como base. Las tres vienen con Windows, así que no se
  distribuye ninguna.
- «Normal», «Grande» y «Muy grande» escalan la pantalla completa, no solo el texto.

## Medidas

- Espacios en múltiplos de 4: 8, 12, 16 y 24.
- Botones de 44 px o más; los de cobrar, desde 58.
- Esquinas de 6 px en controles y 8 en cuadros. Sin sombras ni degradados.
- La pantalla se adapta desde 960 × 540 útiles. Eso cubre 1366 × 768 al 125 % y
  1920 × 1080 al 150 %. Sobre 1366 de ancho, crece hasta 1,3 veces.

## Íconos y textos

Íconos propios, de trazo de 2 px sobre una grilla de 24, como geometrías en el mismo
diccionario. Sin emojis.

Los botones dicen lo que hacen («Recibir abono», «Terminar el conteo») y conservan
el nombre durante todo el paso. Los errores dicen qué pasó y qué hacer. No se usan
palabras como «transacción», «backup» o «usuario».
