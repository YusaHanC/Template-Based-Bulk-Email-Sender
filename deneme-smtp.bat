@echo off
chcp 65001 >nul
title Deneme SMTP sunucusu
cd /d "%~dp0"
if not exist node_modules call npm install --no-fund --no-audit
node tools/test-smtp.js
pause
