# Updates the SOCIETY app (the Apps Script project kept with the Society's
# accounts@ Google account) with the merged code in SOCIETY-LIVE.
# Run in PowerShell with one line:
#   cd $HOME; irm https://raw.githubusercontent.com/namadevbadiger-221126/epf-society/main/update-society-app.ps1 | iex
#
# What it does, in order:
#   1. finds the Society app's project link (.clasp.json)
#   2. saves a BACKUP of the Society app's present code (clasp pull) in a dated folder
#   3. downloads SOCIETY-LIVE from GitHub and sends it to the Society app (clasp push)
#   4. makes a separate TEST deployment and prints its link.
# The deployment members use now is NOT changed. After testing, make it live by
# hand: Apps Script editor > Deploy > Manage deployments > pencil on the live
# deployment > Version: New version > Deploy.
# The project link stays in your home folder and never goes to GitHub.

$ErrorActionPreference = 'Stop'
$linkFile = Join-Path $HOME 'society.clasp.json'
$folder = Join-Path $HOME 'epf-society-main'
$app = Join-Path $folder 'SOCIETY-LIVE'

Write-Host ''
Write-Host 'Step 1 of 4: finding the Society app project link' -ForegroundColor Cyan
if (-not (Test-Path $linkFile)) {
  $found = Join-Path $HOME 'society-app-download\.clasp.json'
  if (Test-Path $found) {
    Copy-Item -Force $found $linkFile
  } else {
    $id = Read-Host 'Paste the Society app Script ID (Apps Script editor > Project Settings > IDs > Script ID)'
    $id = $id.Trim()
    if ($id -notmatch '^[A-Za-z0-9_-]{20,}$') { throw 'That does not look like a Script ID. Nothing was changed.' }
    ('{"scriptId":"' + $id + '","rootDir":"."}') | Set-Content -Encoding ascii $linkFile
  }
}
$scriptId = (Get-Content $linkFile -Raw | ConvertFrom-Json).scriptId
Write-Host ('  Society app project: ' + $scriptId)

Write-Host 'Step 2 of 4: saving a backup of the Society app code as it is now' -ForegroundColor Cyan
$backup = Join-Path $HOME ('society-app-backup-' + (Get-Date -Format 'yyyyMMdd-HHmm'))
New-Item -ItemType Directory -Force $backup | Out-Null
('{"scriptId":"' + $scriptId + '","rootDir":"."}') | Set-Content -Encoding ascii (Join-Path $backup '.clasp.json')
Set-Location $backup
clasp pull
if ($LASTEXITCODE -ne 0) { Set-Location $HOME; throw 'The backup could not be made, so nothing was sent. Copy the messages above and paste them to Claude.' }
$count = (Get-ChildItem $backup -File | Where-Object { $_.Name -ne '.clasp.json' }).Count
if ($count -lt 5) { Set-Location $HOME; throw 'The backup looks empty, so nothing was sent. Paste these messages to Claude.' }
Write-Host ('  Backup saved: ' + $backup + ' (' + $count + ' files)')

Write-Host 'Step 3 of 4: downloading the merged code and sending it to the Society app' -ForegroundColor Cyan
Set-Location $HOME
$zip = Join-Path $HOME 'epf.zip'
Invoke-WebRequest 'https://github.com/namadevbadiger-221126/epf-society/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
Expand-Archive $zip -DestinationPath $HOME -Force
Remove-Item -Force $zip
Copy-Item -Force $linkFile (Join-Path $app '.clasp.json')
# Apps Script refuses a project of about 10 MB, so the code is packed (comments and
# spaces out, nothing else) and its size checked before sending. If packing does not
# work here, nothing is changed by it and the full code is sent as before.
$packed = $false
try { node (Join-Path $folder 'tools\pack-app.js') $app; $packed = ($LASTEXITCODE -eq 0) } catch { Write-Host ('  ' + $_) }
if (-not $packed) { Write-Host '  The code could not be packed, so the full code is used. Please tell Claude.' -ForegroundColor Yellow }
$sizeMB = [math]::Round(((Get-ChildItem $app -File | Where-Object { '.js', '.html', '.json' -contains $_.Extension -and $_.Name -ne '.clasp.json' } | Measure-Object Length -Sum).Sum / 1MB), 2)
Write-Host ('  Size of the code: ' + $sizeMB + ' MB (Apps Script takes about 10 MB).')
if ($sizeMB -gt 9.95) { Set-Location $HOME; throw 'The code is too large for Apps Script, so nothing was sent and the app is unchanged. Paste this message to Claude.' }
if ($packed -and $sizeMB -gt 8) { Write-Host '  It is getting large. Please tell Claude to make room.' -ForegroundColor Yellow }
Set-Location $app
clasp push --force
if ($LASTEXITCODE -ne 0) { Set-Location $HOME; throw ('clasp push failed. The backup is in ' + $backup + '. Copy the messages above and paste them to Claude.') }
Write-Host '  Code is in the Society app.'

Write-Host 'Step 4 of 4: making a separate TEST link (members are not affected)' -ForegroundColor Cyan
$out = ''
try { $out = clasp create-deployment --description ('TEST merged portal ' + (Get-Date -Format 'dd-MM-yyyy HH:mm')) 2>&1 | Out-String } catch { $out = $_.ToString() }
if ($out -match 'same domain') {
  Set-Location $HOME
  Write-Host ''
  Write-Host 'The code is in the Society app. Only accounts of the Society domain may make a link,' -ForegroundColor Green
  Write-Host 'so make the TEST link signed in as accounts@ (members are not affected):'
  Write-Host '  Apps Script editor > Deploy > New deployment > gear > Web app'
  Write-Host '  Execute as: Me (accounts@...)  Who has access: Anyone  > Deploy > copy the Web app URL'
  Write-Host '  (If a TEST deployment already exists: Manage deployments > pencil on TEST > New version > Deploy.)'
  Write-Host ('To go back: the old code is in ' + $backup + ' (cd there, then clasp push --force).')
  return
}
Write-Host $out
$m = [regex]::Match($out, 'AKfyc[A-Za-z0-9_-]+')
Set-Location $HOME
Write-Host ''
if ($m.Success) {
  Write-Host 'TEST link (open it, sign in, try the screens):' -ForegroundColor Green
  Write-Host ('  https://script.google.com/macros/s/' + $m.Value + '/exec')
} else {
  Write-Host 'Open the Apps Script editor > Deploy > Manage deployments to find the TEST deployment link.' -ForegroundColor Yellow
}
Write-Host ''
Write-Host 'Members still use the old version until you make it live:' -ForegroundColor Green
Write-Host '  Apps Script editor > Deploy > Manage deployments > pencil on the LIVE deployment'
Write-Host '  > Version: New version > Deploy'
Write-Host ('To go back: the old code is in ' + $backup + ' (cd there, then clasp push --force).')
