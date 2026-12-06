param(
    [Parameter(Mandatory = $true)]
    [string]$KeyName,
    [Parameter(Mandatory = $true)]
    [string]$Recipient,
    [string]$Remote = "https://rpc.onyx.testnets.gno.land:443",
    [string]$ChainID = "onyx-1",
    [string]$GasFee = "1000000ugnot",
    [string]$GasWanted = "20000000"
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

$seeds = @(
    @{ Send = "2000000ugnot"; Cliff = "300";   Dur = "604800"; Shape = "linear";      Steps = "0"; Cancel = "true";  Label = "Validator Ops Payroll (Linear + Cliff)" },
    @{ Send = "3000000ugnot"; Cliff = "0";     Dur = "604800"; Shape = "stepped";     Steps = "6"; Cancel = "true";  Label = "Security Audit Retainer (6 Tranches)" },
    @{ Send = "4000000ugnot"; Cliff = "86400"; Dur = "1209600"; Shape = "backloaded"; Steps = "0"; Cancel = "true";  Label = "Core Engineer Retention (Backloaded t^2)" },
    @{ Send = "2000000ugnot"; Cliff = "0";     Dur = "259200"; Shape = "frontloaded"; Steps = "0"; Cancel = "false"; Label = "Ecosystem SDK Kickoff (Irrevocable Grant)" }
)

$i = 1
foreach ($s in $seeds) {
    Write-Host "[$i/$($seeds.Count)] Seeding $($s.Label)..." -ForegroundColor Cyan
    & $gnokey maketx call `
        -pkgpath $rPath `
        -func "CreateStream" `
        -args $Recipient `
        -args "0" `
        -args $s.Cliff `
        -args $s.Dur `
        -args $s.Shape `
        -args $s.Steps `
        -args $s.Cancel `
        -args $s.Label `
        -send $s.Send `
        -gas-fee $GasFee `
        -gas-wanted $GasWanted `
        -chainid $ChainID `
        -remote $Remote `
        -broadcast $KeyName
    if ($LASTEXITCODE -ne 0) { throw "Seed #$i failed" }
    $i++
}

$rel = $rPath -replace "^gno\.land", ""
Write-Host "`nAll 4 programmable curve streams seeded on onyx-1!" -ForegroundColor Green
Write-Host "Open: https://onyx.testnets.gno.land$rel"
