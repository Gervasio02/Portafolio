# Modernizador

Toma el módulo que calcula las cuotas de un crédito en OpenCBS Desktop (C#, .NET Framework 4.0) para
llevarlo a .NET 10 y demostrar, caso por caso, que da los mismos resultados.

Estado: **etapa 6, lista para publicar**. Se publica en Azure al llegar a `main`. El plan
completo está en la [propuesta](../docs/modernizador/propuesta.md); los resultados, en la
[etapa 1](../docs/modernizador/etapa-1.md), el [diagnóstico](../docs/modernizador/diagnostico.md), la
[etapa 3](../docs/modernizador/etapa-3.md), la [etapa 4](../docs/modernizador/etapa-4.md), la
[etapa 5](../docs/modernizador/etapa-5.md) y la [etapa 6](../docs/modernizador/etapa-6.md).

| Carpeta | Contenido |
| --- | --- |
| `antiguo/` | Código original de OpenCBS sin modificar, su licencia y los proyectos que lo compilan ([origen](antiguo/ORIGEN.md)) |
| `nuevo/` | El mismo cálculo en .NET 10, sin dependencias del código antiguo |
| `grabador/` | Consola que calcula créditos ficticios con el motor antiguo y guarda cada cuota sin redondear |
| `diagnostico/` | Consola que ejecuta un caso por cada regla encontrada y genera la [evidencia](../docs/modernizador/evidencia.md) |
| `casos/` | 232 créditos elegidos y 2.000 al azar, con las cuotas que calculó el sistema antiguo. Los graba `grabador/`: no se editan a mano. `errores.json` lo genera `comparador/`. `diferencias-aceptadas.json` sí se edita, solo con aprobación de una persona |
| `comparador/` | Consola que compara cuota por cuota contra `casos/`, sin tolerancia, y se prueba con [cuatro errores preparados](../docs/modernizador/errores-preparados.md) |
| `web/` | La página, en ASP.NET Core Razor Pages. Calcula con los dos motores, sin base de datos ni cuentas |
| `pruebas/` | Pruebas del módulo nuevo, del comparador, del lector de casos y de la página |
| `imagen/` | La prueba de la página empaquetada y el guion para volver a una versión anterior en Azure |
| `pruebas-navegador/` | Pruebas de la página en Chromium, con Playwright |

## Ejecutar

Requiere el SDK de .NET 10. Las referencias de .NET Framework se descargan de NuGet al compilar. Desde
`modernizador/`:

```powershell
dotnet build antiguo/motor/OpenCBS.Engine.csproj -c Release
dotnet build grabador/Grabador.csproj -c Release
dotnet test pruebas/Pruebas.csproj -c Release
dotnet run --project comparador -c Release -- nuevo casos/diferencias-aceptadas.json casos/elegidos.json casos/azar.json
dotnet run --project comparador -c Release -- ambos 2027
dotnet run --project comparador -c Release -- antiguo casos/elegidos.json casos/azar.json
dotnet run --project comparador -c Release -- errores casos/elegidos.json casos/azar.json ../docs/modernizador/errores-preparados.md casos/errores.json
```

Para abrir la página en `http://localhost:4109`, sin claves ni configuración, después de compilar el motor antiguo:

```powershell
dotnet run --project web -c Release --urls http://localhost:4109
```

La ruta de salud es `/health`. Los topes de plazo, monto, tasa y solicitudes están en `web/appsettings.json`. Las pruebas
de navegador levantan la página solas, en el puerto 4119, y necesitan que `web/` esté compilada en Release:

```powershell
cd pruebas-navegador
npm ci
npx playwright install chromium
npm test
```

`nuevo` y `antiguo` comparan cada motor con lo grabado. `ambos` calcula con los dos a la vez la malla completa y
otros 2.000 créditos al azar; el número es la semilla.

## Publicar

Al llegar a `main`, el flujo `modernizador.yml` prueba todo, arma la imagen con esa misma compilación y la publica en
Azure Container Apps como `modernizador-gervasio-std`. No usa secretos ni base de datos. Para armar la imagen a mano se
necesita Docker:

```powershell
dotnet publish web/Web.csproj -c Release -o publicado -p:UseAppHost=false
docker build -t modernizador .
docker run --rm -p 8080:8080 --cpus 0.25 --memory 512m modernizador
node imagen/probar.mjs http://localhost:8080
```

La última línea se corre en otra terminal. La imagen confía en la cabecera `X-Forwarded-For` que agrega Azure: no la
expongas directo a internet, porque el límite por minuto se podría saltar.

Para **volver a una versión anterior**: *Actions → Modernizador → Run workflow* en `main`, con el commit completo en
`volver_a`.

## Volver a generar los archivos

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
