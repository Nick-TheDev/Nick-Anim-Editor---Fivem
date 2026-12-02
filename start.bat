@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18+ non trovato. Scaricalo da https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installazione dipendenze...
  call npm install
  if errorlevel 1 (
    echo Errore durante npm install.
    pause
    exit /b 1
  )
)

start "" http://localhost:5173
call npm run dev
