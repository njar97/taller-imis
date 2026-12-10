# Ayudante de etiquetas (Taller IMIS) · versión 10
# Corre en la computadora que tiene la Brother TD-4210D por USB. La app de
# uniformes le habla SOLO desde esta misma computadora (127.0.0.1):
#   GET  /estado    ->  { estado: lista | desconectada | error | no_instalada, ... }
#   POST /imprimir  ->  manda etiquetas DIRECTO a la Brother (sin cuadro de imprimir)
# Además (v4) toma de la base los pedidos mandados desde el celular
# (cola etiqueta_trabajo) y los imprime, solo si la impresora está lista.
# v5 (3-dic-2026): ya NO consulta la base cada 4 s (eso agotó el disco de
# Supabase y botó la app). Escucha un «timbrazo» por Realtime (canal
# etiquetas-taller, broadcast: no toca la base) que da la app al abrir la
# pantalla de etiquetas, al tocar «Revisar» y al mandar desde el celular.
# Solo entonces reporta su estado y toma la cola (y sigue atento 90 s).
# Respaldo: cada 15 min revisa sola; sin Realtime, cada 2 min.
# v6 (3-dic-2026): también imprime las HOJAS DE CAJA en la Kyocera del taller
# (cola caja_trabajo: PNG carta acostada de 1650 x 1275 a 150 dpi), a tamaño
# real como imprimir_exacto.ps1. No depende de que la Brother esté lista.
# v7 (3-dic-2026): reporta también el estado de la Kyocera, para que la app
# no deje sacar hojas de caja si está apagada.
# v8 (3-dic-2026): menos consultas a la base y estado al instante. Con la
# pantalla de imprimir abierta (timbrazo cada minuto) revisa las impresoras
# AQUÍ cada 3 s y avisa a la app por Realtime (evento «estado», no toca la
# base) en cuanto algo cambia; a la base solo escribe cuando cambia o cada
# 15 min, y la cola la mira una vez por timbrazo. La cola rápida (cada 4 s)
# solo tras «trabajo nuevo» / «hoja de caja» o después de imprimir.
# v9 (4-dic-2026): etiquetas de TALLAS ESPECIALES en el rollo de 102 x 50 mm.
# El papel se elige por el tamaño de la imagen: 382 x 156 -> 51 x 26 mm;
# 788 x 351 -> 102 x 50 mm. Hay que cambiar el rollo a mano antes de mandar.
# v10 (10-dic-2026): la app VE la cola de impresión (lista de trabajos de la
# Brother y de la Kyocera: nombre, estado, páginas) y puede QUITAR un trabajo,
# quitarlos todos o SEGUIR uno detenido. Las órdenes llegan por la tabla
# impresora_orden (también desde el celular); se toman al timbrazo «orden».
#        cuerpo JSON: { "nombre": "texto del trabajo", "png": ["<base64>", ...] }
#        cada imagen tiene que medir 382 x 156 puntos (la etiqueta de 51 x 26 mm)
#        o 788 x 351 (la de 102 x 50 mm); todas las de un envío, del mismo tamaño.
# Solo acepta pedidos de la app (origen permitido) y solo imprime si Windows
# dice que la impresora está lista. Nadie de afuera de esta computadora lo ve.
param(
  [string]$Impresora = 'Brother TD-4210D',
  [int]$Puerto = 17651,
  [string]$Papel = 'RD 51mm x 26mm',
  [string]$PapelGrande = 'RD 102mm x 50mm',   # tallas especiales
  [string]$Kyocera = '',           # nombre de la Kyocera en Windows; vacío = la busca sola
  [string]$KyoceraIp = '192.168.1.13',  # se prueba que conteste (puerto 9100) antes de decir «lista»
  [string]$ArchivoPrueba = '',     # solo para pruebas: imprime a un archivo en vez de a la impresora
  [switch]$SinReporte               # solo para pruebas: no reporta el estado a la app
)
$ErrorActionPreference = 'Stop'
$Version = 10
$OrigenesPermitidos = @('https://uniformes.imeltex.com.sv', 'https://njar97.github.io')
$AnchoPx = 382; $AltoPx = 156; $AnchoGrandePx = 788; $AltoGrandePx = 351; $MaxEtiquetas = 150; $MaxCuerpo = 3MB
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Web.Extensions

# Los trabajos de una impresora, para verlos desde la app (máx. 30).
function Get-ColaDetalle([string]$Nombre) {
  $lista = New-Object System.Collections.ArrayList
  if (-not $Nombre) { return ,$lista.ToArray() }
  foreach ($j in @(Get-PrintJob -PrinterName $Nombre -ErrorAction SilentlyContinue | Sort-Object Id | Select-Object -First 30)) {
    $nom = "$($j.DocumentName)"; if ($nom.Length -gt 80) { $nom = $nom.Substring(0, 80) }
    $env = $null; if ($j.SubmittedTime) { $env = ([datetime]$j.SubmittedTime).ToUniversalTime().ToString('s') + 'Z' }
    [void]$lista.Add(@{ id = [int]$j.Id; nombre = $nom; estado = "$($j.JobStatus)"; paginas = [int]$j.PagesPrinted; total = [int]$j.TotalPages; enviado = $env; usuario = "$($j.UserName)" })
  }
  return ,$lista.ToArray()
}
function Get-EstadoImpresora {
  $p = Get-CimInstance Win32_Printer -Filter ("Name = '{0}'" -f $Impresora.Replace("'", "''")) -ErrorAction SilentlyContinue
  if (-not $p) {
    return @{ version = $Version; imprime = $true; impresora = $Impresora; estado = 'no_instalada'; lista = $false; mensaje = 'No se encontró la impresora en esta computadora' }
  }
  $trabajos = @(Get-PrintJob -PrinterName $Impresora -ErrorAction SilentlyContinue)
  $conError = @($trabajos | Where-Object { "$($_.JobStatus)" -match 'Error|Offline|PaperOut|Blocked|UserIntervention' })
  # DetectedErrorState: 0 desconocido, 1 otro, 2 sin error, 3 poco papel, 4 SIN papel, 5 poco tóner,
  # 6 sin tóner, 7 tapa abierta, 8 atasco, 9 fuera de línea, 10 pide servicio, 11 bandeja llena
  $err = [int]$p.DetectedErrorState
  $estado = 'lista'; $mensaje = 'Impresora lista'
  if ($p.WorkOffline -or $err -eq 9) { $estado = 'desconectada'; $mensaje = 'La impresora está apagada o desconectada' }
  elseif ($err -eq 4) { $estado = 'error'; $mensaje = 'La impresora no tiene etiquetas (se acabó el rollo)' }
  elseif ($err -eq 7) { $estado = 'error'; $mensaje = 'La impresora tiene la tapa abierta' }
  elseif ($err -eq 8) { $estado = 'error'; $mensaje = 'La impresora tiene un atasco' }
  elseif ($conError.Count -gt 0 -or ([int]$p.PrinterState -band 2) -ne 0) { $estado = 'error'; $mensaje = 'La impresora tiene un error: revise el rollo y la cola de impresión' }
  return @{
    version = $Version; imprime = $true; kyocera = (Get-Kyocera)
    impresora = $Impresora; estado = $estado; lista = ($estado -eq 'lista'); mensaje = $mensaje
    trabajos_en_cola = $trabajos.Count; trabajos_con_error = $conError.Count
    trabajos = (Get-ColaDetalle $Impresora)
    detalle = @{ WorkOffline = [bool]$p.WorkOffline; PrinterState = [int]$p.PrinterState; PrinterStatus = [int]$p.PrinterStatus; DetectedErrorState = $err; ExtendedPrinterStatus = [int]$p.ExtendedPrinterStatus }
    cuando = (Get-Date).ToString('s')
  }
}

# Manda las imágenes a la Brother: una etiqueta por página, a todo el área
# imprimible del papel de 51 x 26 mm (igual que imprimir_etiquetas.ps1).
function Send-Etiquetas([string[]]$Png, [string]$Nombre) {
  $imagenes = New-Object System.Collections.Generic.List[System.Drawing.Image]
  try {
    foreach ($b64 in $Png) {
      $ms = New-Object IO.MemoryStream(, [Convert]::FromBase64String($b64))
      $img = [System.Drawing.Image]::FromStream($ms)
      $imagenes.Add($img)
      $esChica = ($img.Width -eq $AnchoPx -and $img.Height -eq $AltoPx)
      $esGrande = ($img.Width -eq $AnchoGrandePx -and $img.Height -eq $AltoGrandePx)
      if (-not $esChica -and -not $esGrande) { throw "Una imagen no mide ${AnchoPx} x ${AltoPx} ni ${AnchoGrandePx} x ${AltoGrandePx}, no es una etiqueta" }
      if ($img.Width -ne $imagenes[0].Width) { throw 'Las etiquetas de un envío tienen que ser todas del mismo tamaño' }
    }
    $papelUsar = if ($imagenes[0].Width -eq $AnchoGrandePx) { $PapelGrande } else { $Papel }
    $doc = New-Object System.Drawing.Printing.PrintDocument
    $doc.PrinterSettings.PrinterName = $Impresora
    if (-not $doc.PrinterSettings.IsValid) { throw "No se encontró la impresora $Impresora" }
    $tam = $doc.PrinterSettings.PaperSizes | Where-Object { $_.PaperName -eq $papelUsar } | Select-Object -First 1
    if (-not $tam) { throw "La impresora no tiene el papel «$papelUsar»" }
    $doc.DefaultPageSettings.PaperSize = $tam
    $doc.DefaultPageSettings.Landscape = $false
    $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    $doc.OriginAtMargins = $false
    $doc.DocumentName = $Nombre
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    if ($ArchivoPrueba) { $doc.PrinterSettings.PrintToFile = $true; $doc.PrinterSettings.PrintFileName = $ArchivoPrueba }
    $script:pagina = 0
    $script:lote = $imagenes
    $doc.add_PrintPage({
      param($s, $e)
      $a = $e.PageSettings.PrintableArea          # centésimas de pulgada
      $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
      $e.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
      $e.Graphics.DrawImage($script:lote[$script:pagina], 0, 0, $a.Width, $a.Height)
      $script:pagina++
      $e.HasMorePages = ($script:pagina -lt $script:lote.Count)
    })
    $doc.Print()
    $doc.Dispose()
    return $imagenes.Count
  } finally { foreach ($i in $imagenes) { $i.Dispose() } }
}

function Send-Respuesta($stream, [int]$codigo, [string]$cuerpo, [string]$origen) {
  $razon = @{ 200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 403 = 'Forbidden'; 404 = 'Not Found'; 409 = 'Conflict'; 413 = 'Payload Too Large'; 500 = 'Internal Server Error' }[$codigo]
  $bytes = [Text.Encoding]::UTF8.GetBytes($cuerpo)
  $cab = "HTTP/1.1 $codigo $razon`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n"
  if ($origen -and ($OrigenesPermitidos -contains $origen)) {
    $cab += "Access-Control-Allow-Origin: $origen`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST, OPTIONS`r`nAccess-Control-Allow-Headers: Content-Type`r`nAccess-Control-Allow-Private-Network: true`r`nAccess-Control-Max-Age: 600`r`n"
  }
  $cabBytes = [Text.Encoding]::ASCII.GetBytes($cab + "`r`n")
  $stream.Write($cabBytes, 0, $cabBytes.Length)
  if ($bytes.Length) { $stream.Write($bytes, 0, $bytes.Length) }
  $stream.Flush()
}
function ConvertTo-Texto($obj) { return ($obj | ConvertTo-Json -Depth 4 -Compress) }

# Lee el pedido completo: cabeceras hasta la línea en blanco y luego el cuerpo.
function Read-Pedido($stream) {
  $buf = New-Object byte[] 65536
  $datos = New-Object IO.MemoryStream
  $finCab = -1
  while ($finCab -lt 0) {
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { throw 'pedido cortado' }
    $datos.Write($buf, 0, $n)
    if ($datos.Length -gt 32768 -and $finCab -lt 0) {
      $txt = [Text.Encoding]::ASCII.GetString($datos.GetBuffer(), 0, [Math]::Min($datos.Length, 32768))
      if ($txt.IndexOf("`r`n`r`n") -lt 0) { throw 'cabeceras demasiado largas' }
    }
    $txt = [Text.Encoding]::ASCII.GetString($datos.GetBuffer(), 0, [int]$datos.Length)
    $finCab = $txt.IndexOf("`r`n`r`n")
  }
  $lineas = $txt.Substring(0, $finCab) -split "`r`n"
  $cab = @{}
  foreach ($l in $lineas[1..($lineas.Count - 1)]) { if ($l -match '^([^:]+):\s*(.*)$') { $cab[$Matches[1].Trim().ToLower()] = $Matches[2].Trim() } }
  $largo = 0; if ($cab['content-length']) { $largo = [int]$cab['content-length'] }
  if ($largo -gt $MaxCuerpo) { return @{ primera = $lineas[0]; cab = $cab; grande = $true; cuerpo = '' } }
  $inicio = $finCab + 4
  while (($datos.Length - $inicio) -lt $largo) {
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { throw 'cuerpo cortado' }
    $datos.Write($buf, 0, $n)
  }
  $cuerpo = ''
  if ($largo -gt 0) { $cuerpo = [Text.Encoding]::UTF8.GetString($datos.GetBuffer(), $inicio, $largo) }
  return @{ primera = $lineas[0]; cab = $cab; grande = $false; cuerpo = $cuerpo }
}

$escucha = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Puerto)
try { $escucha.Start() } catch { Write-Output "El puerto $Puerto ya está en uso: el ayudante ya está corriendo."; exit 0 }
Write-Output "Ayudante de etiquetas v$Version escuchando en http://127.0.0.1:$Puerto (impresora: $Impresora)"
$cache = $null; $cacheHora = [datetime]::MinValue

# Reporte a la app (para ver el estado desde el celular): solo si existe el
# archivo ayudante_token.txt junto a este script. Manda el estado al recibir
# un timbrazo, cuando cambia mientras está despierto y cada 15 min de respaldo.
$SupaUrl = 'https://kszdievqesveluzcnzsh.supabase.co/rest/v1/rpc/etiqueta_impresora_reportar'
$SupaKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzemRpZXZxZXN2ZWx1emNuenNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ4MTgwMTgsImV4cCI6MjA5MDM5NDAxOH0.r28goEyUxZeKK9j0efu1BXC8ssU9lYxRK7dp3BGix1M'   # llave PÚBLICA de la app (la misma que trae la página)
$tokenArchivo = Join-Path $PSScriptRoot 'ayudante_token.txt'
$token = ''; if (Test-Path $tokenArchivo) { $token = (Get-Content $tokenArchivo -Raw).Trim() }
$repHora = [datetime]::MinValue; $repRevisado = [datetime]::MinValue; $repUltimo = ''
$RespaldoSeg = 900          # sin timbrazos: reporta y revisa la cola cada 15 min
$DespiertoSeg = 90          # tras mandar algo a imprimir: cola cada 4 s durante 90 s
$despiertoHasta = [datetime]::MinValue
$AtentoSeg = 90             # pantalla de imprimir abierta: impresoras cada 3 s (aquí) durante 90 s
$atentoHasta = [datetime]::MinValue
$forzarReporte = $true      # mandar el estado por Realtime aunque no haya cambiado
$repBase = ''; $repBaseHora = [datetime]::MinValue
function Test-Despierto { return (Get-Date) -lt $script:despiertoHasta }
function Test-Atento { return (Test-Despierto) -or ((Get-Date) -lt $script:atentoHasta) }
function Send-Reporte {
  if (-not $token -or $SinReporte) { return }
  $atento = Test-Atento
  if (-not $script:forzarReporte -and -not $atento -and ((Get-Date) - $script:repBaseHora).TotalSeconds -lt $RespaldoSeg) { return }
  if (((Get-Date) - $script:repRevisado).TotalSeconds -lt 3) { return }
  $script:repRevisado = Get-Date
  try {
    $e = Get-EstadoImpresora
    $k = Get-Kyocera
    $kEstado = if ($k.lista) { 'lista' } elseif (-not $k.nombre) { 'no_instalada' } else { 'desconectada' }
    $cb = [object[]]$e.trabajos
    $ck = [object[]](Get-ColaDetalle $k.nombre)
    $firmaCola = (@($cb + $ck) | ForEach-Object { "$($_.id):$($_.estado):$($_.paginas)" }) -join ','
    $firma = "$($e.estado)|$($e.trabajos_en_cola)|$kEstado|$($k.mensaje)|$firmaCola"
    # 1) A la app, al instante y sin tocar la base (solo si alguien la está mirando).
    if (($atento -or $script:forzarReporte) -and ($script:forzarReporte -or $firma -ne $script:repUltimo) -and (Test-Aviso)) {
      $est = @{ version = $Version; equipo = $env:COMPUTERNAME
        brother = @{ estado = $e.estado; mensaje = $e.mensaje; cola = [int]$e.trabajos_en_cola; trabajos = $cb }
        kyocera = @{ estado = $kEstado; mensaje = $k.mensaje; cola = $ck.Count; trabajos = $ck } }
      $script:wsRef++
      $sobre = @{ topic = $AvisoCanal; event = 'broadcast'; ref = "$($script:wsRef)"; payload = @{ type = 'broadcast'; event = 'estado'; payload = $est } }
      Send-Ws ($sobre | ConvertTo-Json -Compress -Depth 6)
    }
    $script:repUltimo = $firma; $script:forzarReporte = $false
    # 2) A la base: solo si cambió o cada 15 min (respaldo para quien no escucha Realtime).
    if ($firma -eq $script:repBase -and ((Get-Date) - $script:repBaseHora).TotalSeconds -lt $RespaldoSeg) { return }
    $cuerpo = @{ p_token = $token; p_estado = $e.estado; p_mensaje = $e.mensaje; p_cola = [int]$e.trabajos_en_cola; p_equipo = $env:COMPUTERNAME; p_version = $Version; p_kyocera = $kEstado; p_kyocera_mensaje = $k.mensaje; p_cola_brother = $cb; p_cola_kyocera = $ck } | ConvertTo-Json -Compress -Depth 5
    Invoke-RestMethod -Uri $SupaUrl -Method Post -TimeoutSec 6 -ContentType 'application/json; charset=utf-8' `
      -Headers @{ apikey = $SupaKey; Authorization = "Bearer $SupaKey" } -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) | Out-Null
    $script:repBase = $firma; $script:repBaseHora = Get-Date
  } catch { $script:repBaseHora = (Get-Date).AddSeconds(30 - $RespaldoSeg) }   # falló (sin internet): reintenta en 30 s
}

# Cola del celular: despierto, cada 4 s; dormido, cada 15 min (2 min sin
# Realtime). Si la impresora está lista toma un envío, lo imprime y avisa
# cómo le fue (si falla, la base corrige sola la cuenta).
# ── Kyocera (hojas de caja) ──
function Get-Kyocera {
  $todas = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue)
  $p = $null
  if ($Kyocera) { $p = $todas | Where-Object { $_.Name -eq $Kyocera } | Select-Object -First 1 }
  else { $p = $todas | Where-Object { $_.Name -match 'Kyocera|M2540' -or $_.DriverName -match 'Kyocera' } | Select-Object -First 1 }
  if (-not $p) { return @{ nombre = ''; lista = $false; mensaje = 'La Kyocera no está instalada en esta computadora' } }
  $err = [int]$p.DetectedErrorState
  if ($p.WorkOffline -or $err -eq 9) { return @{ nombre = $p.Name; lista = $false; mensaje = 'La Kyocera está apagada o no se alcanza por la red' } }
  if ($err -eq 4) { return @{ nombre = $p.Name; lista = $false; mensaje = 'La Kyocera no tiene papel' } }
  if ($err -eq 8) { return @{ nombre = $p.Name; lista = $false; mensaje = 'La Kyocera tiene un atasco' } }
  if ($err -eq 7) { return @{ nombre = $p.Name; lista = $false; mensaje = 'La Kyocera tiene una tapa abierta' } }
  # Windows a veces la da por «lista» estando apagada: se prueba que conteste en la red.
  if ($KyoceraIp) {
    $tcp = New-Object Net.Sockets.TcpClient
    try { $contesta = $tcp.ConnectAsync($KyoceraIp, 9100).Wait(1500) -and $tcp.Connected } catch { $contesta = $false } finally { $tcp.Close() }
    if (-not $contesta) { return @{ nombre = $p.Name; lista = $false; mensaje = 'La Kyocera está apagada o no se alcanza por la red' } }
  }
  return @{ nombre = $p.Name; lista = $true; mensaje = 'Kyocera lista' }
}
# Una hoja carta ACOSTADA a tamaño real (279.4 x 215.9 mm), sin «ajustar a la página».
function Send-HojaKyocera([string]$B64, [string]$Nombre, [string]$ImpKyo) {
  $ms = New-Object IO.MemoryStream(, [Convert]::FromBase64String($B64))
  $img = [System.Drawing.Image]::FromStream($ms)
  try {
    if ($img.Width -ne 1650 -or $img.Height -ne 1275) { throw 'La imagen no es una hoja de caja (1650 x 1275)' }
    $doc = New-Object System.Drawing.Printing.PrintDocument
    $doc.PrinterSettings.PrinterName = $ImpKyo
    if (-not $doc.PrinterSettings.IsValid) { throw "No se encontró la impresora $ImpKyo" }
    foreach ($ps in $doc.PrinterSettings.PaperSizes) { if ($ps.Kind -eq [System.Drawing.Printing.PaperKind]::Letter) { $doc.DefaultPageSettings.PaperSize = $ps } }
    $doc.PrinterSettings.Duplex = [System.Drawing.Printing.Duplex]::Simplex
    $doc.DefaultPageSettings.Landscape = $true
    $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
    $doc.OriginAtMargins = $false
    $doc.DocumentName = $Nombre
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    if ($ArchivoPrueba) { $doc.PrinterSettings.PrintToFile = $true; $doc.PrinterSettings.PrintFileName = ($ArchivoPrueba + '.kyocera') }
    $script:hojaKyo = $img
    $doc.add_PrintPage({
      param($s, $e)
      $g = $e.Graphics; $g.PageUnit = [System.Drawing.GraphicsUnit]::Millimeter
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $hx = $e.PageSettings.HardMarginX * 0.254; $hy = $e.PageSettings.HardMarginY * 0.254
      $g.DrawImage($script:hojaKyo, (New-Object System.Drawing.RectangleF((-$hx), (-$hy), 279.4, 215.9)))
      $e.HasMorePages = $false
    })
    $doc.Print()
    $doc.Dispose()
  } finally { $img.Dispose(); $ms.Dispose() }
}

$SupaRpc = 'https://kszdievqesveluzcnzsh.supabase.co/rest/v1/rpc/'
$colaRevisado = [datetime]::MinValue
function Invoke-Rpc([string]$Funcion, $Cuerpo) {
  $json = $Cuerpo | ConvertTo-Json -Compress
  return Invoke-RestMethod -Uri ($SupaRpc + $Funcion) -Method Post -TimeoutSec 15 -ContentType 'application/json; charset=utf-8' `
    -Headers @{ apikey = $SupaKey; Authorization = "Bearer $SupaKey" } -Body ([Text.Encoding]::UTF8.GetBytes($json))
}
function Receive-Cola {
  if (-not $token) { return }
  $cada = if (Test-Despierto) { 4 } elseif (Test-Aviso) { $RespaldoSeg } else { 120 }
  if (((Get-Date) - $script:colaRevisado).TotalSeconds -lt $cada) { return }
  $script:colaRevisado = Get-Date
  Receive-Ordenes
  Receive-ColaCajas
  try {
    $e = Get-EstadoImpresora
    if (-not $ArchivoPrueba -and -not $e.lista) { return }
    $t = Invoke-Rpc 'etiqueta_trabajo_tomar' @{ p_token = $token }
    if (-not $t -or -not $t.id) { return }
  } catch { return }   # sin internet: se intenta en la próxima vuelta
  $ok = $true; $msg = $null
  try { $n = Send-Etiquetas ([string[]]@($t.png)) ("$($t.nombre)"); $msg = "Impresas $n" }
  catch { $ok = $false; $msg = $_.Exception.Message }
  for ($i = 0; $i -lt 3; $i++) {
    try { Invoke-Rpc 'etiqueta_trabajo_terminar' @{ p_token = $token; p_id = "$($t.id)"; p_ok = $ok; p_mensaje = $msg } | Out-Null; break }
    catch { Start-Sleep -Seconds 2 }
  }
  $script:cacheHora = [datetime]::MinValue; $script:repUltimo = ''
  # Imprimió algo: seguir atento por si hay más envíos en la cola.
  $script:despiertoHasta = (Get-Date).AddSeconds($DespiertoSeg); $script:colaRevisado = [datetime]::MinValue
}

# Órdenes de la app sobre la cola de Windows: quitar un trabajo, quitarlos
# todos o seguir (reanudar) uno detenido. Antes de quitar uno se confirma que
# el número todavía es el MISMO trabajo (mismo nombre): si no, no se toca.
function Receive-Ordenes {
  try { $ords = @(Invoke-Rpc 'impresora_orden_tomar' @{ p_token = $token }) } catch { return }
  foreach ($o in $ords) {
    if (-not $o -or -not $o.id) { continue }
    $ok = $true; $msg = ''
    try {
      $imp = if ($o.impresora -eq 'kyocera') { (Get-Kyocera).nombre } else { $Impresora }
      if (-not $imp) { throw 'Esa impresora no está instalada en esta computadora' }
      if ($o.accion -eq 'quitar_todos') {
        $js = @(Get-PrintJob -PrinterName $imp -ErrorAction SilentlyContinue)
        foreach ($j in $js) { Remove-PrintJob -PrinterName $imp -ID $j.Id -ErrorAction Stop }
        $msg = "Quitados $($js.Count) trabajos"
      } else {
        $j = Get-PrintJob -PrinterName $imp -ID ([int]$o.trabajo_id) -ErrorAction SilentlyContinue
        if (-not $j) { throw 'Ese trabajo ya no está en la cola' }
        if ($o.trabajo_nombre -and "$($j.DocumentName)" -notlike "$($o.trabajo_nombre)*") { throw 'La cola cambió: ese número ya es otro trabajo. No se tocó nada.' }
        if ($o.accion -eq 'quitar') { Remove-PrintJob -PrinterName $imp -ID $j.Id -ErrorAction Stop; $msg = 'Quitado' }
        else {
          if ("$($j.JobStatus)" -match 'Paused') { Resume-PrintJob -PrinterName $imp -ID $j.Id -ErrorAction Stop }
          else { Restart-PrintJob -PrinterName $imp -ID $j.Id -ErrorAction Stop }
          $msg = 'Sigue imprimiendo'
        }
      }
    } catch { $ok = $false; $msg = $_.Exception.Message }
    for ($i = 0; $i -lt 3; $i++) {
      try { Invoke-Rpc 'impresora_orden_terminar' @{ p_token = $token; p_id = "$($o.id)"; p_ok = $ok; p_mensaje = $msg } | Out-Null; break }
      catch { Start-Sleep -Seconds 2 }
    }
    $script:forzarReporte = $true; $script:repUltimo = ''; $script:repRevisado = [datetime]::MinValue; $script:cacheHora = [datetime]::MinValue
    $script:atentoHasta = (Get-Date).AddSeconds($AtentoSeg)
  }
}

# Hojas de caja: de a una, mientras haya y la Kyocera esté lista.
function Receive-ColaCajas {
  for ($vuelta = 0; $vuelta -lt 20; $vuelta++) {
    try {
      $k = Get-Kyocera
      if (-not $ArchivoPrueba -and -not $k.lista) { return }
      $t = Invoke-Rpc 'caja_trabajo_tomar' @{ p_token = $token }
      if (-not $t -or -not $t.id) { return }
    } catch { return }
    $ok = $true; $msg = 'Impresa en ' + $k.nombre
    try { Send-HojaKyocera "$($t.png)" "$($t.nombre)" $k.nombre }
    catch { $ok = $false; $msg = $_.Exception.Message }
    for ($i = 0; $i -lt 3; $i++) {
      try { Invoke-Rpc 'caja_trabajo_terminar' @{ p_token = $token; p_id = "$($t.id)"; p_ok = $ok; p_mensaje = $msg } | Out-Null; break }
      catch { Start-Sleep -Seconds 2 }
    }
    $script:despiertoHasta = (Get-Date).AddSeconds($DespiertoSeg)
  }
}

# ── Timbrazo por Realtime (websocket de Supabase, canal público de broadcast) ──
$AvisoUri = "wss://kszdievqesveluzcnzsh.supabase.co/realtime/v1/websocket?apikey=$SupaKey&vsn=1.0.0"
$AvisoCanal = 'realtime:etiquetas-taller'
$ws = $null; $wsRecibe = $null; $wsBuf = New-Object byte[] 16384; $wsTexto = ''
$wsLatido = [datetime]::MinValue; $wsIntento = [datetime]::MinValue; $wsRef = 1
function Test-Aviso { return ($script:ws -and $script:ws.State -eq [System.Net.WebSockets.WebSocketState]::Open) }
function Send-Ws([string]$Texto) {
  $b = [Text.Encoding]::UTF8.GetBytes($Texto)
  $null = $script:ws.SendAsync([ArraySegment[byte]]::new($b), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait(10000)
}
function Connect-Aviso {
  if (-not $token -or (Test-Aviso)) { return }
  if (((Get-Date) - $script:wsIntento).TotalSeconds -lt 30) { return }   # reintento cada 30 s
  $script:wsIntento = Get-Date
  try {
    if ($script:ws) { $script:ws.Dispose() }
    $script:ws = New-Object System.Net.WebSockets.ClientWebSocket
    if (-not $script:ws.ConnectAsync([Uri]$AvisoUri, [Threading.CancellationToken]::None).Wait(15000)) { throw 'no conectó' }
    Send-Ws ('{"topic":"' + $AvisoCanal + '","event":"phx_join","payload":{"config":{"broadcast":{"self":false,"ack":false},"presence":{"key":""},"private":false}},"ref":"1","join_ref":"1"}')
    $script:wsRecibe = $null; $script:wsTexto = ''; $script:wsLatido = Get-Date
    # Recién conectado (o reconectado): pudo perderse un timbrazo.
    $script:atentoHasta = (Get-Date).AddSeconds(10); $script:forzarReporte = $true; $script:colaRevisado = [datetime]::MinValue
  } catch { if ($script:ws) { $script:ws.Dispose() }; $script:ws = $null }
}
function Receive-Aviso {
  if (-not (Test-Aviso)) { Connect-Aviso; return }
  try {
    if (((Get-Date) - $script:wsLatido).TotalSeconds -ge 25) {
      $script:wsRef++; Send-Ws ('{"topic":"phoenix","event":"heartbeat","payload":{},"ref":"' + $script:wsRef + '"}'); $script:wsLatido = Get-Date
    }
    for ($i = 0; $i -lt 20; $i++) {
      if (-not $script:wsRecibe) { $script:wsRecibe = $script:ws.ReceiveAsync([ArraySegment[byte]]::new($script:wsBuf), [Threading.CancellationToken]::None) }
      if (-not $script:wsRecibe.IsCompleted) { return }
      $r = $script:wsRecibe.Result; $script:wsRecibe = $null
      if ($r.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { throw 'cerrado' }
      $script:wsTexto += [Text.Encoding]::UTF8.GetString($script:wsBuf, 0, $r.Count)
      if (-not $r.EndOfMessage) { continue }
      $msg = $script:wsTexto; $script:wsTexto = ''
      if ($msg -match '"event"\s*:\s*"broadcast"' -and $msg -match '"event"\s*:\s*"revisar"') {
        # Alguien mira la pantalla de imprimir: estado al instante + una mirada a la cola.
        $script:atentoHasta = (Get-Date).AddSeconds($AtentoSeg)
        $script:forzarReporte = $true; $script:repRevisado = [datetime]::MinValue; $script:colaRevisado = [datetime]::MinValue
        # Mandaron algo a imprimir: cola rápida (cada 4 s).
        if ($msg -match '"motivo"\s*:\s*"(trabajo nuevo|hoja de caja|orden)"') { $script:despiertoHasta = (Get-Date).AddSeconds($DespiertoSeg) }
      }
    }
  } catch { if ($script:ws) { $script:ws.Dispose() }; $script:ws = $null; $script:wsRecibe = $null }
}

while ($true) {
  if (-not $escucha.Pending()) { Receive-Aviso; Send-Reporte; Receive-Cola; Start-Sleep -Milliseconds 150; continue }
  $cliente = $escucha.AcceptTcpClient()
  try {
    $cliente.ReceiveTimeout = 5000; $cliente.SendTimeout = 5000
    $stream = $cliente.GetStream()
    $ped = Read-Pedido $stream
    $origen = "$($ped.cab['origin'])"
    if ($ped.primera -match '^OPTIONS ') { Send-Respuesta $stream 204 '' $origen }
    elseif ($ped.primera -match '^GET /estado') {
      if (((Get-Date) - $cacheHora).TotalSeconds -gt 2) {
        try { $cache = Get-EstadoImpresora } catch { $cache = @{ version = $Version; impresora = $Impresora; estado = 'error'; lista = $false; mensaje = "No se pudo leer el estado: $($_.Exception.Message)" } }
        $cacheHora = Get-Date
      }
      Send-Respuesta $stream 200 (ConvertTo-Texto $cache) $origen
    }
    elseif ($ped.primera -match '^POST /imprimir') {
      if (-not ($OrigenesPermitidos -contains $origen)) { Send-Respuesta $stream 403 '{"ok":false,"mensaje":"Solo la app de uniformes puede mandar a imprimir"}' $origen }
      elseif ($ped.grande) { Send-Respuesta $stream 413 '{"ok":false,"mensaje":"Son demasiadas etiquetas de una vez"}' $origen }
      else {
        try {
          $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
          $ser.MaxJsonLength = [int]$MaxCuerpo * 2
          $j = $ser.DeserializeObject($ped.cuerpo)
          $png = @($j['png'])
          if ($png.Count -lt 1 -or $png.Count -gt $MaxEtiquetas) { throw "Tienen que ser de 1 a $MaxEtiquetas etiquetas por envío" }
          $nombre = "$($j['nombre'])"; if (-not $nombre) { $nombre = 'Etiquetas de bolsa' }
          if ($nombre.Length -gt 80) { $nombre = $nombre.Substring(0, 80) }
          $est = Get-EstadoImpresora; $cacheHora = [datetime]::MinValue
          if (-not $ArchivoPrueba -and -not $est.lista) { Send-Respuesta $stream 409 (ConvertTo-Texto @{ ok = $false; estado = $est.estado; mensaje = $est.mensaje }) $origen }
          else {
            $n = Send-Etiquetas ([string[]]$png) $nombre
            Send-Respuesta $stream 200 (ConvertTo-Texto @{ ok = $true; enviadas = $n }) $origen
          }
        } catch { Send-Respuesta $stream 500 (ConvertTo-Texto @{ ok = $false; mensaje = "No se pudo imprimir: $($_.Exception.Message)" }) $origen }
      }
    }
    else { Send-Respuesta $stream 404 '{"error":"no existe"}' $origen }
  } catch { } finally { $cliente.Close() }
}
