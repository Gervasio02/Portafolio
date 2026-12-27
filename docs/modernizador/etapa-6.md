# Etapa 6: publicación

Fecha: 27 de diciembre de 2026. La página está publicada en
<https://modernizador-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/>.

## Qué se publica

El flujo [`modernizador.yml`](../../.github/workflows/modernizador.yml) arma la imagen con la misma compilación que pasó las
pruebas y con los DLL antiguos que se grabaron en Windows. No se vuelve a compilar nada después de probar.

`Math.Pow` depende de la biblioteca matemática de cada Linux y la de la imagen no es la del equipo de pruebas. Por eso los
2.232 casos se comparan otra vez dentro de la imagen, con los dos motores: solo aparecen las 20 diferencias aceptadas.

## Con el procesador de Azure

La imagen corre en GitHub Actions limitada a 0,25 de procesador y 512 MB, lo mismo que tendrá en Azure:

| Medida | Resultado |
| --- | --- |
| Desde que parte hasta que responde | 1,8 s |
| Primera visita a Comparar | 0,2 s |
| Primera visita a Cambio gradual | 0,4 s |
| 48 cuotas al 24 % | 0,7 s |
| El cálculo más lento que probé: 48 cuotas al 200 %, cada 14 días | 3,5 s |
| Ocho visitantes a la vez, el último | 4,1 s |
| Memoria al terminar | 49 MB |

El tope de 48 cuotas se queda como estaba. En Azure hay que sumar el tiempo de bajar la imagen y encender el contenedor
cuando nadie ha entrado hace rato; eso está por medir: tras doce minutos sin visitas desde este PC, la app seguía encendida
y respondió en 0,1 s.

Ya publicada, desde un PC en Chile: el cálculo más lento tardó 4,3 s y, con ocho visitantes a la vez, el último esperó 6 s.
Las seis páginas y `/health` respondieron bien, sin desbordes a 1440, 390 y 320 px.

## La dirección del visitante

El límite de 40 cálculos por minuto lee `X-Forwarded-For` desde el final, salta los pasos internos de Azure y usa la primera
dirección pública. Lo que está antes lo puede inventar cualquiera. Se comprobó en Azure: cambiar la dirección en cada
solicitud no se salta el límite. El flujo repite esa prueba cada vez que publica.

La primera versión publicada usaba la última dirección, fuera cual fuera. Si Azure agregara un paso interno al final, todos
los visitantes compartirían un solo límite. No se confirmó que ocurriera en esa versión.

Con la segunda versión se probó desde dos redes a la vez: GitHub quedó bloqueado en su solicitud 41 y un PC en Chile siguió
recibiendo respuestas. El límite de una persona no afecta a otra.

## El segundo revisor

La propuesta pedía que otro agente buscara diferencias sin leer la explicación del primero. Calculó unos 310.000 créditos
con los dos motores, apuntando a los bordes. En créditos normales no encontró ninguna. En los bordes, sí:

| Qué encontró | Qué se hizo |
| --- | --- |
| El nuevo rechazaba cuotas fijas que el antiguo calculaba bien: una sola cuota con tasa alta, o montos tan chicos que el redondeo pesa más que la cuota (937 pesos en 133 cuotas) | Corregido. Ahora mira la tabla: rechaza solo si la búsqueda no calza y, además, la última cuota devuelve más de una cuota o cobra más que el crédito entero |
| Con una tasa casi cero (1e-20 %), el nuevo se caía sin dar un motivo. El antiguo también se cae | Corregido: la rechaza con un motivo. La página no permitía escribir esa tasa |
| Con 27 o 28 decimales en la tasa cambiaba un centavo | Corregido: la tasa pasa por la misma conversión que en el sistema antiguo |
| Con fechas del año 1, el antiguo se cae y el nuevo entrega una tabla | Se deja así. La página acepta fechas desde el año 2000 |

Las 20 diferencias aceptadas no cambiaron. Los bordes corregidos quedaron como prueba, con el motor antiguo como referencia.

Después de corregir se repitió su búsqueda al azar, con 106.061 créditos. En diez, el nuevo rechaza una cuota fija y el antiguo
entrega una tabla. El detalle de los cuatro primeros muestra tablas sin sentido, que es lo que cubre la decisión D: 8.984.273
pesos al 1.100 % con cuotas de 24 dígitos, 8 pesos al 350 % que no bajan nunca y terminan en una cuota de 236, 37 pesos al 326 % con
intereses negativos y un crédito de tres centavos con la última cuota negativa. Los otros seis no se revisaron uno por uno.

## Volver atrás

*Actions → Modernizador → Run workflow*, con el commit de la versión anterior en `volver_a`. Usa la imagen que ya está en el
registro, así que no compila ni prueba de nuevo, y termina bien solo si la versión pedida responde.

Se probó en Azure con dos versiones: volver de `22d382c` a `46fce14` tardó 59 segundos y regresar, un minuto. `/health` se
consultó cada uno o dos segundos durante los dos cambios y siempre respondió bien.

## Qué falta

- Medir el arranque real con la app apagada por falta de visitas.
