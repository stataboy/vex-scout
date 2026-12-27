@echo off
title VEX Scout
cd /d "%~dp0"
if not exist tools\node.exe goto missing
start "" /min cmd /c "timeout /t 4 >nul & start http://localhost:3000"
"%~dp0tools\node.exe" pc-app\vex-scout.mjs
pause
exit /b 0

:missing
echo The tools folder is missing. Send a picture of this window to Claude.
pause
exit /b 1
