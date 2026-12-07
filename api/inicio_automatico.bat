@echo off
REM Hace que la API arranque sola cada vez que se enciende el servidor,
REM aunque nadie haya iniciado sesion. Ejecutar como administrador.
REM   inicio_automatico.bat          -> activa el arranque automatico
REM   inicio_automatico.bat quitar   -> lo desactiva
setlocal
cd /d "%~dp0"
set TAREA=IT Visitas API

net session >nul 2>&1 || (
  echo Abre este archivo con clic derecho - Ejecutar como administrador.
  pause
  exit /b 1
)

if /i "%~1"=="quitar" (
  schtasks /Delete /TN "%TAREA%" /F
  pause
  exit /b 0
)

schtasks /Create /TN "%TAREA%" /SC ONSTART /DELAY 0001:00 /RU SYSTEM /RL HIGHEST /F ^
  /TR "\"%~dp0.venv\Scripts\pythonw.exe\" \"%~dp0servicio.py\""
if errorlevel 1 (
  echo No se pudo crear la tarea.
  pause
  exit /b 1
)
echo.
echo Listo: la API arrancara sola 1 minuto despues de encender el servidor.
echo Para arrancarla ahora sin reiniciar:  schtasks /Run /TN "%TAREA%"
pause
