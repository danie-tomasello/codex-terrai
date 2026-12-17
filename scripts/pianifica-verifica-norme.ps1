[CmdletBinding(SupportsShouldProcess)]
param(
    [ValidateNotNullOrEmpty()]
    [string] $NomeAttivita = 'TerrAI - Verifica norme notturna'
)

$ErrorActionPreference = 'Stop'
$workspace = (Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$python = Join-Path $workspace '.terrai-runtime/venv/Scripts/python.exe'
$script = Join-Path $PSScriptRoot 'verifica-aggiornamenti.py'

foreach ($required in @($python, $script)) {
    if (!(Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "File mancante: $required. Installa le dipendenze come indicato nel README."
    }
}

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $python -Argument ('-B "{0}"' -f $script) -WorkingDirectory $workspace
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(3))
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 4)

if ($PSCmdlet.ShouldProcess($NomeAttivita, 'Registra il controllo quotidiano alle 03:00')) {
    Register-ScheduledTask -TaskName $NomeAttivita -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
    Get-ScheduledTaskInfo -TaskName $NomeAttivita | Select-Object NextRunTime
}
