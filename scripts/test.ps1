$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$gno = "gno"
if (-not (Get-Command $gno -ErrorAction SilentlyContinue)) {
    $fallback = Join-Path $env:USERPROFILE "go\bin\gno.exe"
    if (Test-Path $fallback) { $gno = $fallback }
}

Push-Location $root
try {
    Write-Host "==> Running gno lint..." -ForegroundColor Cyan
    $gnoRoot = $env:GNOROOT
    if ($gnoRoot) {
        & $gno lint -root-dir $gnoRoot ./contracts/p/curves ./contracts/r/hourglass
    } else {
        & $gno lint ./contracts/p/curves ./contracts/r/hourglass
    }
    if ($LASTEXITCODE -ne 0) { throw "gno lint failed" }

    Write-Host "==> Running gno test -v..." -ForegroundColor Cyan
    if ($gnoRoot) {
        & $gno test -v -root-dir $gnoRoot ./contracts/p/curves ./contracts/r/hourglass
    } else {
        & $gno test -v ./contracts/p/curves ./contracts/r/hourglass
    }
    if ($LASTEXITCODE -ne 0) { throw "gno test failed" }

    Write-Host "==> Building Web UI (tsc + vite)..." -ForegroundColor Cyan
    Push-Location (Join-Path $root "web")
    pnpm build
    $webExit = $LASTEXITCODE
    Pop-Location
    if ($webExit -ne 0) { throw "web build failed" }

    Write-Host "`nALL CHECKS PASSED!" -ForegroundColor Green
} finally {
    Pop-Location
}
