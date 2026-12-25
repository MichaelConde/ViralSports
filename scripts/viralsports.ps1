<#
.SYNOPSIS
  Enciende o apaga ViralSports en este ordenador: backend local + emulador Android + la app.

.DESCRIPTION
  Se usa desde encender.cmd y apagar.cmd (raíz del proyecto), que lo lanzan con -ExecutionPolicy Bypass para no
  depender de la política de scripts de Windows.

  encender  Crea backend\.env a partir de .env.example si falta, carga los datos de ejemplo la primera vez, arranca
            el backend en una ventana minimizada («ViralSports - backend»), abre el emulador viralsports_api36,
            espera a que Android termine de arrancar, instala la app si falta y la abre.
            Lo que ya estuviera encendido se deja como está, así que se puede repetir sin miedo.
  apagar    Cierra el emulador y el backend que abrió «encender».

.PARAMETER DatosDeEjemplo
  Con encender: borra los datos locales (backend\.data\dev) y vuelve a cargar los de ejemplo.

.PARAMETER DatosReales
  Con encender: usa otra base (backend\.data\real) con equipos reales, marcadores de OpenLigaDB (y de football-data.org si hay clave) y noticias de ESPN.
  La primera vez enseña los términos de esas fuentes y pide aceptarlos. No toca los datos de ejemplo.
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet('encender', 'apagar')][string]$Accion,
  [switch]$DatosDeEjemplo,
  [switch]$DatosReales
)

$raiz     = Split-Path -Parent $PSScriptRoot
$backend  = Join-Path $raiz 'backend'
$datos    = Join-Path $backend '.data\dev'
$pidFile  = Join-Path $backend '.data\backend.pid'
$apk      = Join-Path $raiz 'app\build\app\outputs\flutter-apk\app-debug.apk'
$sdk      = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { 'C:\Users\micha\develop\android-sdk' }
$adb      = Join-Path $sdk 'platform-tools\adb.exe'
$emulador = Join-Path $sdk 'emulator\emulator.exe'
$avd      = 'viralsports_api36'
$paquete  = 'dev.viralsports.viralsports'
# El APK de pruebas apunta a http://10.0.2.2:3000, que es este ordenador visto desde el emulador.
$puerto   = 3000
# 127.0.0.1 y no localhost: en Windows, localhost prueba antes ::1 (donde no escucha) y cada intento tarda ~2 s.
$salud    = "http://127.0.0.1:$puerto/v1/health"

function Write-Paso([string]$texto) { Write-Host "-> $texto" -ForegroundColor Cyan }
function Write-Bien([string]$texto) { Write-Host "   $texto" -ForegroundColor Green }
function Write-Aviso([string]$texto) { Write-Host "   $texto" -ForegroundColor Yellow }

# adb escribe avisos por stderr («daemon not running; starting now…»): se descartan.
function Invoke-Adb { & $adb @args 2>$null }

function Get-EmuladorSerie {
  foreach ($linea in @(Invoke-Adb devices)) {
    if ($linea -match '^(emulator-\d+)\s') { return $Matches[1] }
  }
  return $null
}

function Get-ProcesoEnPuerto {
  $conexion = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conexion) { return $conexion.OwningProcess }
  return $null
}

function Wait-Backend([int]$segundos) {
  for ($i = 0; $i -lt $segundos; $i++) {
    try {
      $respuesta = Invoke-WebRequest -Uri $salud -UseBasicParsing -TimeoutSec 2
      if ($respuesta.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Seconds 1
  }
  return $false
}

# Proceso del backend abierto por «encender», o $null. Se guarda también la hora de inicio para no confundirlo
# con otro proceso que haya heredado el mismo número.
function Get-BackendPropio {
  if (-not (Test-Path -LiteralPath $pidFile)) { return $null }
  $partes = @((Get-Content -LiteralPath $pidFile -TotalCount 1) -split ' ')
  if ($partes.Count -lt 2) { return $null }
  $proceso = Get-Process -Id ([int]$partes[0]) -ErrorAction SilentlyContinue
  if ($proceso -and $proceso.StartTime.Ticks -eq [long]$partes[1]) { return $proceso }
  return $null
}

# Prepara la base real la primera vez. La marca «real.listo» solo se escribe si la carga termina (se puede repetir).
function Initialize-DatosReales {
  $real = Join-Path $backend '.data\real'
  # El backend hereda esta variable, que manda sobre la de .env.
  $env:DATABASE_URL = 'pglite://./.data/real'
  $marca = Join-Path $backend '.data\real.listo'
  if ((Test-Path -LiteralPath $marca) -and (Test-Path -LiteralPath $real)) { return }
  Write-Host ''
  Write-Host 'Los datos reales salen de estos sitios. Lee sus condiciones antes de seguir:' -ForegroundColor Yellow
  Write-Host '  - OpenLigaDB (marcadores, licencia ODbL 1.0): https://www.openligadb.de/nutzungsbedingungen'
  Write-Host '  - ESPN (noticias, feeds RSS en inglés):       https://www.espn.com/espn/news/story?page=rssinfo'
  if (Select-String -LiteralPath (Join-Path $backend '.env') -Pattern '^\s*FOOTBALL_DATA_TOKEN\s*=\s*\S' -Quiet) {
    Write-Host '  - football-data.org (LaLiga, Serie A y Ligue 1): sus condiciones ya las aceptaste al registrarte para pedir la clave.'
  }
  Write-Host ''
  if ((Read-Host 'Escribe SI para aceptarlas y continuar') -notmatch '^\s*s[ií]\s*$') { throw 'no se aceptaron las condiciones; no se ha activado nada.' }
  Write-Paso 'Preparando los equipos reales...'
  Push-Location -LiteralPath $backend
  # Con node y no con npm: PowerShell se queda el «--» y el aviso de aceptación no llegaría al script.
  try { node --env-file-if-exists=.env --import tsx scripts/real-data.ts --acepto-terminos; $cargado = ($LASTEXITCODE -eq 0) } finally { Pop-Location }
  if (-not $cargado) { throw 'falló la carga de los datos reales (npm run real).' }
  Set-Content -LiteralPath $marca -Value (Get-Date -Format o) -Encoding Ascii
}

function Start-ViralSports {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'no encuentro npm. Instala Node 22 y vuelve a probar.' }
  if (-not (Test-Path -LiteralPath $emulador)) { throw "no encuentro el emulador en $emulador (revisa ANDROID_HOME)." }
  $env:ANDROID_HOME = $sdk
  $env:ANDROID_SDK_ROOT = $sdk

  # 1. Configuración local (solo la primera vez).
  $archivoEnv = Join-Path $backend '.env'
  if (-not (Test-Path -LiteralPath $archivoEnv)) {
    Copy-Item -LiteralPath (Join-Path $backend '.env.example') -Destination $archivoEnv -ErrorAction Stop
    Write-Bien 'Creado backend\.env a partir de .env.example (valores de ejemplo, sin claves reales).'
  }

  # 2. Datos de ejemplo.
  $procesoBackend = Get-ProcesoEnPuerto
  if ($DatosDeEjemplo -and $DatosReales) { throw 'elige uno: -DatosDeEjemplo o -DatosReales.' }
  if ($DatosReales) {
    if ($procesoBackend) { throw 'el backend está encendido. Apágalo con apagar.cmd antes de usar -DatosReales.' }
    Initialize-DatosReales
  }
  if ($DatosDeEjemplo) {
    if ($procesoBackend) { throw 'el backend está encendido. Apágalo con apagar.cmd antes de usar -DatosDeEjemplo.' }
    if (Test-Path -LiteralPath $datos) {
      Remove-Item -LiteralPath $datos -Recurse -Force -ErrorAction Stop
      Write-Bien 'Borrados los datos locales (backend\.data\dev).'
    }
  }
  if (-not $DatosReales -and -not (Test-Path -LiteralPath $datos)) {
    Write-Paso 'Cargando los datos de ejemplo...'
    Push-Location -LiteralPath $backend
    try { npm run seed --silent; $sembrado = ($LASTEXITCODE -eq 0) } finally { Pop-Location }
    if (-not $sembrado) { throw 'falló la carga de los datos de ejemplo (npm run seed).' }
  }

  # 3. Backend, en su propia ventana minimizada: cerrarla también lo apaga.
  if ($procesoBackend) {
    Write-Bien "El backend ya estaba encendido (proceso $procesoBackend)."
  } else {
    Write-Paso 'Encendiendo el backend (ventana minimizada «ViralSports - backend»)...'
    $orden = "`$Host.UI.RawUI.WindowTitle = 'ViralSports - backend (cerrar esta ventana lo apaga)'; " +
             "Set-Location -LiteralPath '$backend'; npm run dev"
    $codificada = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($orden))
    $ventana = Start-Process -FilePath 'powershell.exe' -WindowStyle Minimized -PassThru `
      -ArgumentList "-NoProfile -ExecutionPolicy Bypass -NoExit -EncodedCommand $codificada"
    Set-Content -LiteralPath $pidFile -Value "$($ventana.Id) $($ventana.StartTime.Ticks)" -Encoding Ascii
  }
  if (-not (Wait-Backend 60)) { throw 'el backend no respondió en 60 s. Mira su ventana («ViralSports - backend»).' }
  Write-Bien "Backend listo en http://localhost:$puerto/v1"

  # 4. Emulador (su consola va oculta; la ventana del teléfono se ve).
  $serie = Get-EmuladorSerie
  $emuladorRecienAbierto = -not $serie
  if ($serie) {
    Write-Bien "El emulador ya estaba abierto ($serie)."
  } else {
    Write-Paso "Abriendo el emulador ($avd)..."
    Start-Process -FilePath $emulador -ArgumentList "-avd $avd" -WindowStyle Hidden | Out-Null
  }
  Write-Paso 'Esperando a que Android termine de arrancar (la primera vez, alrededor de un minuto)...'
  $listo = $false
  for ($i = 0; $i -lt 90; $i++) {
    $serie = Get-EmuladorSerie
    if ($serie -and ((Invoke-Adb -s $serie shell getprop sys.boot_completed) -match '1')) { $listo = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $listo) { throw 'el emulador no terminó de arrancar en 3 minutos.' }
  Write-Bien "Android listo ($serie)."

  # 5. App: tiene que ser app-debug.apk. Solo el build debug permite HTTP sin cifrar hacia 10.0.2.2 (el profile o el
  #    release se quedan «Sin conexión»). Si el APK instalado no es idéntico al compilado
  #    (SHA-256), se reinstala: así también sube solo la última versión que se haya compilado. El tamaño no sirve:
  #    dos compilaciones distintas pueden medir lo mismo, porque el APK va alineado.
  $rutaInstalada = @(@(Invoke-Adb -s $serie shell pm path $paquete) -match '^package:') | Select-Object -First 1
  $huellaInstalada = ''
  if ($rutaInstalada) {
    $salida = "$(Invoke-Adb -s $serie shell sha256sum ($rutaInstalada -replace '^package:', '').Trim())"
    $huellaInstalada = ($salida.Trim() -split '\s+')[0]
  }
  if (Test-Path -LiteralPath $apk) {
    if ($huellaInstalada -ne (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash) {
      Write-Paso 'Instalando en el emulador la app compilada (app-debug.apk)...'
      Invoke-Adb -s $serie install -r $apk | Out-Null
      if ($LASTEXITCODE -ne 0) { throw 'no se pudo instalar la app en el emulador.' }
    }
  } elseif (-not $rutaInstalada) {
    throw ("la app no está instalada y no existe $apk. Compílala con: cd app; " +
           'C:\Users\micha\develop\flutter\bin\flutter build apk --debug --dart-define=API_ORIGIN=http://10.0.2.2:3000')
  } else {
    Write-Aviso "No existe ${apk}: se abre la app que ya estaba instalada."
  }
  # El emulador restaura su instantánea con la app tal como quedó al apagar (mismo proceso, pantalla vieja): si se
  # acaba de abrir, -S cierra ese proceso y la app arranca de cero. Si ya estaba abierto, solo se trae al frente.
  if ($emuladorRecienAbierto) {
    Invoke-Adb -s $serie shell am start -S -n "$paquete/.MainActivity" | Out-Null
  } else {
    Invoke-Adb -s $serie shell am start -n "$paquete/.MainActivity" | Out-Null
  }

  Write-Host ''
  Write-Host 'ViralSports está encendido. Para apagarlo: apagar.cmd' -ForegroundColor Green
}

function Stop-ViralSports {
  $serie = Get-EmuladorSerie
  if ($serie) {
    Write-Paso "Cerrando el emulador ($serie)..."
    Invoke-Adb -s $serie emu kill | Out-Null
    for ($i = 0; $i -lt 30 -and (Get-EmuladorSerie); $i++) { Start-Sleep -Seconds 1 }
    if (Get-EmuladorSerie) { Write-Aviso 'El emulador sigue abierto: ciérralo con la X de su ventana.' }
    else { Write-Bien 'Emulador cerrado.' }
  } else {
    Write-Bien 'El emulador no estaba abierto.'
  }
  Invoke-Adb kill-server | Out-Null

  $propio = Get-BackendPropio
  if ($propio) {
    Write-Paso 'Apagando el backend...'
    & taskkill.exe /PID $propio.Id /T /F | Out-Null
  }
  if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile -Force }
  for ($i = 0; $i -lt 10 -and (Get-ProcesoEnPuerto); $i++) { Start-Sleep -Seconds 1 }
  $resto = Get-ProcesoEnPuerto
  if ($resto) {
    Write-Aviso "Algo sigue usando el puerto $puerto (proceso $resto). Si es un backend abierto a mano, ciérralo con Ctrl+C en su ventana."
  } else {
    Write-Bien 'Backend apagado.'
  }

  Write-Host ''
  Write-Host 'ViralSports está apagado.' -ForegroundColor Green
}

try {
  if ($Accion -eq 'encender') { Start-ViralSports } else { Stop-ViralSports }
} catch {
  Write-Host ''
  Write-Host "No se pudo $Accion`: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
