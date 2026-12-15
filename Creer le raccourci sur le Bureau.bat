@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Paie GENIUS GROUPS.lnk');" ^
 "$s.TargetPath='%~dp0Lancer la paie.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0public\img\logo.ico';" ^
 "$s.WindowStyle=7; $s.Description='Generateur de bulletins de paie GENIUS GROUPS'; $s.Save()"
if errorlevel 1 (echo  Impossible de creer le raccourci.) else (echo  Raccourci "Paie GENIUS GROUPS" cree sur le Bureau.)
timeout /t 4 >nul
