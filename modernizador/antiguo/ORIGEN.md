# Origen del código antiguo

`original/` contiene una parte de **OpenCBS Desktop**, un sistema de microcréditos
desarrollado por OCTO Technology, OXUS Development Network y OpenCBS.

- Repositorio: https://github.com/OpenCBS/OpenCBS-Desktop
- Versión copiada: commit `3474ff24f0d78e74e43f586a32c2601df39beba4`
- Licencia: LGPL. La mayoría de los archivos dice «versión 2 o posterior» en su encabezado y el
  instalador original incluye la versión 3. Aquí se distribuye bajo la **LGPL versión 3 o
  posterior** ([COPYING.LESSER](COPYING.LESSER), [COPYING](COPYING)).

## Qué se copió

Los archivos `.cs` que compilan seis proyectos: `OpenCBS.Engine` (el cálculo de cuotas) y los que
necesita, `CoreDomain`, `Shared`, `Enums`, `ExceptionsHandler` y `MultiLanguage`. Están **sin
modificar, byte por byte**, con sus avisos de autoría.

No se copiaron pantallas, base de datos, reportes, logos, traducciones, bibliotecas compiladas ni
el ejecutable `buildinfo.exe`, que el proyecto original corría al compilar.

## Qué es propio

`Directory.Build.props`, `dominio/OpenCBS.CoreDomain.csproj`, `dominio/RevisionOriginal.cs` y
`motor/OpenCBS.Engine.csproj` reemplazan a los archivos de compilación originales. El motor queda en
un DLL y los otros cinco proyectos, juntos en otro.
