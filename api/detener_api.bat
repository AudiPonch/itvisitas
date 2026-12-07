@echo off
REM Detiene la API de IT Visitas que corre en segundo plano.
REM Si se inicio con el arranque automatico, ejecuta este archivo como administrador.
setlocal
cd /d "%~dp0"

if not exist "logs\api.pid" (
  echo La API no esta corriendo.
  timeout /t 3 >nul
  exit /b 0
)
set /p PID=<"logs\api.pid"
taskkill /PID %PID% /T /F >nul 2>&1 && (
  del "logs\api.pid" >nul 2>&1
  echo API detenida.
) || (
  echo No pude detener el proceso %PID%. Si se inicio con el arranque automatico,
  echo cierra y vuelve a abrir este archivo con clic derecho - Ejecutar como administrador.
  echo Si el proceso ya no existe, borra logs\api.pid
)
timeout /t 4 >nul
