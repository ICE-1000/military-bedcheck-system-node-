$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

function Test-Port([int]$Port) {
    [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}
function Wait-Port([int]$Port, [string]$Name, [int]$Seconds = 90) {
    for ($i = 0; $i -lt $Seconds; $i++) {
        if (Test-Port $Port) { return }
        Start-Sleep -Seconds 1
    }
    throw "$Name did not start. Look at its minimised window for the error."
}
function Start-BedcheckService([int]$Port, [string]$Name, [string]$Folder, [string]$Command) {
    if (Test-Port $Port) { Write-Host "$Name is already running."; return }
    Write-Host "Starting $Name..."
    Start-Process cmd.exe -ArgumentList "/k title $Name && $Command" -WorkingDirectory $Folder -WindowStyle Minimized
}
function Install-Packages([string]$Folder) {
    if (Test-Path (Join-Path $Folder 'node_modules')) { return }
    Write-Host "Installing packages for $(Split-Path $Folder -Leaf) (first run only)..."
    Push-Location $Folder
    try { & npm.cmd ci; if ($LASTEXITCODE) { throw "npm ci failed in $Folder" } } finally { Pop-Location }
}
function Build-Website([string]$Folder) {
    $env:NEXT_DIST_DIR = '.next-live'
    $built = Get-Item "$Folder\.next-live\BUILD_ID" -ErrorAction SilentlyContinue
    $files = @(Get-ChildItem "$Folder\src", "$Folder\public" -Recurse -File) + @(Get-ChildItem $Folder -File -Force)
    $newest = $files | Where-Object { $_.Name -notin 'tsconfig.json', 'tsconfig.tsbuildinfo', 'next-env.d.ts' } |
        Sort-Object LastWriteTime | Select-Object -Last 1
    if ($built -and $built.LastWriteTime -gt $newest.LastWriteTime) { return }
    Write-Host 'Preparing the website (only after a change, takes about a minute)...'
    Push-Location $Folder
    try {
        foreach ($try in 1..3) {
            & npm.cmd run build
            if ($LASTEXITCODE -eq 0) { return }
        }
        throw 'The website could not be built. The error is shown above.'
    } finally { Pop-Location }
}

try {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is not installed. Get it from https://nodejs.org' }
    Install-Packages "$root\backend"
    Install-Packages "$root\frontend"

    & node "$root\backend\scripts\ensure-bridge-secret.mjs"
    if ($LASTEXITCODE) { throw 'Could not prepare the fingerprint bridge secret.' }

    Start-BedcheckService 4000 'Bedcheck backend' "$root\backend" 'npm run dev'
    if (-not (Test-Port 3000)) { Build-Website "$root\frontend" }
    Start-BedcheckService 3000 'Bedcheck frontend' "$root\frontend" 'npm run start'
    Wait-Port 4000 'The backend'
    Wait-Port 3000 'The frontend'
    Wait-Port 8001 'The fingerprint bridge (started by the backend)' 300

    for ($i = 0; $i -lt 10; $i++) {
        $h = Invoke-RestMethod 'http://localhost:8001/health' -TimeoutSec 5
        if ($h.scannerReady -and -not $h.syncError) { break }
        Start-Sleep -Seconds 2
    }
    Write-Host ''
    if ($null -eq $h.secretSet) {
        Write-Host 'An OLD fingerprint bridge is still running. Close its window and run this again.' -ForegroundColor Red
    } else {
        if ($h.scannerReady) { Write-Host "Reader:       READY ($($h.detail))" -ForegroundColor Green }
        else { Write-Host "Reader:       NOT READY - $($h.detail)" -ForegroundColor Yellow }
        if ($h.syncError) { Write-Host "Fingerprints: NOT SYNCED - $($h.syncError)" -ForegroundColor Yellow }
        else { Write-Host "Fingerprints: $($h.enrolled) enrolled" -ForegroundColor Green }
    }
    Start-Process 'http://localhost:3000'
    Write-Host 'The scan page is open. If you plug the reader in later, it connects by itself within seconds.'
} catch {
    Write-Host "PROBLEM: $($_.Exception.Message)" -ForegroundColor Red
}
