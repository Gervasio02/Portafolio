# Etapa 3: casos y comparador

Fecha: 26 de diciembre de 2026. Es la red de seguridad de la migración: lo que calcula el sistema antiguo
queda grabado y cualquier diferencia del módulo nuevo se ve cuota por cuota.

Las cantidades son las de esta etapa. La [etapa 4](etapa-4.md) sumó 15 casos elegidos.

## Resultado

| Criterio de la propuesta | Resultado |
| --- | --- |
| Dos grabaciones seguidas son idénticas | Sí, byte por byte, en los 2.217 casos |
| El comparador detecta los cuatro errores preparados | Sí, los cuatro ([detalle](errores-preparados.md)) |

Además, el motor antiguo en .NET 10 da cero diferencias contra lo grabado en .NET Framework. CI repite las tres
comprobaciones: graba de nuevo en Windows y compara en Linux.

## Casos

| Archivo | Casos | Qué cubre |
| --- | --- | --- |
| [`elegidos.json`](../../modernizador/casos/elegidos.json) | 217 | Las opciones y los bordes, en ocho grupos |
| [`azar.json`](../../modernizador/casos/azar.json) | 2.000 | Créditos al azar con semilla fija, de hasta 24 cuotas y cerca de dos años |

| Grupo elegido | Casos | Qué prueba |
| --- | --- | --- |
| `opciones` | 36 | Tipo de crédito, base de días y periodicidad, todos contra todos |
| `fechas` | 42 | Fin de mes, 29 de febrero, trimestres y primera cuota corrida |
| `dias-inhabiles` | 30 | Domingos, feriados y cinco días inhábiles seguidos |
| `gracia` | 27 | Con y sin cobro, gracia máxima y las opciones que actúan sin gracia |
| `redondeo` | 36 | Medio peso, ajuste al inicio y al final, montos mínimos y cuotas negativas |
| `tasas` | 18 | De 0 % a 60 %, una cuota y 48 cuotas |
| `limite-cuota-fija` | 7 | A ambos lados del punto donde el cálculo antiguo se descontrola |
| `invalidos` | 21 | Créditos que el antiguo rechaza y otros que acepta sin que tengan sentido |

Cada línea del archivo es un crédito con sus entradas y las cuotas que calculó el sistema antiguo. Los créditos
los propuso la IA; **los resultados no los escribe nadie**: salen del programa antiguo en .NET Framework, y el
grabador se niega a hacerlo en otro entorno.

## Comparador

- Compara número, vencimiento, capital, interés y saldo con tolerancia cero.
- Si el antiguo rechaza un crédito, el nuevo también debe rechazarlo. El mensaje puede ser distinto.
- Una cuota de más, una de menos o una tabla vacía son diferencias.

Los cuatro errores se prueban sobre el motor antiguo, cambiando una sola pieza cada vez, porque el módulo nuevo
todavía no existe. Se revisan los 217 elegidos y los primeros 200 al azar.

**Lo que muestran:** el redondeo bancario aparece solo en 6 de los 217 casos elegidos. Una revisión con pocos
ejemplos lo dejaría pasar.

## Qué queda para la etapa 4

- El módulo nuevo entra al comparador por la misma interfaz que el antiguo.
- **Falta la decisión D del [diagnóstico](diagnostico.md#decisiones-para-gervasio):** qué hacer con los créditos
  que el antiguo calcula sin sentido. Afecta a los grupos `limite-cuota-fija` e `invalidos`.
- Una tasa negativa en cuota fija también descontrola el cálculo: es otro caso para esa decisión.
