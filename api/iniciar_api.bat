@echo off
REM Arranca la API de IT Visitas en esta PC (http://localhost:8000).
REM Deja esta ventana abierta mientras uses la app. Para detenerla: Ctrl + C.
cd /d "%~dp0"
call .venv\Scripts\activate.bat
uvicorn main:app --host 127.0.0.1 --port 8000
