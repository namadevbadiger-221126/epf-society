# Updates the Apps Script portal with the latest code from GitHub.
# Run in PowerShell with one line:
#   irm https://raw.githubusercontent.com/namadevbadiger-221126/epf-society/main/update-portal.ps1 | iex
# It downloads the latest code, links it to the Apps Script project and runs clasp push.
# The project link (.clasp.json) is kept in your home folder and never goes to GitHub.

$ErrorActionPreference = 'Stop'
$linkFile = Join-Path $HOME 'epf.clasp.json'
$deployFile = Join-Path $HOME 'epf.deployment.txt'
$folder = Join-Path $HOME 'epf-society-main'
$app = Join-Path $folder 'SOCIETY-APP'

Write-Host ''
Write-Host 'Step 1 of 4: finding the Apps Script project link' -ForegroundColor Cyan
if (-not (Test-Path $linkFile)) {
  $candidates = @((Join-Path $app '.clasp.json'), (Join-Path $HOME 'OneDrive\Documents\SOCIETY-APP\.clasp.json'))
  $found = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $found) { throw 'No .clasp.json found. Ask Claude for help linking the project.' }
  Copy-Item -Force $found $linkFile
}
Write-Host '  Project link found.'

Write-Host 'Step 2 of 4: downloading the latest code from GitHub' -ForegroundColor Cyan
Set-Location $HOME   # leave the old folder so it can be replaced
$zip = Join-Path $HOME 'epf.zip'
Invoke-WebRequest 'https://github.com/namadevbadiger-221126/epf-society/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
Expand-Archive $zip -DestinationPath $HOME -Force
Remove-Item -Force $zip
Copy-Item -Force $linkFile (Join-Path $app '.clasp.json')
$stamp = Select-String -Path (Join-Path $app 'PnbReset.js') -Pattern "EPF_CODE_STAMP_ = '([^']+)'" | Select-Object -First 1
if ($stamp) { Write-Host ('  Latest code downloaded (code of ' + $stamp.Matches[0].Groups[1].Value + ').') } else { Write-Host '  Latest code downloaded.' }

Write-Host 'Step 3 of 4: sending the code to Apps Script (clasp push)' -ForegroundColor Cyan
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
if ($LASTEXITCODE -ne 0) { throw 'clasp push failed. Copy the messages above and paste them to Claude.' }

Write-Host 'Step 4 of 4: making it live' -ForegroundColor Cyan
# The live portal is the deployment whose link the launcher opens (...uCuUa46g/exec).
# Its ID is used unless epf.deployment.txt names another one.
$deploymentId = 'AKfycbxy7fZAskM0aEsoZaHgDebpsnuQpCDqtBoUcctnnJfEwbK7271zi7X4ULlj2i9CuUa46g'
if (Test-Path $deployFile) { $deploymentId = (Get-Content $deployFile -Raw).Trim() }
if ($deploymentId) {
  clasp update-deployment $deploymentId --description ("Update " + (Get-Date -Format 'dd-MM-yyyy HH:mm'))
  if ($LASTEXITCODE -eq 0) {
    Write-Host ''
    Write-Host 'Done. The live portal (link ending uCuUa46g/exec) now runs the latest code.' -ForegroundColor Green
    if ($stamp) { Write-Host ('  Cash & Bank > Guided restart card should show: (code of ' + $stamp.Matches[0].Groups[1].Value + ')') }
    return
  }
  Write-Host '  Automatic deploy did not work; do it by hand as shown below.' -ForegroundColor Yellow
}
Write-Host ''
Write-Host 'Code is in Apps Script. To make it live for members:' -ForegroundColor Green
Write-Host '  Apps Script editor > Deploy > Manage deployments > pick the one whose link ends uCuUa46g/exec > pencil (Edit)'
Write-Host '  > Version: New version > Deploy'
