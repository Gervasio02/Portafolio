# Etapa 4: módulo nuevo en .NET 10

Fecha: 26 de diciembre de 2026. El cálculo de cuotas ya existe en [`modernizador/nuevo/`](../../modernizador/nuevo), sin
nada del código antiguo, y da lo mismo cuota por cuota.

## Resultado

| Comparación, sin tolerancia | Casos | Diferencias sin aprobar |
| --- | --- | --- |
| Casos elegidos | 232 | 0 |
| Casos al azar grabados | 2.000 | 0 |
| Los dos motores a la vez, con créditos no grabados | 22.736 | 0 |

Hay **20 diferencias aceptadas**, todas en los casos elegidos y todas del mismo tipo: el nuevo rechaza un crédito que el
antiguo calculaba sin sentido.

## Diferencias aceptadas

Gervasio decidió rechazar estos créditos con un motivo claro (decisión D del
[diagnóstico](diagnostico.md#decisiones-para-gervasio)). La lista completa está en
[`diferencias-aceptadas.json`](../../modernizador/casos/diferencias-aceptadas.json).

| Crédito | Qué hacía el antiguo | Casos |
| --- | --- | --- |
| Monto cero o negativo | Tabla de ceros o de montos negativos | 6 |
| Tasa negativa | Interés negativo; en cuota fija, miles de millones | 3 |
| Cuotas de gracia negativas | Una primera cuota en cero y el capital mal repartido | 3 |
| Período negativo | Vencimientos que retroceden | 3 |
| Primera cuota antes de la entrega | La calculaba igual | 3 |
| Cuota fija que se descontrola | Montos absurdos, sin avisar | 2 |

**Cuándo se rechaza una cuota fija:** cuando, después de todos los intentos, lo que falta o sobra por pagar es más que
una cuota y, además, la última devuelve más de una cuota o cobra más que el crédito entero. Lo demás lo absorbe el ajuste
final, como en el sistema antiguo. La segunda condición se agregó en la [etapa 6](etapa-6.md#el-segundo-revisor): sin ella se
rechazaban algunas tablas que servían.

La lista solo permite rechazos con el motivo exacto. Una fecha o un monto distinto hace fallar la comparación, y
también una aprobación que ya no se usa.

## Qué cambió por dentro

- **Es una función:** recibe un crédito y un calendario, y devuelve cuotas o un motivo de rechazo. No guarda nada entre
  cálculos, así que dos visitantes a la vez no se mezclan (reglas R22 y R23).
- **La cuota fija se busca una vez por crédito**, no una vez por cuota. Los casos grabados tardan unos 2 segundos; con el
  motor antiguo, más de un minuto en el mismo PC.
- **Las rarezas siguen ahí a propósito:** fin de mes, gracia, redondeos y cuotas negativas se copiaron tal cual
  (decisiones A, B y C). Cada una lleva su número de regla en el código.

## Controles

- Rompí el módulo de 13 maneras, una regla cada vez. Los casos elegidos detectaron 12. La que faltaba era el mes exacto
  en base 30/360: agregué seis casos y ahora también se detecta.
- Agregué otros nueve casos inválidos para cubrir todos los motivos de rechazo. Los 217 casos anteriores no cambiaron.
- CI compara los dos motores con una semilla distinta en cada ejecución, para buscar diferencias en créditos que nadie ha
  revisado.

## Qué no demuestra

- Que las reglas sean correctas para un crédito real: demuestra que son las mismas del sistema antiguo.
- Nada sobre pagos, mora ni reprogramaciones, que siguen fuera del alcance.
