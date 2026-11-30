# InfraOps Academy V0.4 - local, read-only telemetry collector
# Windows PowerShell 5.1; run only inside authorised disposable lab VMs.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9-]{1,32}$')][string]$LabId,
 [string]$OutputPath = (Join-Path $PWD 'infraops-telemetry.json')
)
$ErrorActionPreference = 'Stop'
$warnings = New-Object 'System.Collections.Generic.List[string]'
function Read-Optional([string]$Label,[scriptblock]$Action) {
 try { & $Action } catch { $warnings.Add($Label + ': unavailable'); return $null }
}
$os = Get-CimInstance Win32_OperatingSystem
if ($os.ProductType -eq 1 -or $os.BuildNumber -notin @('17763','20348')) { throw 'Use an authorised Windows Server 2019 or 2022 VM.' }
$cpu = Read-Optional 'CPU' { $p = @(Get-CimInstance Win32_Processor | Where-Object {$null -ne $_.LoadPercentage}); if ($p.Count) { [math]::Round(($p | Measure-Object LoadPercentage -Average).Average,1) } }
$memory = if ($os.TotalVisibleMemorySize -gt 0) { [math]::Round(100*(1-$os.FreePhysicalMemory/$os.TotalVisibleMemorySize),1) } else { $null }
$adapters = @(Read-Optional 'Network adapters' { Get-NetAdapter | ForEach-Object {
 $idx = $_.ifIndex
 $ips = @(Get-NetIPAddress -InterfaceIndex $idx -ErrorAction SilentlyContinue | ForEach-Object { [ordered]@{family=[string]$_.AddressFamily; address=[string]$_.IPAddress; prefix=[int]$_.PrefixLength} })
 [ordered]@{name=[string]$_.Name;status=[string]$_.Status;addresses=$ips}
 } } | Where-Object {$null -ne $_})
$disks = @(Read-Optional 'Disks' { Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { if ($_.Size -gt 0) { [ordered]@{drive=[string]$_.DeviceID; usedPercent=[math]::Round(100*(1-$_.FreeSpace/$_.Size),1)} } } } | Where-Object {$null -ne $_})
$services = @(foreach ($name in @('NTDS','DNS','DHCPServer','LanmanServer','W3SVC','Netlogon')) {
 try { $svc = Get-Service -Name $name -ErrorAction Stop; [ordered]@{name=$name;status=[string]$svc.Status} }
 catch { [ordered]@{name=$name;status='Unavailable or not installed'} }
})
# Only aggregate counts; never collect event messages, usernames or identifiers.
$events = @(foreach ($log in @('System','Application')) {
 try { $q = @{LogName=$log;Level=@(1,2,3);StartTime=(Get-Date).AddHours(-24)}
 $count = @(Get-WinEvent -FilterHashtable $q -ErrorAction Stop).Count
 [ordered]@{log=$log;count=$count}
 } catch { if ($_.FullyQualifiedErrorId -like 'NoMatchingEventsFound*') { [ordered]@{log=$log;count=0} } else { $warnings.Add($log+' event count unavailable'); [ordered]@{log=$log;count=$null} } }
})
$report = [ordered]@{schema='infraops.telemetry.v1';source='local-snapshot';labId=$LabId;capturedAt=[datetime]::UtcNow.ToString('o');osVersion=if ($os.BuildNumber -eq '17763') {'Windows Server 2019'} else {'Windows Server 2022'};cpuPercent=$cpu;memoryPercent=$memory;adapters=$adapters;disks=$disks;services=$services;events=$events;warnings=@($warnings.ToArray())}
$report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutputPath -Encoding UTF8
Write-Host ('Local snapshot saved: '+$OutputPath)
Write-Host 'Review the JSON before importing. No network transmission performed.'
