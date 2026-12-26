@echo off
REM One click: prepares anything missing, starts all three services, opens the kiosk.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-bedcheck.ps1"
pause
