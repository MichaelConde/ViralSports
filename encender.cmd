@echo off
rem Enciende ViralSports: backend local + emulador Android + la app.
rem   encender.cmd                   uso normal (doble clic o desde una terminal)
rem   encender.cmd -DatosDeEjemplo   borra los datos locales y vuelve a cargar los de ejemplo
rem   encender.cmd -DatosReales      equipos, marcadores y noticias reales (base aparte)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\viralsports.ps1" -Accion encender %*
if errorlevel 1 (pause & exit /b 1)
