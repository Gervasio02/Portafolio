# Modernizador

Toma el módulo que calcula las cuotas de un crédito en OpenCBS Desktop (C#, .NET Framework 4.0) para
llevarlo a .NET 10 y demostrar, caso por caso, que da los mismos resultados.

Estado: **etapa 3, casos y comparador**. Todavía no hay módulo nuevo ni página web. El plan
completo está en la [propuesta](../docs/modernizador/propuesta.md); los resultados, en la
[etapa 1](../docs/modernizador/etapa-1.md), el [diagnóstico](../docs/modernizador/diagnostico.md) y la
[etapa 3](../docs/modernizador/etapa-3.md).

| Carpeta | Contenido |
| --- | --- |
| `antiguo/` | Código original de OpenCBS sin modificar, su licencia y los proyectos que lo compilan ([origen](antiguo/ORIGEN.md)) |
| `grabador/` | Consola que calcula créditos ficticios con el motor antiguo y guarda cada cuota sin redondear |
| `diagnostico/` | Consola que ejecuta un caso por cada regla encontrada y genera la [evidencia](../docs/modernizador/evidencia.md) |
| `casos/` | 217 créditos elegidos y 2.000 al azar, con las cuotas que calculó el sistema antiguo. Los graba `grabador/`: no se editan a mano |
| `comparador/` | Consola que compara cuota por cuota contra `casos/`, sin tolerancia, y se prueba con [cuatro errores preparados](../docs/modernizador/errores-preparados.md) |
| `pruebas/` | Pruebas del comparador y del lector de casos |

## Ejecutar

Requiere el SDK de .NET 10. Las referencias de .NET Framework se descargan de NuGet al compilar. Desde
`modernizador/`:

```powershell
dotnet build antiguo/motor/OpenCBS.Engine.csproj -c Release
dotnet build grabador/Grabador.csproj -c Release
dotnet test pruebas/Pruebas.csproj -c Release
dotnet run --project comparador -c Release -- antiguo casos/elegidos.json casos/azar.json
dotnet run --project comparador -c Release -- errores casos/elegidos.json casos/azar.json ../docs/modernizador/errores-preparados.md
```

Para volver a grabar los casos (solo en Windows, con .NET Framework). Si no cambiaron, git no muestra diferencias:

```powershell
.\grabador\bin\Release\net48\grabador.exe elegidos casos\elegidos.json
.\grabador\bin\Release\net48\grabador.exe azar casos\azar.json
```

Para recorrer todas las opciones en los dos entornos y comparar byte por byte:

```powershell
.\grabador\bin\Release\net48\grabador.exe malla resultados\net48.txt 13
dotnet grabador\bin\Release\net10.0\grabador.dll malla resultados\net10.txt 13
fc.exe /b resultados\net48.txt resultados\net10.txt
```

El `13` calcula uno de cada 13 casos. Sin ese número se calculan los 20.736 y tarda unos
ocho minutos en total.

Para volver a generar la evidencia del diagnóstico:

```powershell
dotnet run --project diagnostico -c Release -f net10.0 -- .. ../docs/modernizador/evidencia.md
```

## Licencia

Toda la carpeta `modernizador/` se distribuye bajo la LGPL versión 3 o posterior.
