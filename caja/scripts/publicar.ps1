<#
.SYNOPSIS
  Publica Caja como carpeta portable y .zip para Windows de 64 bits.
.DESCRIPTION
  La carpeta lleva su propio runtime de .NET en «runtime»: el computador del negocio no necesita instalar nada.
  El runtime se copia del SDK que se usa para compilar, así que publicar no descarga nada aparte de los
  paquetes NuGet del proyecto (la primera vez).
.EXAMPLE
  .\scripts\publicar.ps1 -Dotnet C:\ruta\al\sdk\dotnet.exe
#>
param([string]$Dotnet = 'dotnet', [switch]$SinPruebas)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$Dotnet = (Get-Command $Dotnet).Source
# La carpeta sale del propio SDK: el dotnet del PATH puede ser un enlace que está en otra parte.
Push-Location $raiz
$elegido = & $Dotnet --version
$linea = & $Dotnet --list-sdks | Where-Object { $_.StartsWith("$elegido ") } | Select-Object -First 1
Pop-Location
if ($linea -notmatch '\[(.+)\]') { throw 'No se encontró el SDK de .NET 10.' }
$sdk = Split-Path $Matches[1] -Parent
$env:DOTNET_ROOT = $sdk
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_NOLOGO = '1'

function Invoke-Dotnet { & $Dotnet @args; if ($LASTEXITCODE -ne 0) { throw "dotnet $($args[0]) terminó con error $LASTEXITCODE." } }

$version = ([xml](Get-Content "$raiz\Directory.Build.props" -Encoding UTF8)).Project.PropertyGroup.Version
$salida = Join-Path $raiz 'publicado'
$carpeta = Join-Path $salida 'Caja'
$zip = Join-Path $salida "Caja-$version-win-x64.zip"
Write-Host "Caja $version"

if (-not $SinPruebas) {
    Invoke-Dotnet test "$raiz\tests\Caja.Pruebas" '-m:2' -v q --logger 'console;verbosity=normal' --filter 'Tipo!=Carga'
    Invoke-Dotnet test "$raiz\tests\Caja.PruebasEscritorio" '-m:2' -v q --logger 'console;verbosity=normal'
}

# Solo se borra lo que este mismo script genera.
if (Test-Path $carpeta) { Remove-Item $carpeta -Recurse -Force }
if (Test-Path $zip) { Remove-Item $zip -Force }

Invoke-Dotnet publish "$raiz\src\Caja.Escritorio" -c Release -r win-x64 --self-contained false '-m:2' -v q -o $carpeta `
    '-p:AppHostRelativeDotNet=runtime' '-p:DebugType=none' '-p:DebugSymbols=false'

# Runtime propio, el mismo con que se compiló.
$necesita = (Get-Content "$carpeta\Caja.runtimeconfig.json" -Raw | ConvertFrom-Json).runtimeOptions.frameworks
$minima = [version]($necesita | Where-Object name -eq 'Microsoft.WindowsDesktop.App').version
$rt = Get-ChildItem "$sdk\shared\Microsoft.WindowsDesktop.App" -Directory | Where-Object { $_.Name -match '^[\d.]+$' -and [version]$_.Name -ge $minima -and ([version]$_.Name).Major -eq $minima.Major } | Sort-Object { [version]$_.Name } | Select-Object -Last 1
if (-not $rt) { throw "El SDK de $sdk no trae el runtime de escritorio $minima o superior." }
foreach ($parte in "host\fxr\$($rt.Name)", "shared\Microsoft.NETCore.App\$($rt.Name)", "shared\Microsoft.WindowsDesktop.App\$($rt.Name)") {
    if (-not (Test-Path "$sdk\$parte")) { throw "Falta $parte en $sdk." }
    New-Item -ItemType Directory -Force (Split-Path "$carpeta\runtime\$parte") | Out-Null
    Copy-Item "$sdk\$parte" "$carpeta\runtime\$parte" -Recurse
}
# Textos de .NET en otros idiomas: no se usan.
Get-ChildItem "$carpeta\runtime\shared\Microsoft.WindowsDesktop.App\$($rt.Name)" -Directory | Where-Object Name -ne 'es' | Remove-Item -Recurse -Force
New-Item -ItemType Directory -Force "$carpeta\licencias" | Out-Null
Copy-Item "$sdk\LICENSE.txt" "$carpeta\licencias\dotnet-LICENSE.txt"
Copy-Item "$sdk\ThirdPartyNotices.txt" "$carpeta\licencias\dotnet-ThirdPartyNotices.txt"
Copy-Item "$raiz\docs\LICENCIAS.txt" "$carpeta\licencias\LICENCIAS.txt"
Copy-Item "$raiz\docs\LEEME.txt" "$carpeta\LEEME.txt"

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($carpeta, $zip, 'Optimal', $true)
$mb = { param($b) '{0:N0} MB' -f ($b / 1MB) }
Write-Host "Carpeta: $carpeta ($(& $mb (Get-ChildItem $carpeta -Recurse -File | Measure-Object Length -Sum).Sum))"
Write-Host "Zip:     $zip ($(& $mb (Get-Item $zip).Length))"
Write-Host "Runtime: .NET $($rt.Name)"
Write-Host "SHA-256: $((Get-FileHash $zip -Algorithm SHA256).Hash)"
