$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $MyInvocation.MyCommand.Path
$desktop = [Environment]::GetFolderPath("Desktop")
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut((Join-Path $desktop "Диа.lnk"))
$sc.TargetPath = Join-Path $project "node_modules\electron\dist\electron.exe"
$sc.Arguments = '"' + $project + '"'
$sc.WorkingDirectory = $project
$sc.IconLocation = Join-Path $project "assets\icon-app.ico"
$sc.Description = "Диа — конструктор схем и графиков"
$sc.WindowStyle = 1
$sc.Save()
Write-Output ("Ярлык создан: " + (Join-Path $desktop "Диа.lnk"))
