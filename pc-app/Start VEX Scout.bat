@echo off
title VEX Scout
cd /d "%~dp0"
if not exist tools\node.exe goto missing
"%~dp0tools\node.exe" pc-app\vex-scout.mjs
pause
exit /b 0

:missing
echo The tools folder is missing. Send a picture of this window to Claude.
pause
exit /b 1
