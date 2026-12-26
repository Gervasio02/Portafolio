# Modernizador: sistema elegido y primera versión

Fecha: 26 de diciembre de 2026. Estado: **propuesta, falta la aprobación de Gervasio**.
No se ha descargado, instalado, compilado ni publicado nada. El código ajeno se leyó
en GitHub, sin clonar los repositorios.

## Resumen

- **Sistema recomendado:** [OpenCBS Desktop](https://github.com/OpenCBS/OpenCBS-Desktop),
  un programa real de microcréditos en C#, WinForms, .NET Framework 4.0 y SQL Server.
- **Primer módulo:** el cálculo de la tabla de pagos de un crédito (fechas, capital,
  interés y saldo de cada cuota).
- **Qué verá el visitante:** ingresa un crédito ficticio, lo calculan el código antiguo y el
  nuevo, y la página compara cuota por cuota. También puede activar errores típicos de una
  migración y ver si la comparación los detecta.
- **Costo:** US$ 0 mientras quepa en la cuota gratuita de Azure. La página pública no usa IA.
- **Mayor duda técnica:** que el código antiguo corra en Linux, porque Azure Container Apps
  no acepta contenedores Windows. Se resuelve en la etapa 1 y hay plan B.

## 1. Comparación

| | OpenCBS Desktop | SambaPOS 3 | eShopModernizing | Mess Management | OpenPetra |
| --- | --- | --- | --- | --- | --- |
| Qué es | Microcréditos | Caja para restaurantes | Catálogo de ejemplo de Microsoft | Cobros e inventario de un casino universitario | Gestión de organizaciones sin fines de lucro |
| Licencia | LGPL, [versión 2 o posterior](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/SolutionInfo.Template.cs) | Sin archivo de licencia en la [copia revisada](https://github.com/sdselite/SambaPOS-3) | [MIT](https://github.com/dotnet-architecture/eShopModernizing/blob/main/LICENSE) | [MIT](https://github.com/SSMS-Pilani/Mess-Management-System/blob/master/LICENSE.md) | [GPL 3](https://github.com/openpetra/openpetra/blob/master/LICENSE) |
| ¿Se puede modificar y publicar? | Sí, con la misma licencia | No queda claro | Sí | Sí | Sí, con la misma licencia |
| Tecnología | C#, WinForms, [.NET Framework 4.0](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.GUI/OpenCBS.GUI.csproj) | C#, WPF, [.NET Framework 4.0](https://github.com/sdselite/SambaPOS-3/blob/master/Samba.Domain/Samba.Domain.csproj) | C#, WinForms y WCF, [.NET Framework 4.7](https://github.com/dotnet-architecture/eShopModernizing/blob/main/eShopLegacyNTier/src/eShopWinForms/eShopWinForms.csproj) | VB.NET, WinForms, [.NET Framework 4.0](https://github.com/SSMS-Pilani/Mess-Management-System/blob/master/Mess%20Management%20System/Mess%20Management%20System.vbproj) | C# con cliente web |
| Tamaño | 1.237 archivos C# y 112 SQL | 46 proyectos C# | Formulario principal con un controlador de 160 líneas | 30 formularios y pantallas | 514 archivos C# |
| Base de datos | [SQL Server](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Sql/CreateDatabase_v15.8.0.0.sql) | No la comprobé | [SQL Server](https://github.com/dotnet-architecture/eShopModernizing/blob/main/README.md) | [MySQL](https://github.com/SSMS-Pilani/Mess-Management-System/blob/master/Mess%20Management%20System/dbConnection.vb) | No la comprobé |
| Reglas que valga la pena migrar | Muchas: interés, redondeo, gracia, feriados, mora, prepago | Buenas: impuestos, descuentos y recargos | Casi ninguna | Pocas, mezcladas con pantallas y consultas | Muchas, pero no son de escritorio |
| Pruebas propias | Sí, de [cálculo](https://github.com/OpenCBS/OpenCBS-Desktop/tree/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Engine.Tests) y de [cuotas](https://github.com/OpenCBS/OpenCBS-Desktop/tree/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Test/CoreDomain/Contracts/CalculateInstallments) | Sí, [algunas](https://github.com/sdselite/SambaPOS-3/tree/master/Samba.Domain.Tests) | No las busqué | No vi ninguna | No las revisé |
| ¿Compila en este PC? | El módulo, probablemente; la app completa, no todavía | Probable, sin comprobar | Probable, sin comprobar | Falta el conector de MySQL | Su guía pide Linux |

«Probablemente» significa que revisé los proyectos y sus dependencias, pero no compilé:
para eso hay que descargar el código.

### Por qué OpenCBS

1. **Es un caso creíble.** Su [README](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/README.md)
   dice que se desarrolló entre 2013 y 2017, y parte del código lleva derechos de autor de
   2006 y 2007. Cooperativas, cajas y financieras usan programas parecidos.
2. **Un error cuesta plata.** Una diferencia de un peso por cuota se entiende sin saber
   programar.
3. **El primer módulo se puede separar.** El cálculo no consulta la base ni usa Crystal
   Reports.
4. **Tiene reglas escondidas de verdad.** Estas las encontré leyendo el código; falta
   confirmarlas ejecutándolo:

| Hallazgo | Dónde |
| --- | --- |
| Hay **dos motores** de cuotas. Las pantallas de crédito usan `OpenCBS.Engine`, pero la clase `Loan` conserva otro más antiguo. | [LoanServices.cs:1038](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Services/LoanServices.cs#L1038), [Loan.cs:1007](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.CoreDomain/Contracts/Loans/Loan.cs#L1007) |
| Un crédito que vence el 31 de enero pasa al 28 de febrero y después queda para siempre en el 28, porque cada fecha se calcula desde la anterior. | [ScheduleBuilder.cs:86](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Engine/ScheduleBuilder.cs#L86), [MonthlyPeriodPolicy.cs:16](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs#L16) |
| La opción «cobrar interés durante la gracia» también cambia el interés de la primera cuota cuando **no** hay gracia. | [ScheduleBuilder.cs:40](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Engine/ScheduleBuilder.cs#L40) |
| Todo monto se redondea a cuatro decimales al convertirse a la moneda interna, sin que se note en el cálculo. | [OCurrency.cs:88](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Shared/OCurrency.cs#L88) |
| En el motor más antiguo, el sobrante del **interés** se suma al **capital** de la primera cuota. Parece un error. | [FlatStrategy.cs:178](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.CoreDomain/Contracts/Loans/CalculateInstallments/Flat/FlatStrategy.cs#L178) |

### Por qué no los otros

- **SambaPOS 3** es el segundo mejor por sus reglas de impuestos y descuentos. Lo descarto
  porque el [repositorio original](https://github.com/emreeren/SambaPOS-3) ya no abre y la
  copia que revisé no trae licencia. Además, el portafolio ya tiene un punto de venta: Caja.
- **eShopModernizing** tiene la licencia más simple, pero su README lo presenta como un
  sistema antiguo hipotético y como un mantenedor de catálogo. No hay casi nada que comparar.
- **Mess Management** es real y está en Visual Basic, pero usa MySQL y arma las consultas
  dentro de las [pantallas](https://github.com/SSMS-Pilani/Mess-Management-System/blob/master/Mess%20Management%20System/formItemSale.vb#L70).
  Sirve como ejemplo de código riesgoso, no como vitrina de reglas de negocio.
- **OpenPetra** sigue activo y hoy se usa por la web: no muestra una migración de escritorio.

También miré dos cajas en Visual Basic 6. [Basic-POS](https://github.com/danreb/Basic-POS)
no trae licencia y guarda en un archivo de texto. A TPV Libre no pude entrar, porque
SourceForge rechazó la consulta. No encontré un sistema en Visual Basic con SQL Server,
reglas interesantes y licencia clara.

### Cuidados con la licencia

- La LGPL permite modificar y publicar si se mantienen los avisos, se indican los cambios y
  se entrega el código fuente. El módulo nuevo deriva del antiguo, así que toda la carpeta
  `modernizador/` quedaría bajo **LGPL 3 o posterior**. Las demás apps no cambian.
- El repositorio de OpenCBS no tiene un archivo `LICENSE` en la raíz. La licencia aparece en
  los encabezados del código, en la plantilla de la solución y en el
  [instalador](https://github.com/OpenCBS/OpenCBS-Desktop/blob/3474ff24f0d78e74e43f586a32c2601df39beba4/Src/OpenCBS.Installer/License/LGPL3.rtf).
  Los archivos del motor que leí no llevan encabezado propio; los cubre la plantilla. Lo
  considero suficiente para una demo, pero no es una opinión legal.
- Se copia solo el código necesario, fijado al commit `3474ff2`. No se copian los binarios
  incluidos (`Lib/`, `buildinfo.exe`), los logos ni los reportes de Crystal.
- La página dirá que es un ejercicio independiente, sin relación con OpenCBS.

## 2. Primera versión

### Módulo

Se migra lo que hoy hace `SimulateScheduleCreation` con `OpenCBS.Engine`: 48 archivos y
60 KB de C#, más las clases que usa de `CoreDomain`, `Shared` y `Enums`.

| Incluye | Opciones |
| --- | --- |
| Tipo de crédito | Cuota fija, capital fijo e interés plano |
| Base de días | Real/real, real/360, 30/real y 30/360 |
| Periodicidad | Diaria, mensual y personalizada |
| Gracia | Con y sin cobro de interés |
| Redondeo | Pesos o dos decimales; ajuste en la primera o la última cuota |
| Vencimiento en día inhábil | No mover, adelantar o atrasar |

### Casos que se comparan

- **Casos elegidos:** unos 200, que cubren las opciones de arriba y los bordes: fin de mes,
  año bisiesto, tasa cero, una sola cuota, gracia máxima, feriados seguidos y datos inválidos.
- **Casos al azar:** 2.000 con semilla fija, para que cualquiera pueda repetirlos.
- **Origen del resultado esperado:** se graba ejecutando el código antiguo en .NET Framework
  sobre Windows. Nunca lo escribe la IA ni se calcula con el código nuevo.
- **Criterio:** cada cuota debe coincidir en número, fecha, capital, interés y saldo, con
  **tolerancia cero**. Si el antiguo falla, el nuevo debe rechazar el mismo caso.
- **Errores heredados:** primero se copia el comportamiento, aunque parezca un error. Después
  se corrige solo si una persona lo aprueba, y queda en el informe como diferencia aceptada.

### Qué ve el visitante

1. **Comparar.** Elige un crédito de ejemplo o cambia monto, tasa, plazo y opciones. Ve las
   dos tablas, el tiempo de cada una y las diferencias marcadas.
2. **Romper la migración.** Activa uno de cuatro errores preparados: redondeo bancario, olvidar
   el ajuste final, mover mal los días inhábiles o «arreglar» el fin de mes sin avisar. La
   comparación muestra qué casos fallan y cuánta plata cambia.
3. **Cambio gradual.** Elige quién responde: el antiguo, ambos con el antiguo al mando o el
   nuevo. Si aparece una diferencia, vuelve al antiguo con un botón.
4. **Diagnóstico.** Mapa de módulos, reglas encontradas con enlace a la línea y riesgos.
5. **Bitácora de IA.** Qué propuso la IA, qué corrigió una persona y qué prueba lo respalda.

No puede dañar nada compartido: no hay cuentas, no se guarda lo que escribe, no se sube código
y su elección vive solo en su navegador. El servidor limita plazo, montos y solicitudes por
minuto.

**Roles:** ninguno. Calcular y comparar no requiere permisos distintos, y un inicio de sesión
solo estorbaría. «Quién aprueba» queda registrado en la bitácora y en los PR.

### Arquitectura

```text
modernizador/
  antiguo/     código de OpenCBS sin cambios de lógica, con su licencia y origen
  grabador/    consola .NET Framework (Windows) que graba los resultados esperados
  casos/       entradas y resultados en JSON
  nuevo/       módulo en .NET 10, sin dependencias del antiguo
  comparador/  compara cuota por cuota y genera el informe
  web/         ASP.NET Core Razor Pages, la misma base que BodegaNet
  pruebas/
```

- El módulo nuevo es una función pura: recibe un crédito y devuelve cuotas. No conoce la web
  ni la base.
- Antiguo y nuevo se usan detrás de la misma interfaz. Eso permite el cambio gradual.
- **Sin base de datos** en la primera versión. SQL Server entra cuando se migre un módulo que
  guarde datos.

**Cómo corre el código antiguo en la demo.** Azure Container Apps exige
[contenedores Linux](https://learn.microsoft.com/azure/container-apps/containers#limitations)
y .NET Framework solo funciona en Windows. Propongo:

1. Grabar los resultados en Windows con .NET Framework. Esa es la referencia.
2. Compilar el código antiguo para .NET Framework y cargar **ese mismo DLL** desde .NET 10 en
   Linux. Microsoft ofrece un [modo de compatibilidad](https://learn.microsoft.com/dotnet/standard/net-standard#net-framework-compatibility-mode)
   que sirve para algunas bibliotecas, no para todas.
3. Exigir que en Linux dé lo mismo que lo grabado en Windows en todos los casos.

La página lo explicará tal cual: es el código antiguo compilado, no el programa completo
corriendo en Windows. **Plan B:** si el DLL no carga o difiere, la demo compara solo los casos
grabados y el visitante elige entre ellos, sin montos libres.

### Publicación y costo

Una Container App más en `rg-portafolio-gervasio`, con el tamaño que usan las otras: 0,25 vCPU,
0,5 GiB, de cero a una réplica.

| Concepto | Estimación |
| --- | --- |
| Sin visitas | US$ 0: con cero réplicas [no se cobra consumo](https://learn.microsoft.com/azure/container-apps/billing#no-replicas-are-running) |
| Cuota gratuita | Alcanza para unas 200 horas al mes de una app de este tamaño, **compartidas con las otras ocho** |
| Pasada la cuota | Cerca de US$ 0,04 por hora encendida; 30 horas al mes serían US$ 1,1 |
| Base de datos | US$ 0, no usa |
| Imagen | Usa el registro actual; suma almacenamiento, que no calculé |

El precio por hora sale de la [API pública de precios de Azure](https://prices.azure.com/api/retail/prices?$filter=serviceName%20eq%20%27Azure%20Container%20Apps%27%20and%20armRegionName%20eq%20%27chilecentral%27)
para Chile Central. No revisé el consumo ni el saldo de la suscripción.

### Uso y costo de la IA

| Momento | Qué hace la IA | Qué hace una persona |
| --- | --- | --- |
| Diagnóstico | Lee el código y propone reglas con archivo y línea | Confirma cada regla con un caso ejecutado |
| Casos | Propone combinaciones y bordes | Aprueba la lista; el resultado lo da el sistema antiguo |
| Migración | Escribe el módulo nuevo por partes | Revisa cada PR |
| Revisión | Un segundo agente busca diferencias sin ver la explicación del primero | Decide qué se acepta |
| Página pública | **Nada** | — |

- **Con Claude Code**, como hasta ahora: sin cobro aparte mientras quepa en el plan de Gervasio.
- **Si se usara la API:** entre US$ 5 y 15 para toda la primera versión, con tope de US$ 15.
  Supone unos 350.000 tokens para leer el dominio completo una vez, 500.000 de entrada nueva,
  3 millones leídos desde caché y 200.000 de salida, con repeticiones. Usa los
  [precios de Opus 5.6](https://platform.claude.com/docs/en/about-claude/pricing): US$ 4 por
  millón de entrada y US$ 20 por millón de salida.

Aquí el código es público. Con un cliente, nada se envía a una IA externa sin su autorización
escrita.

### Qué queda fuera

- Pagos, mora, prepago, reprogramación, ahorro, contabilidad y reportes.
- El motor de cuotas más antiguo: se documenta, pero no se migra.
- Pantallas WinForms, SQL Server y migración de datos.
- Subir código propio para que la página lo analice.
- IA respondiendo en vivo.
- Decir que sirve para créditos reales o que cumple normas chilenas.

## 3. Etapas

Cada etapa es un PR. No se pasa a la siguiente sin cumplir el criterio.

| # | Etapa | Terminado cuando |
| --- | --- | --- |
| 0 | **Aprobación.** Gervasio aprueba el sistema, el alcance y las descargas. | Hay un sí explícito en el chat. |
| 1 | **Prueba de factibilidad.** Compilar el módulo antiguo y cargarlo en .NET 10. | Un crédito calculado en .NET Framework sobre Windows da lo mismo con el mismo DLL en Linux, o queda decidido el plan B. |
| 2 | **Diagnóstico.** Mapa de módulos, reglas y riesgos. | Cada regla tiene archivo, línea y un caso ejecutado que la demuestra. |
| 3 | **Red de seguridad.** Grabador, casos y comparador. | Dos grabaciones seguidas son idénticas, y el comparador detecta los cuatro errores preparados. |
| 4 | **Migración.** Fechas, después interés y redondeo, después los tres tipos de crédito. | Los 200 casos elegidos y los 2.000 al azar dan cero diferencias no aprobadas en CI. |
| 5 | **Demo web.** Las cinco vistas y los límites de uso. | Funciona en 1440, 390 y 320 px, con pruebas de navegador, y ningún visitante ve datos de otro. |
| 6 | **Publicación.** Contenedor, flujo de despliegue y README. | La ruta de salud responde en Azure y volver a la revisión anterior está probado. |
| 7 | **Portal.** La ficha y el caso de estudio los integra el chat 💻 Portafolio. | El portal enlaza la app y muestra su estado. |

El siguiente módulo sería el pago de cuotas con mora. Ahí sí entrarían SQL Server y la
migración de datos.

## 4. Qué hay en este PC y qué falta

| Pieza | Estado | Qué se necesita |
| --- | --- | --- |
| Visual Studio 2022 Community y MSBuild | Instalados | — |
| .NET Framework 4.8 y sus referencias | Instalados | — |
| Referencias de .NET Framework 4.0 | Incompletas | Paquete NuGet [`Microsoft.NETFramework.ReferenceAssemblies.net40`](https://www.nuget.org/packages/Microsoft.NETFramework.ReferenceAssemblies.net40) |
| SDK de .NET 10 | El comando `dotnet` solo muestra el 9.0.318 | Ubicar el que se usó para Caja o instalarlo |
| Docker | No aparece como comando | Probar Linux en GitHub Actions |
| SQL Server | El servicio existe, pero está deshabilitado y falta su ejecutable | Nada por ahora |
| Crystal Reports | No aparece instalado | Nada: solo lo pide la app completa |

### Permisos que incluye aprobar esta propuesta

1. Descargar el código de OpenCBS (unos 58 MB) en una carpeta temporal y copiar a
   `modernizador/antiguo/` solo lo necesario.
2. Descargar los paquetes NuGet de compilación y, si no aparece, el SDK de .NET 10.

Subir la rama, abrir PR, crear la app en Azure y publicar se piden aparte, cuando corresponda.

## 5. Riesgos

| Riesgo | Qué se hace |
| --- | --- |
| El DLL antiguo no carga en Linux o calcula distinto | Se sabe en la etapa 1; plan B con casos grabados |
| El motor arrastra demasiadas clases de `CoreDomain` | Se copia solo lo que usa; si hay que tocar lógica, se documenta y se vuelve a grabar |
| La IA «corrige» una regla sin avisar | Tolerancia cero y resultados grabados fuera de su control |
| Alguien lo toma como calculadora de créditos | Aviso visible de demostración con datos ficticios |
| Duda sobre la licencia | Avisos intactos, origen fijado y LGPL en toda la carpeta |
