# Etapa 5: la página

Fecha: 26 de diciembre de 2026. El sistema antiguo y el nuevo ya se pueden comparar desde el navegador, por ahora solo en
un PC. El código está en [`modernizador/web/`](../../modernizador/web).

## Qué hace cada lámina

La página se lee como un plano de remodelación: en negro lo que queda, en amarillo lo que se retira y en rojo lo nuevo.

| Lámina | Qué se puede hacer |
| --- | --- |
| Planta general | Ver cuánto pesa cada parte del sistema y cuál es la única que se cambia |
| Comparar | Calcular un crédito con los dos motores y poner una tabla sobre la otra |
| Romper la migración | Meter uno de cuatro errores y ver qué créditos lo delatan |
| Cambio gradual | Decidir quién responde a diez créditos: el antiguo, los dos o el nuevo, y volver atrás |
| Diagnóstico | Leer las 24 reglas con su caso y la línea del código antiguo |
| Bitácora de IA | Ver qué propuso la IA, qué decidió Gervasio y qué lo prueba |

Una visita guiada de seis pasos recorre todo. Es opcional, avanza cuando la persona hace la acción y se puede cerrar y
retomar.

## Límites y datos

- **Topes:** 48 cuotas, 10.000.000 de monto, 200 % de tasa y 40 cálculos por minuto por dirección IP. Están en
  [`appsettings.json`](../../modernizador/web/appsettings.json).
- **Un cálculo antiguo a la vez.** Ese motor mezcla dos créditos si los calcula juntos (regla R22). Los demás esperan
  hasta 10 segundos y, si hay más de ocho en la fila, la página pide volver a intentar.
- **No guarda lo que escribe cada visitante.** No hay cuentas, cookies ni base de datos. El crédito viaja en la dirección
  de la página, y el paso de la visita queda en el navegador. El servidor recuerda en memoria los últimos resultados por
  crédito, sin saber quién los pidió.
- **No usa IA** ni servicios externos.

## Cómo se probó

- 61 pruebas de .NET, 44 de ellas de la página: topes, límite por minuto, motor ocupado, 24 solicitudes en tandas de seis
  a la vez, cabeceras de seguridad y que cada ejemplo muestre lo que dice su nota.
- 9 pruebas en Chromium: las láminas a 1440, 390 y 320 px sin desbordes ni números cortados, la visita completa, la
  superposición de las hojas, el formulario y la página sin JavaScript.

Las pruebas corrigieron tres cosas antes de publicar: la nota de un ejemplo que no coincidía con su tabla, números
cortados en pantallas angostas y un error de lista sin mensaje.

## Qué falta

- **Medir en Azure.** Los tiempos que muestra la página son del equipo donde corre. Con menos procesador, el motor
  antiguo tardará más y quizás haya que bajar el tope de cuotas.
- **La dirección IP real** detrás de Azure, para que el límite por minuto sea por visitante. Se configura en la etapa 6.
- Los enlaces al código y a los informes apuntan a `main`: funcionan cuando se fusionen los PR de las etapas anteriores.
- Un segundo agente todavía no ha revisado el módulo nuevo, como pedía la propuesta. La bitácora lo dice.
