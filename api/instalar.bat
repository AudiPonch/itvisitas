@echo off
REM Instala (o reinstala) las dependencias de la API en esta carpeta.
REM Requisitos previos: Python 3.12 y ODBC Driver 18 for SQL Server.
setlocal
cd /d "%~dp0"

py -3.12 --version >nul 2>&1 || (
  echo Falta Python 3.12. Instalalo con:  winget install Python.Python.3.12
  pause
  exit /b 1
)

if exist ".venv" (
  echo Borrando el entorno anterior...
  rmdir /s /q ".venv"
)
py -3.12 -m venv .venv || goto error
".venv\Scripts\python.exe" -m pip install --upgrade pip || goto error
".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto error

echo.
echo Dependencias instaladas.
if not exist ".env" echo Falta .env: copia plantilla-conexion.txt como .env o trae el .env de tu PC.
echo Siguiente paso:  .venv\Scripts\python probar_conexion.py
pause
exit /b 0

:error
echo.
echo La instalacion fallo. Revisa el mensaje de arriba.
pause
exit /b 1
