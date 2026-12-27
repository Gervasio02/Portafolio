# Evidencia del diagnóstico

Archivo generado por `modernizador/diagnostico`: no lo edites a mano. Cada regla del
[diagnóstico](diagnostico.md) tiene aquí la línea de código que la define y un caso calculado por el
sistema antiguo, con datos ficticios. Si una cita o una comprobación deja de cumplirse, el programa falla.

Salvo que se indique otra cosa, el crédito es de 1.000.000 al 24 % anual en 6 cuotas mensuales, entregado el
15-01-2026, con primer vencimiento el 15-02-2026, base real/real, montos enteros, ajuste en la última cuota,
sin gracia y sin mover los días inhábiles. Los feriados son ficticios.

## R01. Cada vencimiento mensual sale del anterior y no vuelve al fin de mes

Código: [ScheduleBuilder.cs:86](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L86), [MonthlyPeriodPolicy.cs:16](../../modernizador/antiguo/original/OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs#L16).

Primer vencimiento el 31-01-2026.

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 31-01-2026 | 158.111 | 20.384 | 178.495 | 1.000.000 |
| 2 | 28-02-2026 | 161.334 | 17.161 | 178.495 | 841.889 |
| 3 | 28-03-2026 | 165.965 | 12.530 | 178.495 | 680.555 |
| 4 | 28-04-2026 | 168.006 | 10.489 | 178.495 | 514.590 |
| 5 | 28-05-2026 | 171.658 | 6.837 | 178.495 | 346.584 |
| 6 | 28-06-2026 | 174.926 | 3.566 | 178.492 | 174.926 |

- Comprobado: febrero vence el 28 y todos los meses siguientes también, aunque tengan 30 o 31 días

## R02. Todo período distinto de un mes o un día se convierte en días, con meses de 30

Código: [OctopusScheduleConfigurationFactory.cs:126](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L126).

Crédito trimestral (tres meses) en 4 cuotas, con primer vencimiento el 15-04-2026.

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 15-04-2026 | 228.871 | 59.178 | 288.049 | 1.000.000 |
| 2 | 14-07-2026 | 242.415 | 45.634 | 288.049 | 771.129 |
| 3 | 12-10-2026 | 256.761 | 31.288 | 288.049 | 528.714 |
| 4 | 10-01-2027 | 271.953 | 16.094 | 288.047 | 271.953 |

- Comprobado: los vencimientos avanzan 90 días exactos y no caen el día 15

## R03. Un vencimiento inhábil se mueve al final del cálculo y no arrastra a los siguientes

Código: [ScheduleBuilder.cs:49](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L49), [ForwardDateShiftPolicy.cs:23](../../modernizador/antiguo/original/OpenCBS.Engine/DatePolicy/ForwardDateShiftPolicy.cs#L23), [BackwardDateShiftPolicy.cs:23](../../modernizador/antiguo/original/OpenCBS.Engine/DatePolicy/BackwardDateShiftPolicy.cs#L23).

Capital fijo, con vencimiento los días 1. El viernes 01-05-2026 es feriado ficticio y lo sigue un fin de semana.

| Cuota | Sin mover | Adelantar | Atrasar | Interés (igual en las tres) |
| --- | --- | --- | --- | --- |
| 1 | 01-05-2026 | 30-04-2026 | 04-05-2026 | 19.726 |
| 2 | 01-06-2026 | 01-06-2026 | 01-06-2026 | 16.986 |
| 3 | 01-07-2026 | 01-07-2026 | 01-07-2026 | 13.151 |
| 4 | 01-08-2026 | 31-07-2026 | 03-08-2026 | 10.192 |
| 5 | 01-09-2026 | 01-09-2026 | 01-09-2026 | 6.794 |
| 6 | 01-10-2026 | 01-10-2026 | 01-10-2026 | 3.288 |

- Comprobado: atrasar el 01-05 llega al lunes 04-05 y adelantarlo, al jueves 30-04, que ya es otro mes
- Comprobado: la cuota siguiente vuelve a calcularse desde el día 1
- Comprobado: mover la fecha no cambia el capital ni el interés

## R04. El interés usa un mes contado hacia atrás desde el vencimiento, no los días que pasaron

Código: [BaseInstallmentCalculationPolicy.cs:12](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/BaseInstallmentCalculationPolicy.cs#L12), [MonthlyPeriodPolicy.cs:30](../../modernizador/antiguo/original/OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs#L30).

Capital fijo con el mismo primer vencimiento, 15-02-2026, y dos fechas de entrega.

| Entrega | Días hasta la primera cuota | Interés de la primera cuota |
| --- | --- | --- |
| 15-01-2026 | 31 | 20.384 |
| 01-01-2026 | 45 | 20.384 |

- Comprobado: los 14 días adicionales no se cobran: el interés es el mismo

## R05. «Cobrar interés en gracia» también decide si la primera cuota cobra los días reales

Código: [ScheduleBuilder.cs:40](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L40), [ScheduleBuilder.cs:42](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L42).

Cuota fija sin gracia, entregada el 01-01-2026: 45 días hasta la primera cuota.

| Cuota | Capital, opción apagada | Interés | Capital, opción encendida | Interés |
| --- | --- | --- | --- | --- |
| 1 | 158.014 | 20.384 | 158.014 | 29.589 |
| 2 | 162.896 | 15.502 | 162.896 | 15.502 |
| 3 | 164.556 | 13.842 | 164.556 | 13.842 |
| 4 | 168.248 | 10.150 | 168.248 | 10.150 |
| 5 | 171.339 | 7.059 | 171.339 | 7.059 |
| 6 | 174.947 | 3.451 | 174.947 | 3.451 |

- Comprobado: sin gracia, encender la opción sube el interés de la primera cuota de un mes a 45 días
- Comprobado: el capital no se recalcula, así que la primera cuota deja de ser igual a las demás

## R06. El ajuste «primer interés real» solo actúa en interés plano, sin gracia y con interés en gracia encendido

Código: [ScheduleBuilder.cs:131](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L131), [OctopusScheduleConfigurationFactory.cs:75](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L75).

Entrega el 01-01-2026 (45 días). Interés de la primera cuota:

| Tipo | Interés en gracia | Ajuste apagado | Ajuste encendido |
| --- | --- | --- | --- |
| Interés plano | apagado | 20.000 | 20.000 |
| Interés plano | encendido | 20.000 | 29.032 |
| Capital fijo | apagado | 20.384 | 20.384 |
| Capital fijo | encendido | 29.589 | 29.589 |
| Cuota fija | apagado | 20.384 | 20.384 |
| Cuota fija | encendido | 29.589 | 29.589 |

- Comprobado: cambia en una sola de las seis combinaciones; en las otras se ignora sin avisar

## R07. En base real, el año completo se decide por la fecha de vencimiento

Código: [BaseInstallmentCalculationPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/BaseInstallmentCalculationPolicy.cs#L13), [ActualNumberOfDayYearPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/YearPolicy/ActualNumberOfDayYearPolicy.cs#L13).

Capital fijo de 10.000.000. Interés del período del 15 de diciembre al 15 de enero, 31 días:

| Vence | Días del año | Interés |
| --- | --- | --- |
| 15-01-2027 | 365 | 203.836 |
| 15-01-2028 | 366 | 203.279 |

- Comprobado: los 17 días de diciembre de 2027 también se dividen por 366, aunque ese año tiene 365

## R08. Las bases 30/360 y 30/real solo existen para cuotas mensuales

Código: [OctopusScheduleConfigurationFactory.cs:121](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L121), [OctopusScheduleConfigurationFactory.cs:125](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L125).

Capital fijo. Interés de la primera cuota según la base:

| Base | Mensual | Cada 14 días |
| --- | --- | --- |
| Real/real | 20.384 | 9.205 |
| 30/real | 19.726 | 9.205 |
| Real/360 | 20.667 | 9.333 |
| 30/360 | 20.000 | 9.333 |

- Comprobado: en cuotas mensuales las cuatro bases dan intereses distintos
- Comprobado: cada 14 días, 30/real es igual a real/real y 30/360 es igual a real/360

## R09. El interés plano se cobra siempre sobre el monto inicial y no mira los días del mes

Código: [BaseInstallmentCalculationPolicy.cs:22](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/BaseInstallmentCalculationPolicy.cs#L22), [MonthlyPeriodPolicy.cs:40](../../modernizador/antiguo/original/OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs#L40).

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 15-02-2026 | 166.667 | 20.000 | 186.667 | 1.000.000 |
| 2 | 15-03-2026 | 166.667 | 20.000 | 186.667 | 833.333 |
| 3 | 15-04-2026 | 166.667 | 20.000 | 186.667 | 666.666 |
| 4 | 15-05-2026 | 166.667 | 20.000 | 186.667 | 499.999 |
| 5 | 15-06-2026 | 166.667 | 20.000 | 186.667 | 333.332 |
| 6 | 15-07-2026 | 166.665 | 20.000 | 186.665 | 166.665 |

- Comprobado: el interés es el mismo en las seis cuotas, aunque el saldo baje
- Comprobado: en cuotas mensuales, cambiar la base de días no cambia nada

## R10. En gracia no se paga capital, y el interés no cobrado se pierde

Código: [ScheduleBuilder.cs:92](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L92), [ScheduleBuilder.cs:32](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L32), [FixedPrincipalInstallmentCalculationPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/FixedPrincipalInstallmentCalculationPolicy.cs#L13).

Capital fijo con 2 cuotas de gracia de un total de 6.

| Cuota | Capital, sin interés en gracia | Interés | Capital, con interés en gracia | Interés |
| --- | --- | --- | --- | --- |
| 1 | 0 | 0 | 0 | 20.384 |
| 2 | 0 | 0 | 0 | 18.411 |
| 3 | 250.000 | 20.384 | 250.000 | 20.384 |
| 4 | 250.000 | 14.795 | 250.000 | 14.795 |
| 5 | 250.000 | 10.192 | 250.000 | 10.192 |
| 6 | 250.000 | 4.932 | 250.000 | 4.932 |

- Comprobado: el capital se reparte en las 4 cuotas restantes: la gracia no alarga el crédito
- Comprobado: si no se cobra en gracia, ese interés no aparece después: las cuotas 3 a 6 son iguales en ambos casos

## R11. La gracia debe ser menor que la cantidad de cuotas

Código: [ScheduleBuilder.cs:19](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L19).

| Cuotas | Gracia | Resultado |
| --- | --- | --- |
| 6 | 5 | la última cuota paga 1.000.000 de capital |
| 6 | 6 | ArgumentException |
| 0 | 0 | ArgumentException |

- Comprobado: con una menos que las cuotas, todo el capital queda en la última
- Comprobado: si es igual se rechaza, y eso también descarta un crédito con cero cuotas

## R12. El medio peso se redondea hacia arriba, no al par más cercano

Código: [IntegerRoundingPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/RoundingPolicy/IntegerRoundingPolicy.cs#L13), [TwoDecimalRoundingPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/RoundingPolicy/TwoDecimalRoundingPolicy.cs#L13).

Interés plano de un crédito de 1.025: 1.025 × 24 % ÷ 12 = 20,5.

| Cálculo | Interés |
| --- | --- |
| Sistema antiguo | 21 |
| Redondeo por defecto de .NET (al par) | 20 |

- Comprobado: el sistema antiguo cobra 21; olvidar este detalle al migrar daría 20

## R13. El interés se redondea a 4 decimales en cada operación, antes del redondeo final

Código: [BaseInstallmentCalculationPolicy.cs:14](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/BaseInstallmentCalculationPolicy.cs#L14), [OCurrency.cs:131](../../modernizador/antiguo/original/OpenCBS.Shared/OCurrency.cs#L131), [OCurrency.cs:167](../../modernizador/antiguo/original/OpenCBS.Shared/OCurrency.cs#L167).

Capital fijo de 100.017 al 18,5 %, 31 días. La cuenta exacta es 1.571,49998….

| Cálculo | Interés |
| --- | --- |
| Sistema antiguo: 1.571,5000 y después redondea | 1.572 |
| Un solo redondeo al final | 1.571 |

- Comprobado: el redondeo doble cobra un peso más que la cuenta directa

## R14. Lo que falta o sobra por redondeo va entero a una cuota, y puede dejarla negativa

Código: [BaseAdjustmentPolicy.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/AdjustmentPolicy/BaseAdjustmentPolicy.cs#L13), [LastInstallmentAdjustmentPolicy.cs:14](../../modernizador/antiguo/original/OpenCBS.Engine/AdjustmentPolicy/LastInstallmentAdjustmentPolicy.cs#L14).

Capital fijo de 1.000 en 60 cuotas, sin decimales: 1.000 ÷ 60 = 16,67, que se redondea a 17.

Cuotas 57 a 60:

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 57 | 15-10-2030 | 17 | 1 | 18 | 48 |
| 58 | 15-11-2030 | 17 | 1 | 18 | 31 |
| 59 | 15-12-2030 | 17 | 0 | 17 | 14 |
| 60 | 15-01-2031 | -3 | 0 | -3 | -3 |

- Comprobado: el capital suma exactamente 1.000
- Comprobado: para lograrlo, la última cuota tiene capital negativo

## R15. Si el ajuste va en la primera cuota, el saldo se corrige pero el interés no

Código: [FirstInstallmentAdjustmentPolicy.cs:14](../../modernizador/antiguo/original/OpenCBS.Engine/AdjustmentPolicy/FirstInstallmentAdjustmentPolicy.cs#L14), [FirstInstallmentAdjustmentPolicy.cs:17](../../modernizador/antiguo/original/OpenCBS.Engine/AdjustmentPolicy/FirstInstallmentAdjustmentPolicy.cs#L17).

El mismo crédito de 1.000 en 60 cuotas, en base 30/360 (2 % mensual) y con el ajuste en la primera cuota. Cuotas 1 a 4:

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 15-02-2026 | -3 | 20 | 17 | 1.000 |
| 2 | 15-03-2026 | 17 | 20 | 37 | 1.003 |
| 3 | 15-04-2026 | 17 | 19 | 36 | 986 |
| 4 | 15-05-2026 | 17 | 19 | 36 | 969 |

- Comprobado: la primera cuota absorbe la diferencia y los saldos siguientes se corrigen
- Comprobado: los intereses son los mismos que con el ajuste al final: en 23 de 60 cuotas no corresponden al saldo que se muestra

## R16. La cuota fija parte de la fórmula estándar y se corrige por intentos, hasta 1.000

Código: [AnnuityInstallmentCalculationPolicy.cs:40](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L40), [AnnuityInstallmentCalculationPolicy.cs:72](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L72), [AnnuityInstallmentCalculationPolicy.cs:73](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L73).

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 15-02-2026 | 158.014 | 20.384 | 178.398 | 1.000.000 |
| 2 | 15-03-2026 | 162.896 | 15.502 | 178.398 | 841.986 |
| 3 | 15-04-2026 | 164.556 | 13.842 | 178.398 | 679.090 |
| 4 | 15-05-2026 | 168.248 | 10.150 | 178.398 | 514.534 |
| 5 | 15-06-2026 | 171.339 | 7.059 | 178.398 | 346.286 |
| 6 | 15-07-2026 | 174.947 | 3.451 | 178.398 | 174.947 |

La fórmula estándar da una cuota de 178.526.

- Comprobado: las cinco primeras cuotas son iguales, y la última solo puede diferir por el redondeo
- Comprobado: la cuota no es la de la fórmula estándar, porque se corrige por los días de cada mes

## R17. Con tasa y plazo altos, esos intentos se alejan en vez de acercarse

Código: [AnnuityInstallmentCalculationPolicy.cs:72](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L72), [AnnuityInstallmentCalculationPolicy.cs:73](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L73).

Cuota fija de 1.000.000. La fórmula estándar sirve de referencia.

| Tasa anual | Cuotas | Fórmula estándar | Primera cuota | Última cuota |
| --- | --- | --- | --- | --- |
| 84 % | 24 | 87.189 | 87.030 | 87.008 |
| 100 % | 60 | 84.023 | 7.093.267.387 | -10.297.326.570.666 |
| 84 % | 84 | 70.239 | OverflowException |  |

- Comprobado: al 100 % en 60 cuotas, la primera cuota supera el monto del crédito y la última es negativa
- Comprobado: al 84 % en 84 cuotas, el cálculo se interrumpe por desborde numérico

## R18. En cuota fija, mover los días inhábiles también cambia los montos

Código: [AnnuityInstallmentCalculationPolicy.cs:63](../../modernizador/antiguo/original/OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs#L63), [ScheduleBuilder.cs:49](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L49).

Vencimiento los días 1. El 01-03-2026 es domingo: adelantado cae el viernes 27-02, y un mes hacia atrás desde ahí tiene 31 días en vez de 28.

| Días inhábiles | Cuotas 1 a 5 | Cuota 6 |
| --- | --- | --- |
| Sin mover | 178.300 | 178.297 |
| Adelantar | 178.720 | 176.067 |
| Atrasar | 178.300 | 178.297 |

- Comprobado: adelantar sube la cuota, aunque la regla R03 diga que mover la fecha no cambia los montos
- Comprobado: la cuota se busca con las fechas movidas, pero el interés que se cobra usa las fechas sin mover: el interés de la primera es el mismo y la diferencia termina en la última cuota

## R19. El motor no valida montos, tasas ni fechas

Código: [ScheduleBuilder.cs:13](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L13), [ScheduleBuilder.cs:19](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L19).

Capital fijo. Primera cuota de tres créditos imposibles:

| Entrada | Capital | Interés |
| --- | --- | --- |
| Primera cuota un mes antes de la entrega | 166.667 | -18.411 |
| Monto de -1.000.000 | -166.667 | -20.384 |
| Tasa de -24 % | 166.667 | -20.384 |

- Comprobado: los tres se calculan sin error y dan montos negativos

## R20. Un período de cero meses y cero días hace fallar el cálculo

Código: [OctopusScheduleConfigurationFactory.cs:68](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L68), [CustomPeriodPolicy.cs:56](../../modernizador/antiguo/original/OpenCBS.Engine/PeriodPolicy/CustomPeriodPolicy.cs#L56).

| Tipo | Resultado |
| --- | --- |
| Interés plano | OverflowException |
| Capital fijo | OverflowException |
| Cuota fija | OverflowException |

- Comprobado: falla en los tres tipos, por dividir por cero días

## R21. El ajuste «aproximado» se trata como «última cuota», y un tipo sin fórmula se rechaza

Código: [OctopusScheduleConfigurationFactory.cs:176](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L176), [OctopusScheduleConfigurationFactory.cs:112](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L112), [ScheduleBuilder.cs:16](../../modernizador/antiguo/original/OpenCBS.Engine/ScheduleBuilder.cs#L16).

| Opción | Resultado |
| --- | --- |
| Ajuste «última cuota» | última cuota de 178.399 |
| Ajuste «aproximado» | última cuota de 178.399 |
| Tipo de crédito personalizado | ArgumentException |

- Comprobado: «aproximado» y «última cuota» dan la misma tabla
- Comprobado: el tipo personalizado se rechaza en este motor

## R22. Dos créditos preparados a la vez comparten la duración del período

Código: [OctopusScheduleConfigurationFactory.cs:125](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L125), [CustomPeriodPolicy.cs:51](../../modernizador/antiguo/original/OpenCBS.Engine/PeriodPolicy/CustomPeriodPolicy.cs#L51).

Se prepara un crédito cada 14 días; antes de calcularlo, se prepara otro trimestral con la misma fábrica.

| Cuota | Vence, calculado solo | Interés | Vence, con otro crédito en medio | Interés |
| --- | --- | --- | --- | --- |
| 1 | 29-01-2026 | 9.205 | 29-01-2026 | 59.178 |
| 2 | 12-02-2026 | 7.671 | 29-04-2026 | 49.315 |
| 3 | 26-02-2026 | 6.137 | 28-07-2026 | 39.452 |

- Comprobado: el crédito de 14 días termina con vencimientos cada 90 días y otro interés

## R23. Los feriados se copian al crear la fábrica; los que se agregan después no cuentan

Código: [OctopusScheduleConfigurationFactory.cs:35](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L35), [OctopusScheduleConfigurationFactory.cs:37](../../modernizador/antiguo/original/OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs#L37).

Vencimiento el martes 10-03-2026, atrasando los días inhábiles. Ese día se agrega como feriado.

| Fábrica | Vence |
| --- | --- |
| Creada antes del feriado | 10-03-2026 |
| Creada después | 11-03-2026 |

- Comprobado: la fábrica que ya existía no se entera del feriado nuevo

## R24. Hay otro motor de cuotas, más antiguo, que entiende distinto los mismos datos

Código: [Loan.cs:1007](../../modernizador/antiguo/original/OpenCBS.CoreDomain/Contracts/Loans/Loan.cs#L1007), [Loan.cs:948](../../modernizador/antiguo/original/OpenCBS.CoreDomain/Contracts/Loans/Loan.cs#L948), [FixedInstallmentStrategy.cs:76](../../modernizador/antiguo/original/OpenCBS.CoreDomain/Contracts/Loans/CalculateInstallments/Declining/FixedInstallmentStrategy.cs#L76), [FlatStrategy.cs:178](../../modernizador/antiguo/original/OpenCBS.CoreDomain/Contracts/Loans/CalculateInstallments/Flat/FlatStrategy.cs#L178).

Cuota fija en base 30/360, con primer vencimiento el 31-01-2026. Los dos reciben la tasa 0,24.

| Cuota | Vence (motor de las pantallas) | Interés | Vence (motor más antiguo) | Interés |
| --- | --- | --- | --- | --- |
| 1 | 31-01-2026 | 20.000 | 31-01-2026 | 240.000 |
| 2 | 28-02-2026 | 16.829 | 28-02-2026 | 218.142 |
| 3 | 28-03-2026 | 13.596 | 31-03-2026 | 191.039 |
| 4 | 28-04-2026 | 10.297 | 30-04-2026 | 157.430 |
| 5 | 28-05-2026 | 6.932 | 31-05-2026 | 115.756 |
| 6 | 28-06-2026 | 3.500 | 30-06-2026 | 64.079 |

- Comprobado: el más antiguo toma 0,24 como tasa por cuota, no anual: cobra 240.000 en la primera, contra 20.000
- Comprobado: el más antiguo sí vuelve al 31 de marzo después de febrero

Interés plano en el motor más antiguo: 1.000 en 4 cuotas a una tasa de 2,55 % por cuota, con el ajuste en la primera. El interés total es 102, y 102 ÷ 4 = 25,5 se redondea a 26.

| Cuota | Vence | Capital | Interés | Total | Saldo antes de pagar |
| --- | --- | --- | --- | --- | --- |
| 1 | 15-02-2026 | 248 | 26 | 274 | 1.000 |
| 2 | 15-03-2026 | 250 | 26 | 276 | 750 |
| 3 | 15-04-2026 | 250 | 26 | 276 | 500 |
| 4 | 15-05-2026 | 250 | 26 | 276 | 250 |

- Comprobado: los 2 que sobran de interés se descuentan del capital: suma 998 en vez de 1.000
