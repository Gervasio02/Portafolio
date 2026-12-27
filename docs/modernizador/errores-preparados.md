# Errores preparados

Archivo generado por `modernizador/comparador`: no lo edites a mano. Cada error cambia una sola pieza del
motor antiguo y el comparador lo revisa contra lo que grabó el motor sin cambios. Si alguno pasa sin ser
detectado, el programa falla. Todos los créditos son ficticios.

| Error | Casos elegidos con diferencias | Casos al azar con diferencias | Cuotas distintas | Cambio en el total a pagar |
| --- | --- | --- | --- | --- |
| Redondeo bancario | 7 de 232 | 8 de 200 | 149 | 11,16 |
| Sin ajuste final | 183 de 232 | 154 de 200 | 881 | 7.207,76 |
| Días inhábiles que arrastran | 30 de 232 | 101 de 200 | 1.183 | 15.828,41 |
| Fin de mes «arreglado» | 15 de 232 | 11 de 200 | 166 | 36.710,45 |

El cambio en el total suma lo que varía cada crédito, hacia arriba o hacia abajo. No incluye los grupos
`limite-cuota-fija` e `invalidos`, donde el propio motor antiguo da montos sin sentido.

## Redondeo bancario

`Math.Round` de .NET lleva el medio al número par; el sistema antiguo lo sube.

Grupos con diferencias: `redondeo` (5), `limite-cuota-fija` (1), `invalidos` (1).

Ejemplo, `redondeo/medio-peso/capital-fijo`:

| Cuota | Campo | Antiguo | Con el error |
| --- | --- | --- | --- |
| 1 | interés | 21 | 20 |

## Sin ajuste final

Falta sumar a una cuota lo que se perdió al redondear las demás.

Grupos con diferencias: `opciones` (33), `fechas` (39), `dias-inhabiles` (26), `gracia` (16), `redondeo` (36), `tasas` (15), `limite-cuota-fija` (5), `invalidos` (13).

Ejemplo, `opciones/mensual/real-real/interes-plano`:

| Cuota | Campo | Antiguo | Con el error |
| --- | --- | --- | --- |
| 6 | capital | 166665 | 166667 |

## Días inhábiles que arrastran

La cuota siguiente se cuenta desde la fecha ya movida, no desde la original.

Grupos con diferencias: `dias-inhabiles` (30).

Ejemplo, `dias-inhabiles/feriado-viernes/adelantar/capital-fijo`:

| Cuota | Campo | Antiguo | Con el error |
| --- | --- | --- | --- |
| 2 | vencimiento | 2026-06-01 | 2026-05-29 |
| 2 | interés | 16986 | 16438 |
| 3 | vencimiento | 2026-07-01 | 2026-06-29 |
| 3 | interés | 13151 | 13589 |
| 4 | vencimiento | 2026-07-31 | 2026-07-29 |
| 4 | interés | 10192 | 9863 |

Y 3 diferencias más en el mismo crédito.

## Fin de mes «arreglado»

Un crédito que vence el 31 vuelve al 31 después de febrero. Parece mejor, pero cambia fechas e intereses.

Grupos con diferencias: `fechas` (15).

Ejemplo, `fechas/vence-29-enero/capital-fijo`:

| Cuota | Campo | Antiguo | Con el error |
| --- | --- | --- | --- |
| 3 | vencimiento | 2026-03-28 | 2026-03-29 |
| 3 | interés | 12274 | 12712 |
| 4 | vencimiento | 2026-04-28 | 2026-04-29 |
| 5 | vencimiento | 2026-05-28 | 2026-05-29 |
| 6 | vencimiento | 2026-06-28 | 2026-06-29 |
