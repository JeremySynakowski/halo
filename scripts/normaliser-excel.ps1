# Fait réenregistrer un classeur par Excel (bureau) : les résultats des formules sont calculés
# et stockés, et le fichier est au format natif d'Excel, prêt pour Excel en ligne (OneDrive / SharePoint).
# Usage : powershell -ExecutionPolicy Bypass -File scripts\normaliser-excel.ps1 "Tour de table X.xlsx"
param([Parameter(Mandatory = $true)][string]$Fichier)
$ErrorActionPreference = 'Stop'
$chemin = (Resolve-Path $Fichier).Path
$tmp = Join-Path $env:TEMP ("normalise-" + [guid]::NewGuid() + ".xlsx")
$x = New-Object -ComObject Excel.Application
$x.Visible = $false; $x.DisplayAlerts = $false
try {
  $wb = $x.Workbooks.Open($chemin)
  $x.CalculateFull()
  $wb.Worksheets.Item(1).Activate()
  $wb.SaveAs($tmp, 51)   # 51 = classeur Excel .xlsx
  $wb.Close($false)
} finally { $x.Quit(); [Runtime.InteropServices.Marshal]::ReleaseComObject($x) | Out-Null }
Move-Item -Force $tmp $chemin
"Classeur réenregistré par Excel : $chemin"
