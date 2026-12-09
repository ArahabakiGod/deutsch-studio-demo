# Deutsch Studio: desktop shortcut + "deutsch-studio://" link handler (per-user, no admin rights).
#   powershell -ExecutionPolicy Bypass -File studio\install.ps1
# - Desktop "Deutsch Studio.lnk": pythonw server.py open  -> starts the server hidden (if needed) and opens the browser.
# - HKCU\Software\Classes\deutsch-studio: the "Start" button on the offline page / in Studio
#   opens deutsch-studio://start -> pythonw server.py start (server only, the tab reloads itself).
# - Removes the old desktop shortcut to Studio.cmd ("Studio.cmd - Shortcut.lnk"), if it points here.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$server = Join-Path $PSScriptRoot "server.py"
$icon = Join-Path $PSScriptRoot "studio.ico"
$py = (& python -c "import sys; print(sys.executable)").Trim()
$pyw = Join-Path (Split-Path -Parent $py) "pythonw.exe"
if (-not (Test-Path $pyw)) { throw "pythonw.exe not found next to $py" }

$desktop = [Environment]::GetFolderPath("Desktop")
$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut((Join-Path $desktop "Deutsch Studio.lnk"))
$lnk.TargetPath = $pyw
$lnk.Arguments = "`"$server`" open"
$lnk.WorkingDirectory = $root
$lnk.IconLocation = "$icon,0"
$lnk.Description = "Deutsch Studio - open in browser (starts the server if needed)"
$lnk.Save()
Write-Output "shortcut: $(Join-Path $desktop 'Deutsch Studio.lnk')"

$old = Join-Path $desktop "Studio.cmd - Shortcut.lnk"
if (Test-Path $old) {
  $t = $sh.CreateShortcut($old).TargetPath
  if ($t -like "*Deutsch*Studio.cmd") { Remove-Item $old; Write-Output "removed old: $old" }
}

$key = "HKCU:\Software\Classes\deutsch-studio"
New-Item -Path "$key\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path $key -Name "(default)" -Value "URL:Deutsch Studio"
Set-ItemProperty -Path $key -Name "URL Protocol" -Value ""
New-Item -Path "$key\DefaultIcon" -Force | Out-Null
Set-ItemProperty -Path "$key\DefaultIcon" -Name "(default)" -Value "$icon,0"
Set-ItemProperty -Path "$key\shell\open\command" -Name "(default)" -Value "`"$pyw`" `"$server`" start `"%1`""
Write-Output "protocol: deutsch-studio:// -> $pyw $server start"
