@echo off
chcp 65001 >nul
title Toplu Posta
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurup tekrar dene.
  echo.
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) < 20 ? 1 : 0)"
if errorlevel 1 (
  echo.
  echo   Node.js surumun eski. https://nodejs.org adresinden LTS surumunu kurup tekrar dene.
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo   Paketler kuruluyor, ilk seferde bir iki dakika surebilir...
  call npm install --no-fund --no-audit
  if errorlevel 1 ( pause & exit /b 1 )
)

if not exist dist\index.html (
  echo   Arayuz hazirlaniyor...
  call npm run build
  if errorlevel 1 ( pause & exit /b 1 )
)

set TARAYICI_AC=1
node server/index.js
pause
