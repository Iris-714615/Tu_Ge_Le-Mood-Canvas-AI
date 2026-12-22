# Tests only the renderer child owned by this project's local service.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$health='http://127.0.0.1:17863/health'
$api=@(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 17863 -State Listen)
$engine=@(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 17864 -State Listen)
if($api.Count -ne 1 -or $engine.Count -ne 1){throw 'Expected unique loopback listeners'}
$apiId=$api[0].OwningProcess
$engineId=$engine[0].OwningProcess
$apiProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$apiId"
$modelProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$engineId"
if($apiProcess.Name -ne 'python.exe' -or $apiProcess.CommandLine -notmatch 'server\.py' -or $modelProcess.ParentProcessId -ne $apiId -or $modelProcess.CommandLine -notmatch 'Qwen3VL-8B-Instruct-Q4_K_M' -or $modelProcess.CommandLine -notmatch '17864'){throw 'Target does not match this project'}
$before=Invoke-RestMethod -Uri $health -TimeoutSec 3
if(!$before.ready -or $before.recovering){throw 'Project engine must be ready before test'}
Write-Output "Scoped fault injection into model child $engineId, API $apiId, version $($before.version)."
Stop-Process -Id $engineId
$timer=[Diagnostics.Stopwatch]::StartNew()
$sawRecovery=$false
while($timer.Elapsed.TotalSeconds -lt 85){
    $state=Invoke-RestMethod -Uri $health -TimeoutSec 3
    $sawRecovery=$sawRecovery -or $state.recovering
    if($state.ready -and $sawRecovery){break}
    Start-Sleep -Milliseconds 600
}
if(!$state.ready -or !$sawRecovery){throw 'The API did not report recovery and readiness'}
$newEngine=@(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 17864 -State Listen)
$newApi=@(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 17863 -State Listen)
if($newApi.Count -ne 1 -or $newApi[0].OwningProcess -ne $apiId -or $newEngine.Count -ne 1 -or $newEngine[0].OwningProcess -eq $engineId){throw 'Recovery did not preserve API and replace engine'}
$newModel=Get-CimInstance Win32_Process -Filter "ProcessId=$($newEngine[0].OwningProcess)"
if($newModel.ParentProcessId -ne $apiId -or $newModel.CommandLine -notmatch 'Qwen3VL-8B-Instruct-Q4_K_M'){throw 'Wrong recovered engine identity'}
$fixture=(Resolve-Path -LiteralPath (Join-Path $root '..\试用验证\v4\synthetic-art\dot.jpg')).Path
$data=@{image='data:image/jpeg;base64,'+[Convert]::ToBase64String([IO.File]::ReadAllBytes($fixture));mode='listen'} | ConvertTo-Json -Compress
$reply=Invoke-RestMethod -Uri 'http://127.0.0.1:17863/read' -Method Post -Headers @{Origin='http://localhost:5173';'X-Tugele'='3'} -Body $data -ContentType 'application/json' -TimeoutSec 60
if(!$reply.seen -or !$reply.visualNote){throw 'Recovered model did not serve an observable drawing response'}
Write-Output "PASS observed recovery, unchanged API, replacement model $($newModel.ProcessId), real drawing response ($([math]::Round($timer.Elapsed.TotalSeconds,1))s)."
