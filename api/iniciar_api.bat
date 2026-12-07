@echo off
REM Arranca la API de IT Visitas en segundo plano (sin ventana).
REM Lo que pase queda en logs\api.log. Para detenerla: detener_api.bat
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\pythonw.exe" (
  echo Falta el entorno de Python. Ejecuta primero instalar.bat
  pause
  exit /b 1
)
if not exist ".env" (
  echo Falta el archivo .env con los datos de conexion. Copia plantilla-conexion.txt como .env
  pause
  exit /b 1
)

if not exist "logs\api.pid" goto arrancar
set /p PID=<"logs\api.pid"
tasklist /FI "PID eq %PID%" 2>nul | find "%PID%" >nul || goto arrancar
echo La API ya esta corriendo (proceso %PID%).
timeout /t 3 >nul
exit /b 0

:arrancar
start "" ".venv\Scripts\pythonw.exe" "%~dp0servicio.py"
echo Arrancando la API...

REM Espera hasta 20 segundos a que responda.
for /l %%i in (1,1,20) do (
  timeout /t 1 >nul
  curl -s -o nul http://127.0.0.1:8000/api/docs && goto listo
)

echo.
echo La API NO arranco. Ultimas lineas del registro (logs\api.log):
echo ------------------------------------------------------------
if exist "logs\api.log" (
  powershell -NoProfile -Command "Get-Content -Tail 25 'logs\api.log'"
) else (
  echo No se creo el registro: Python no pudo arrancar.
  echo Ejecuta instalar.bat y vuelve a intentar.
)
echo ------------------------------------------------------------
echo Para ver el error en pantalla:  .venv\Scripts\python servicio.py --ventana
pause
exit /b 1

:listo
echo API funcionando en segundo plano: http://localhost:8000/api/salud
echo Registro: %~dp0logs\api.log
timeout /t 4 >nul
