@echo off
rem Apaga ViralSports: cierra el emulador y el backend que abrio encender.cmd.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\viralsports.ps1" -Accion apagar
if errorlevel 1 (pause & exit /b 1)
