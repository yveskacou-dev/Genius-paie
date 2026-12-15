@echo off
chcp 65001 >nul
title Paie GENIUS GROUPS
cd /d "%~dp0"

rem --- Port (lu dans .env si present, sinon 3000) ---
set PORT=3000
if exist ".env" for /f "tokens=1,2 delims==" %%a in ('findstr /b /c:"PORT=" ".env"') do set PORT=%%b
set URL=http://localhost:%PORT%

rem --- Deja lance ? On ouvre simplement le navigateur ---
powershell -NoProfile -Command "try{Invoke-WebRequest -UseBasicParsing '%URL%/api/status' -TimeoutSec 2 | Out-Null; exit 0}catch{exit 1}" >nul 2>&1
if %errorlevel%==0 (
  start "" "%URL%"
  exit /b
)

rem --- Node.js installe ? ---
where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installe sur cet ordinateur.
  echo  Installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  echo.
  start "" "https://nodejs.org"
  pause
  exit /b
)

rem --- Premiere utilisation : configuration et dependances ---
if not exist ".env" copy ".env.example" ".env" >nul
if not exist "node_modules" (
  echo  Premiere utilisation : installation en cours, patiente une minute...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo  L'installation a echoue. Verifie ta connexion Internet puis relance.
    pause
    exit /b
  )
)

rem --- Demarrage du serveur dans une fenetre reduite ---
start "Serveur Paie GENIUS (ne pas fermer)" /min cmd /c "node --disable-warning=ExperimentalWarning server.js"

rem --- Attente que le serveur reponde, puis ouverture du navigateur ---
echo  Demarrage du generateur...
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try{Invoke-WebRequest -UseBasicParsing '%URL%/api/status' -TimeoutSec 1 | Out-Null; exit 0}catch{exit 1}" >nul 2>&1
  if not errorlevel 1 goto :ouvrir
  timeout /t 1 /nobreak >nul
)
echo  Le serveur ne repond pas. Regarde la fenetre "Serveur Paie GENIUS" pour le message d'erreur.
pause
exit /b

:ouvrir
start "" "%URL%"
exit /b
