$ErrorActionPreference = "Stop"
$tracked = git ls-files
$forbidden = $tracked | Where-Object { $_ -match '\.(env|key|pem)$' -or ($_ -match 'secret|credential' -and $_ -notmatch 'scripts/secret-paths\.mjs$') }
if ($forbidden) { throw "Potential secret files tracked: $($forbidden -join ', ')" }
python companion/runtime_check.py | Out-Host
Write-Output "release-boundary: tracked-file scan passed; runtime/model readiness remains explicit"
