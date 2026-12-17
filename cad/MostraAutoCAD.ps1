$ErrorActionPreference = 'Stop'

$finestre = @(Get-Process -Name 'acad' -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 })
if ($finestre.Count -ne 1) {
    throw 'Per portare AutoCAD in primo piano deve esserci una sola finestra AutoCAD identificabile.'
}

$desktop = New-Object -ComObject WScript.Shell
if (-not $desktop.AppActivate($finestre[0].Id)) {
    throw 'Windows non ha portato AutoCAD in primo piano.'
}
Write-Output 'Finestra AutoCAD attivata.'
