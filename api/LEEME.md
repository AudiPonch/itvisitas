# API de IT Visitas (Python + SQL Server)

Conecta la app con SQL Server (base **Aloha**, esquema **itvisitas**). Por ahora corre en tu PC.

## 1. Instalar (una sola vez)
Requisitos: Python **3.12** (no 3.13/3.14: pyodbc aún no tiene paquete listo) y el driver ODBC:
```
winget install Python.Python.3.12
winget install Microsoft.msodbcsql.18
```
Después, doble clic en **`instalar.bat`** (crea `.venv` e instala las dependencias; si ya existía, la reinstala).

## 2. Configuración (`.env`)
Copia `plantilla-conexion.txt` como `.env` y llena servidor, puerto, usuario y contraseña.
Agrega también una clave para firmar las sesiones (genérala una vez y pégala):
```
python -c "import secrets; print('API_SECRETO=' + secrets.token_urlsafe(48))"
```
`.env` no se sube a GitHub. No compartas su contenido.

## 2b. Cifrar la contraseña (recomendado, en el servidor)
```
.venv\Scripts\python proteger_env.py
```
Cifra `DB_CONTRASENA` y `API_SECRETO` con DPAPI de Windows: en el `.env` quedan como
`DB_CONTRASENA_CIFRADA=dpapi:…`, que solo se puede descifrar en ese equipo.
- Contraseña nueva de SQL Server: `proteger_env.py --contrasena` (no se ve al escribir).
- Firma de sesiones nueva: `proteger_env.py --secreto` (cierra las sesiones abiertas).
- Si cambias de servidor, vuelve a ejecutarlo ahí con `--contrasena --secreto`.
Reinicia la API después.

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

## 5. Arrancar la API (en segundo plano)
| Archivo | Qué hace |
|---|---|
| `iniciar_api.bat` | Arranca la API sin ventana. Si ya está corriendo, no hace nada. |
| `detener_api.bat` | La detiene. |
| `inicio_automatico.bat` | (Como administrador) la arranca sola al encender el servidor. `inicio_automatico.bat quitar` lo desactiva. |

Todo lo que pasa queda en `logs\api.log`. Si algo falla y quieres verlo en pantalla:
`.venv\Scripts\python servicio.py --ventana` (se detiene con Ctrl + C).

Comprueba en el navegador: http://localhost:8000/api/salud → `{"ok": true, ...}`.
Documentación de rutas: http://localhost:8000/api/docs

## 6. Usar la app con la base real (en tu PC)
En la carpeta principal del proyecto crea `.env.local` con:
```
VITE_API_URL=http://localhost:8000
```
y arranca la app con `npm run dev`. El pie de página dirá **"datos guardados en SQL Server"**.
Sin ese archivo, la app sigue usando los datos de prueba del navegador.

## 7. Reporte en PDF
Cada visita cerrada se puede descargar en PDF (datos, checklist, fallas, fotos, firmas y encuesta) desde
**Historial**, **Calendario** o la pantalla del ingeniero. Lo genera la API: `GET /api/visitas/{id}/reporte.pdf`.
El ingeniero solo descarga los de sus visitas. Necesita `fpdf2` y `tzdata` (vienen en requirements.txt).

## 7b. Costos de la visita (v1.1)
Ejecuta una vez `db\visitas_aloha_v1.1_costos.sql` en Management Studio: agrega la columna `costos` (JSON) a
`itvisitas.Visita`. Sin ella la API funciona igual, pero los costos no se guardan (lo avisa en `logs\api.log`).

## 8. Fotos en Google Drive (opcional)
Las fotos se guardan en Drive con la misma estructura de carpetas: `PP/PP001/2026/12/2026-12-08_F0000001/antes_01.jpg`.
1. En Google Cloud crea una **cuenta de servicio**, activa la **Google Drive API** y descarga su llave JSON.
2. Guarda la llave en `api\credenciales\drive.json` (esa carpeta no se sube a GitHub).
3. En la unidad compartida, agrega el correo de la cuenta de servicio como **Administrador de contenido**.
4. En `.env`: `API_DRIVE_CREDENCIALES=` (ruta de la llave) y `API_DRIVE_CARPETA=` (ID de la carpeta).
5. `pip install -r requirements.txt`, luego `.venv\Scripts\python probar_drive.py` y reinicia la API.

Si Drive falla, la foto se queda en `evidencias` y la API la sube sola (al arrancar y cada 10 minutos).
`/api/salud` indica dónde se guardan las fotos.

## Pruebas automáticas (no necesitan la base)
```
python pruebas\prueba_api.py
python pruebas\prueba_visita.py
python pruebas\prueba_drive.py
python pruebas\prueba_reporte.py
```
