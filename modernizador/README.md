# Modernizador

Toma el módulo que calcula las cuotas de un crédito en OpenCBS Desktop (C#, .NET Framework 4.0) para
llevarlo a .NET 10 y demostrar, caso por caso, que da los mismos resultados.

Estado: **etapa 2, diagnóstico**. Todavía no hay módulo nuevo ni página web. El plan
completo está en la [propuesta](../docs/modernizador/propuesta.md); los resultados, en la
[etapa 1](../docs/modernizador/etapa-1.md) y el [diagnóstico](../docs/modernizador/diagnostico.md).

| Carpeta | Contenido |
| --- | --- |
| `antiguo/` | Código original de OpenCBS sin modificar, su licencia y los proyectos que lo compilan ([origen](antiguo/ORIGEN.md)) |
| `grabador/` | Consola que calcula créditos ficticios con el motor antiguo y guarda cada cuota sin redondear |
| `diagnostico/` | Consola que ejecuta un caso por cada regla encontrada y genera la [evidencia](../docs/modernizador/evidencia.md) |

## Ejecutar

Requiere el SDK de .NET 10. Las referencias de .NET Framework se descargan de NuGet al compilar. Desde
`modernizador/`:

```powershell
dotnet build antiguo/motor/OpenCBS.Engine.csproj -c Release
dotnet build grabador/Grabador.csproj -c Release
.\grabador\bin\Release\net48\grabador.exe resultados\net48.txt 13
dotnet grabador\bin\Release\net10.0\grabador.dll resultados\net10.txt 13
fc.exe /b resultados\net48.txt resultados\net10.txt
```

El `13` calcula uno de cada 13 casos. Sin ese número se calculan los 20.736 y tarda unos
ocho minutos en total.
La parte de .NET Framework solo corre en Windows.

Para volver a generar la evidencia del diagnóstico:

```powershell
dotnet run --project diagnostico -c Release -f net10.0 -- .. ../docs/modernizador/evidencia.md
```

## Licencia

Toda la carpeta `modernizador/` se distribuye bajo la LGPL versión 3 o posterior.
