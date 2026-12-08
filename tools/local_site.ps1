# Локальная копия сайта на этом компьютере (без лимитов Cloudflare).
#   powershell -ExecutionPolicy Bypass -File tools\local_site.ps1          - обновить из main и запустить
#   powershell -ExecutionPolicy Bypass -File tools\local_site.ps1 -NoUpdate - запустить без обновления
# Сайт берётся из закоммиченного main (не из рабочей папки), данные (комнаты, профили, статистика) лежат отдельно и переживают обновления.
param([switch]$NoUpdate, [int]$Port = 8800)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$root = Join-Path $env:USERPROFILE 'GingerLocal'
$site = Join-Path $root 'site'
$data = Join-Path $root 'data'
New-Item -ItemType Directory -Force $site, $data | Out-Null

if (-not $NoUpdate) {
  Write-Host 'Обновляю сайт из main...'
  Get-ChildItem $site -Force | Where-Object { $_.Name -ne 'node_modules' } | Remove-Item -Recurse -Force
  $tar = Join-Path $root 'main.tar'
  git -C $repo archive -o $tar main
  tar -xf $tar -C $site
  Remove-Item $tar
}
if (-not (Test-Path (Join-Path $site 'node_modules\wrangler'))) {
  Write-Host 'Ставлю зависимости (один раз)...'
  Push-Location $site; npm install --no-audit --no-fund; Pop-Location
}

$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -ExpandProperty IPAddress
Write-Host ''
Write-Host "На этом компьютере: http://localhost:$Port"
foreach ($ip in $ips) { Write-Host "Для телефонов в той же Wi-Fi сети: http://${ip}:$Port" }
Write-Host 'Остановить: Ctrl+C'
Write-Host ''
Push-Location $site
try { npx wrangler dev --ip 0.0.0.0 --port $Port --persist-to $data --local } finally { Pop-Location }
