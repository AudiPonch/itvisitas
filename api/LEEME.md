# API de IT Visitas (Python + SQL Server)

Conecta la app con SQL Server (base **Aloha**, esquema **itvisitas**). Por ahora corre en tu PC.

## 1. Instalar (una sola vez)
Con Python **3.12** (no 3.13/3.14: pyodbc aún no tiene paquete listo para esas versiones):
```
cd C:\TI\Proyectos\AppMovilTI\api
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## 2. Configuración (`.env`)
Copia `plantilla-conexion.txt` como `.env` y llena servidor, puerto, usuario y contraseña.
Agrega también una clave para firmar las sesiones (genérala una vez y pégala):
```
python -c "import secrets; print('API_SECRETO=' + secrets.token_urlsafe(48))"
```
`.env` no se sube a GitHub. No compartas su contenido.

## 3. Probar la conexión (solo lee)
```
python probar_conexion.py
```

## 4. Primera carga de datos
Exporta desde la app local (**Sucursales → Exportar datos**) y carga ese archivo:
```
python respaldo.py C:\ruta\al\semilla.json
```
Solo agrega o actualiza dentro de `itvisitas`; nunca borra. Las cuentas de prueba (@ejemplo.com) se omiten.

## 5. Arrancar la API
Doble clic en `iniciar_api.bat` (o `uvicorn main:app --host 127.0.0.1 --port 8000`).
Comprueba en el navegador: http://localhost:8000/api/salud → `{"ok": true, ...}`.
Documentación de rutas: http://localhost:8000/api/docs

## 6. Usar la app con la base real (en tu PC)
En la carpeta principal del proyecto crea `.env.local` con:
```
VITE_API_URL=http://localhost:8000
```
y arranca la app con `npm run dev`. El pie de página dirá **"datos guardados en SQL Server"**.
Sin ese archivo, la app sigue usando los datos de prueba del navegador.

## Pruebas automáticas (no necesitan la base)
```
python pruebas\prueba_api.py
python pruebas\prueba_visita.py
```
