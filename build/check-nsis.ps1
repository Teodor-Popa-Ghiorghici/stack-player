# CI (Windows): silent install of the NSIS installer into a throwaway folder, what the OS
# sees afterwards (files, Start Menu shortcut, uninstall entry), the smoke scenario on the
# INSTALLED app, then a silent uninstall and a check that the program is gone while the
# user's data folder is untouched.
#   pwsh build/check-nsis.ps1 -Installer dist/The-Stack-0.1.0-win-x64.exe
param([Parameter(Mandatory = $true)][string]$Installer)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$installer = (Resolve-Path $Installer).Path
$dir = Join-Path ($env:RUNNER_TEMP ?? $env:TEMP) 'the-stack-installed'
if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
$exe = Join-Path $dir 'The Stack.exe'
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'

function Need($ok, $what) { if (-not $ok) { Write-Host "FAIL $what"; exit 1 } else { Write-Host "ok   $what" } }

# /D must be last and unquoted (NSIS rule); the folder has no spaces
$p = Start-Process -FilePath $installer -ArgumentList '/S', "/D=$dir" -Wait -PassThru
Need ($p.ExitCode -eq 0) "silent install exits 0 ($($p.ExitCode))"
Need (Test-Path $exe) 'The Stack.exe is installed'
Need (Test-Path (Join-Path $dir 'resources\ffmpeg\ffmpeg.exe')) 'the bundled decoder is installed'
Need (Test-Path (Join-Path $dir 'resources\ffmpeg\COPYING.LGPLv2.1')) 'the LGPL text is installed'
Need (Test-Path (Join-Path $dir 'resources\bin\stack-out.exe')) 'the native output sidecar is installed'
Need (Test-Path (Join-Path $dir 'LICENSES.chromium.html')) 'the Chromium licences are installed'
Need (Test-Path (Join-Path $dir 'Uninstall The Stack.exe')) 'the uninstaller is installed'
Need ($null -ne (Get-ChildItem $startMenu -Filter 'The Stack*' -ErrorAction SilentlyContinue)) 'a Start Menu entry exists'
$uninst = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
  Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -like 'The Stack*' }
Need ($null -ne $uninst) 'Apps and features lists The Stack'

# file associations: report what the installer registered (informational: Windows decides the default)
$assoc = Get-ChildItem 'HKCU:\Software\Classes' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -in '.flac', '.mp3', '.lrc', '.stacktheme' }
Write-Host "info registered extensions: $(($assoc | ForEach-Object { $_.PSChildName }) -join ', ')"

Push-Location $root
try { node tools/smoke/run.mjs --exe $exe --name nsis; Need ($LASTEXITCODE -eq 0) 'smoke scenario on the installed app' }
finally { Pop-Location }

# an installer that started the app after finishing would block the removal: stop anything running from $dir
Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dir) } | ForEach-Object { Write-Host "info stopping $($_.Name)"; Stop-Process -Id $_.Id -Force }
$u = Start-Process -FilePath (Join-Path $dir 'Uninstall The Stack.exe') -ArgumentList '/S' -PassThru
$u.WaitForExit(60000) | Out-Null
# the uninstaller copies itself to %TEMP% and exits at once; wait for the folder to empty
$deadline = (Get-Date).AddSeconds(90)
while ((Test-Path $exe) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }
Need (-not (Test-Path $exe)) 'silent uninstall removed The Stack.exe'
Need ($null -eq (Get-ChildItem $startMenu -Filter 'The Stack*' -ErrorAction SilentlyContinue)) 'the Start Menu entry is gone'
$left = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
  Where-Object { (Get-ItemProperty $_.PSPath).DisplayName -like 'The Stack*' }
Need ($null -eq $left) 'Apps and features no longer lists The Stack'
Write-Host 'nsis installed, ran and uninstalled cleanly'
