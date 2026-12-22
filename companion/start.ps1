$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
if (Get-NetTCPConnection -LocalPort 17863 -State Listen -ErrorAction SilentlyContinue) {Write-Output "Already running";exit}
Start-Process python -ArgumentList '-X utf8 server.py' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardError "$PSScriptRoot\startup.log" -PassThru | Select-Object Id
