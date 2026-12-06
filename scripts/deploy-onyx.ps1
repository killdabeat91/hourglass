param(
    [Parameter(Mandatory = $true)]
    [string]$KeyName,
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$ChainID = "onyx-1",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "150000000",
    [string]$MaxDeposit = "50000000ugnot"
)

$ErrorActionPreference = "Stop"

$gnokey = "gnokey"
if (-not (Get-Command $gnokey -ErrorAction SilentlyContinue)) {
    $fallback = Join-Path $env:USERPROFILE "go\bin\gnokey.exe"
    if (Test-Path $fallback) { $gnokey = $fallback }
}

$root = Split-Path -Parent $PSScriptRoot
$pToml = Get-Content (Join-Path $root "contracts\p\curves\gnomod.toml") -Raw
$rToml = Get-Content (Join-Path $root "contracts\r\hourglass\gnomod.toml") -Raw

if ($pToml -notmatch 'module = "(gno\.land/p/g1[a-z0-9]{38}/curves)"') {
    throw "Run scripts/configure-deployer.ps1 -Address <your_g1_addr> before deploying!"
}
$pPath = $Matches[1]

if ($rToml -notmatch 'module = "(gno\.land/r/g1[a-z0-9]{38}/hourglass)"') {
    throw "Run scripts/configure-deployer.ps1 -Address <your_g1_addr> before deploying!"
}
$rPath = $Matches[1]

Write-Host "[1/2] Deploying pure package $pPath to $ChainID..." -ForegroundColor Cyan
& $gnokey maketx addpkg `
    -pkgpath $pPath `
    -pkgdir (Join-Path $root "contracts\p\curves") `
    -gas-fee $GasFee `
    -gas-wanted $GasWanted `
    -max-deposit $MaxDeposit `
    -chainid $ChainID `
    -remote $Remote `
    -broadcast $KeyName

if ($LASTEXITCODE -ne 0) { throw "Failed deploying $pPath" }

Write-Host "`n[2/2] Deploying stateful vault realm $rPath to $ChainID..." -ForegroundColor Cyan
& $gnokey maketx addpkg `
    -pkgpath $rPath `
    -pkgdir (Join-Path $root "contracts\r\hourglass") `
    -gas-fee $GasFee `
    -gas-wanted $GasWanted `
    -max-deposit $MaxDeposit `
    -chainid $ChainID `
    -remote $Remote `
    -broadcast $KeyName

if ($LASTEXITCODE -ne 0) { throw "Failed deploying $rPath" }

$rel = $rPath -replace "^gno\.land", ""
Write-Host "`nDeployed successfully!" -ForegroundColor Green
Write-Host "  gnoweb Home:   https://onyx.testnets.gno.land$rel"
Write-Host "  Curve Gallery: https://onyx.testnets.gno.land${rel}:curves"
