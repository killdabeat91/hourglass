param(
    [Parameter(Mandatory = $true)]
    [string]$Address
)

$ErrorActionPreference = "Stop"

if (-not ($Address -match "^g1[a-z0-9]{38}$")) {
    throw "Invalid Gno bech32 address: '$Address' (expected 40-char g1... address)"
}

$root = Split-Path -Parent $PSScriptRoot

function Replace-Pattern {
    param([string]$FilePath, [string]$Regex, [string]$Replacement)
    $content = Get-Content $FilePath -Raw
    $updated = [regex]::Replace($content, $Regex, $Replacement)
    Set-Content -Path $FilePath -Value $updated -NoNewline
}

$pMod = "gno.land/p/$Address/curves"
$rMod = "gno.land/r/$Address/hourglass"

Replace-Pattern (Join-Path $root "contracts\p\curves\gnomod.toml") 'module = "gno\.land/p/[^"]+/curves"' "module = `"$pMod`""
Replace-Pattern (Join-Path $root "contracts\r\hourglass\gnomod.toml") 'module = "gno\.land/r/[^"]+/hourglass"' "module = `"$rMod`""
Replace-Pattern (Join-Path $root "contracts\r\hourglass\hourglass.gno") '"gno\.land/p/[^"]+/curves"' "`"$pMod`""
Replace-Pattern (Join-Path $root "contracts\r\hourglass\render.gno") '"gno\.land/p/[^"]+/curves"' "`"$pMod`""

$envContent = @"
VITE_RPC_URL=https://rpc.onyx.testnets.gno.land
VITE_GNOWEB_URL=https://onyx.testnets.gno.land
VITE_CHAIN_ID=onyx-1
VITE_REALM_PATH=$rMod
"@
Set-Content -Path (Join-Path $root "web\.env.local") -Value $envContent -NoNewline

Write-Host "Configured Hourglass paths for deployer: $Address" -ForegroundColor Green
Write-Host "  Package: $pMod"
Write-Host "  Realm:   $rMod"
Write-Host "  Web UI:  web/.env.local updated"
