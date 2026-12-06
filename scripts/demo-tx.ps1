param(
    [Parameter(Mandatory = $true)]
    [string]$KeyName,
    [string]$StreamID = "5",
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$ChainID = "onyx-1",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "15000000"
)

$ErrorActionPreference = "Stop"

$gnokey = "gnokey"
if (-not (Get-Command $gnokey -ErrorAction SilentlyContinue)) {
    $fallback = Join-Path $env:USERPROFILE "go\bin\gnokey.exe"
    if (Test-Path $fallback) { $gnokey = $fallback }
}

$root = Split-Path -Parent $PSScriptRoot
$rToml = Get-Content (Join-Path $root "contracts\r\hourglass\gnomod.toml") -Raw
if ($rToml -notmatch 'module = "(gno\.land/r/g1[a-z0-9]{38}/hourglass)"') {
    throw "Realm path not configured for a g1 address."
}
$rPath = $Matches[1]

Write-Host "[1/1] Withdrawing Stream #$StreamID from $rPath on $ChainID..." -ForegroundColor Cyan
& $gnokey maketx call `
    -pkgpath $rPath `
    -func "Withdraw" `
    -args $StreamID `
    -gas-fee $GasFee `
    -gas-wanted $GasWanted `
    -chainid $ChainID `
    -remote $Remote `
    -broadcast $KeyName

if ($LASTEXITCODE -ne 0) { throw "Withdraw failed" }

$rel = $rPath -replace "^gno\.land", ""
Write-Host "`nWithdraw succeeded! Check live vault metrics:" -ForegroundColor Green
Write-Host "  https://onyx.testnets.gno.land$rel"
Write-Host "  https://onyx.testnets.gno.land${rel}:stream/$StreamID"
