# Etapa 2: diagnóstico del módulo antiguo

Fecha: 26 de diciembre de 2026. Módulo: cálculo de la tabla de pagos de OpenCBS Desktop, commit
[`3474ff2`](https://github.com/OpenCBS/OpenCBS-Desktop/tree/3474ff24f0d78e74e43f586a32c2601df39beba4).

## Resumen

- El módulo se puede separar: no consulta la base ni usa ventanas. Recibe un crédito y devuelve cuotas.
- Encontré **24 reglas**. Cada una tiene su línea de código y un caso calculado por el sistema antiguo en la
  [evidencia](evidencia.md), que es igual en .NET Framework 4.8 y en .NET 10.
- Lo más grave es la cuota fija: con tasa y plazo altos entrega montos absurdos o se cae ([R17](#cuota-fija)).
- Lo más fácil de pasar por alto es que una opción de gracia cambia créditos sin gracia (R05 y R06).
- **No se corrige nada todavía.** Al final hay cuatro decisiones para Gervasio antes de la etapa 4.

## Mapa

El sistema completo tiene unos 1.240 archivos y 232.000 líneas de C#. Esta parte se migra y su entorno queda fuera:

```text
Pantallas (OpenCBS.GUI)
   └─ LoanServices.SimulateScheduleCreation        OpenCBS.Services
        ├─ script externo, si el crédito tiene uno      fuera de alcance
        └─ OctopusScheduleConfigurationFactory     OpenCBS.Engine  ← se migra
             elige una política por cada opción
             └─ ScheduleBuilder.BuildSchedule      OpenCBS.Engine  ← se migra

Loan.CalculateInstallments                         OpenCBS.CoreDomain
   motor más antiguo: se documenta, no se migra
```

| Proyecto | Archivos | Líneas | Papel en este módulo |
| --- | --- | --- | --- |
| `OpenCBS.Engine` | 48 | 1.681 | El cálculo. También trae reprogramaciones y desembolsos parciales, que quedan fuera |
| `OpenCBS.CoreDomain` | 278 | 28.152 | El motor usa el crédito, el producto, la moneda, la periodicidad y la cuota |
| `OpenCBS.Shared` | 29 | 3.566 | El tipo de dinero (`OCurrency`), los feriados y los ajustes generales |
| `OpenCBS.Enums` | 56 | 2.221 | Tipos de crédito, bases de días y ajustes |
| `OpenCBS.Services` | 46 | 15.825 | Llama al motor. No se copia |
| `OpenCBS.GUI` | 266 | 81.748 | Pantallas. No se copian |

El servicio que llama al motor también abre una ventana si algo falla y
[devuelve una tabla nula](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Services/LoanServices.cs#L1060-L1064).
El módulo nuevo tiene que devolver un error claro en vez de eso.

## Reglas

«Copiar» significa que el módulo nuevo debe dar lo mismo. «Decidir» remite a las decisiones del final.

### Fechas

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R01](evidencia.md#r01-cada-vencimiento-mensual-sale-del-anterior-y-no-vuelve-al-fin-de-mes) | Cada vencimiento sale del anterior: del 31 de enero pasa al 28 de febrero y se queda en el 28 | Copiar y decidir (A) |
| [R02](evidencia.md#r02-todo-período-distinto-de-un-mes-o-un-día-se-convierte-en-días-con-meses-de-30) | Todo período que no sea un mes o un día se cuenta en días: un trimestre son 90 días, no tres meses | Copiar y decidir (A) |
| [R03](evidencia.md#r03-un-vencimiento-inhábil-se-mueve-al-final-del-cálculo-y-no-arrastra-a-los-siguientes) | Los días inhábiles se mueven al final, sin arrastrar a las cuotas siguientes | Copiar |

### Interés

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R04](evidencia.md#r04-el-interés-usa-un-mes-contado-hacia-atrás-desde-el-vencimiento-no-los-días-que-pasaron) | Cobra un mes contado hacia atrás desde el vencimiento. Si la primera cuota está a 45 días, igual cobra 31 | Copiar |
| [R05](evidencia.md#r05-cobrar-interés-en-gracia-también-decide-si-la-primera-cuota-cobra-los-días-reales) | «Cobrar interés en gracia» también decide si la primera cuota cobra los días reales, aunque no haya gracia | Copiar y decidir (B) |
| [R06](evidencia.md#r06-el-ajuste-primer-interés-real-solo-actúa-en-interés-plano-sin-gracia-y-con-interés-en-gracia-encendido) | «Primer interés real» solo actúa en interés plano, sin gracia y con la opción anterior encendida | Copiar y decidir (B) |
| [R07](evidencia.md#r07-en-base-real-el-año-completo-se-decide-por-la-fecha-de-vencimiento) | El año de 365 o 366 días se decide por la fecha de vencimiento, aunque el período cruce el año | Copiar |
| [R08](evidencia.md#r08-las-bases-30360-y-30real-solo-existen-para-cuotas-mensuales) | 30/360 y 30/real solo existen en cuotas mensuales; en las demás equivalen a real/360 y real/real | Copiar |
| [R09](evidencia.md#r09-el-interés-plano-se-cobra-siempre-sobre-el-monto-inicial-y-no-mira-los-días-del-mes) | El interés plano se cobra sobre el monto inicial y no mira los días del mes | Copiar |

### Gracia

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R10](evidencia.md#r10-en-gracia-no-se-paga-capital-y-el-interés-no-cobrado-se-pierde) | En gracia no se paga capital. Si no se cobra el interés, se pierde: no se suma después | Copiar |
| [R11](evidencia.md#r11-la-gracia-debe-ser-menor-que-la-cantidad-de-cuotas) | La gracia debe ser menor que la cantidad de cuotas. Eso también rechaza cero cuotas | Copiar |

### Redondeo

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R12](evidencia.md#r12-el-medio-peso-se-redondea-hacia-arriba-no-al-par-más-cercano) | El medio peso sube. El redondeo por defecto de .NET lo lleva al par | Copiar |
| [R13](evidencia.md#r13-el-interés-se-redondea-a-4-decimales-en-cada-operación-antes-del-redondeo-final) | El interés se redondea a 4 decimales en cada operación y después al peso. Puede cobrar un peso más | Copiar |
| [R14](evidencia.md#r14-lo-que-falta-o-sobra-por-redondeo-va-entero-a-una-cuota-y-puede-dejarla-negativa) | La diferencia por redondeo va entera a una cuota y puede dejarla negativa: 1.000 en 60 cuotas termina en -3 | Copiar y decidir (C) |
| [R15](evidencia.md#r15-si-el-ajuste-va-en-la-primera-cuota-el-saldo-se-corrige-pero-el-interés-no) | Con el ajuste en la primera cuota, se corrige el saldo pero no el interés que depende de él | Copiar |

### Cuota fija

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R16](evidencia.md#r16-la-cuota-fija-parte-de-la-fórmula-estándar-y-se-corrige-por-intentos-hasta-1000) | Parte de la fórmula estándar y la corrige por intentos, hasta 1.000 | Copiar |
| [R17](evidencia.md#r17-con-tasa-y-plazo-altos-esos-intentos-se-alejan-en-vez-de-acercarse) | Con tasa y plazo altos, los intentos se alejan. Al 100 % anual en 60 cuotas, un crédito de 1.000.000 da una primera cuota de 7.093.267.387; al 84 % en 84, se cae | **Decidir (D)** |
| [R18](evidencia.md#r18-en-cuota-fija-mover-los-días-inhábiles-también-cambia-los-montos) | Busca la cuota con las fechas movidas por días inhábiles, pero cobra el interés con las fechas sin mover | Copiar |

### Entradas y estado

| Regla | Qué hace | Propuesta |
| --- | --- | --- |
| [R19](evidencia.md#r19-el-motor-no-valida-montos-tasas-ni-fechas) | No valida: acepta montos y tasas negativas, y una primera cuota anterior a la entrega | Decidir (D) |
| [R20](evidencia.md#r20-un-período-de-cero-meses-y-cero-días-hace-fallar-el-cálculo) | Un período de cero meses y cero días lo hace fallar | Rechazar con un mensaje claro |
| [R21](evidencia.md#r21-el-ajuste-aproximado-se-trata-como-última-cuota-y-un-tipo-sin-fórmula-se-rechaza) | El ajuste «aproximado» se trata como «última cuota»; el tipo personalizado se rechaza | Copiar |
| [R22](evidencia.md#r22-dos-créditos-preparados-a-la-vez-comparten-la-duración-del-período) | Dos créditos preparados a la vez comparten la duración del período | No copiar: es un defecto de estado, no una regla |
| [R23](evidencia.md#r23-los-feriados-se-copian-al-crear-la-fábrica-los-que-se-agregan-después-no-cuentan) | Los feriados se copian al crear la fábrica; los posteriores no cuentan | No copiar: el calendario será una entrada |
| [R24](evidencia.md#r24-hay-otro-motor-de-cuotas-más-antiguo-que-entiende-distinto-los-mismos-datos) | El motor más antiguo toma la tasa como tasa por cuota, vuelve al fin de mes y puede sumar 998 de un capital de 1.000 | Fuera de alcance |

## Riesgos

| Riesgo | Por qué importa | Qué se hace |
| --- | --- | --- |
| **La cuota fija se descontrola (R17)** | Entrega una tabla absurda sin avisar. Cada intento multiplica el error por cerca de `1 - ((1 + i)^n - 1) / n`, con `i` como tasa por cuota y `n` como cantidad de cuotas; si pasa de 1 en valor absoluto, crece | Decisión D y casos a ambos lados del límite en la etapa 3 |
| **La cuota fija es lenta** | Repite la búsqueda completa en cada cuota. Un crédito a 120 meses al 24 % tardó entre 9 y 12 segundos en el PC de pruebas | La demo limita el plazo; el módulo nuevo busca la cuota una sola vez y debe dar lo mismo |
| **Dos cálculos a la vez se mezclan (R22)** | En un servidor web, un visitante podría cambiar las fechas de otro | El motor antiguo atiende un cálculo a la vez en la demo, y se prueba con solicitudes simultáneas |
| Los ajustes son globales | Días inhábiles y primer interés viven en un objeto compartido, no en el crédito | El módulo nuevo los recibe como datos de entrada |
| Hay dos motores con distinta tasa (R24) | Usar el equivocado como referencia daría una migración «correcta» de otra cosa | La referencia es el motor que usan las pantallas |
| El período «Maturity» (R20) | Un [script de actualización](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Sql/Database_Update_v3.7.0_to_v3.8.0.sql#L15) lo crea con cero meses y cero días, justo lo que hace fallar al motor | Caso de rechazo en la etapa 3 |

Límites calculados con esa fórmula para cuotas mensuales:

| Tasa anual | Se descontrola desde |
| --- | --- |
| 36 % | 204 cuotas |
| 60 % | 111 cuotas |
| 84 % | 74 cuotas |
| 100 % | 60 cuotas |
| 120 % | 48 cuotas |

Coincide con lo que probé en base real/real entre 24 % y 120 %. Justo en el límite depende del caso: al 100 % en
60 cuotas, la base 30/360 dio un resultado normal.

## Decisiones para Gervasio

La primera versión copia el comportamiento antiguo. Estas decisiones definen qué se muestra como corrección
aprobada en la etapa 4. Ninguna bloquea la etapa 3.

| | Pregunta | Recomendación |
| --- | --- | --- |
| A | ¿Las fechas vuelven al fin de mes y un trimestre dura tres meses? | Copiar. Sirve como ejemplo de «arreglo» que cambia plata sin avisar |
| B | ¿La opción de gracia deja de afectar créditos sin gracia? | Copiar, y mostrarlo como regla escondida |
| C | ¿Se permite una cuota negativa? | Copiar y marcarla en la comparación |
| D | ¿Qué hace el módulo nuevo con créditos que el antiguo calcula mal o sin sentido (R17 y R19)? | **Rechazarlos con un mensaje claro** y dejarlo como la única diferencia aceptada |

**Decidido el 26 de diciembre de 2026:** D, rechazarlos ([detalle](etapa-4.md#diferencias-aceptadas)). A, B y C se copian,
como se recomienda, mientras Gervasio no pida otra cosa.

## Qué no revisé

- Los scripts de cálculo externos: el repositorio permite usarlos, pero no son parte del módulo.
- Reprogramaciones y desembolsos parciales, que usan el mismo motor. Quedaron fuera en la propuesta.
- Las pruebas propias de `OpenCBS.Engine.Tests`: no las ejecuté. La etapa 3 las puede sumar como casos.
- Si estas reglas eran intencionales. El código no lo explica y nadie del proyecto original lo confirmó.

## Repetir la evidencia

Desde `modernizador/`, después de compilar el código antiguo ([README](../../modernizador/README.md)):

```powershell
dotnet run --project diagnostico -c Release -f net10.0 -- .. ../docs/modernizador/evidencia.md
```

El programa falla si una regla deja de cumplirse o si una cita ya no apunta a la línea que dice.
