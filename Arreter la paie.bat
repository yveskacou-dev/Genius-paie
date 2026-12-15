@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=3000
if exist ".env" for /f "tokens=1,2 delims==" %%a in ('findstr /b /c:"PORT=" ".env"') do set PORT=%%b
set FOUND=0
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%PORT% " ^| findstr LISTENING') do (
  taskkill /PID %%p /F >nul 2>&1
  set FOUND=1
)
if "%FOUND%"=="1" (echo  Generateur arrete.) else (echo  Le generateur n'etait pas lance.)
timeout /t 3 >nul
