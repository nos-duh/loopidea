@echo off
title loopidea editor
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0edit-server.ps1"
echo.
echo The editor stopped. Press any key to close this window.
pause >nul
