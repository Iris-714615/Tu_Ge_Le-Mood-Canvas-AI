$ErrorActionPreference='Stop'
$owner=(Get-NetTCPConnection -LocalPort 17863 -State Listen -ErrorAction SilentlyContinue).OwningProcess
if(!$owner){Write-Output 'Already stopped';exit}
$a=Get-CimInstance Win32_Process -Filter "ProcessId=$owner"
$b=Get-CimInstance Win32_Process -Filter "ParentProcessId=$owner" | Where-Object {$_.CommandLine -match '17864' -and $_.CommandLine -match 'Qwen3VL-8B-Instruct-Q4_K_M' -and $_.CommandLine -match '127.0.0.1'}
if($a.CommandLine -notmatch 'server.py'){throw 'Port is not owned by the expected local service'}
 $engineOwner=(Get-NetTCPConnection -LocalPort 17864 -State Listen -ErrorAction SilentlyContinue).OwningProcess
 if($engineOwner -and (!$b -or $engineOwner -notin @($b.ProcessId))){throw 'Unexpected process on port 17864'}
Stop-Process -Id $owner
if($b){ Stop-Process -Id $b.ProcessId -ErrorAction SilentlyContinue }
Write-Output 'Local AI stopped. The drawing page remains available.'
