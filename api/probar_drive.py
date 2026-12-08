"""Comprueba que la API puede guardar fotos en Google Drive.

Uso (en la carpeta api):  .venv\\Scripts\\python probar_drive.py
Sube un archivo de prueba a la carpeta configurada, lo lee y lo borra.
"""
from __future__ import annotations

import sys
from pathlib import Path

import config
import drive

if not drive.ACTIVO:
    sys.exit("Drive no está configurado: agrega API_DRIVE_CREDENCIALES y API_DRIVE_CARPETA en .env")
if not Path(drive.CREDENCIALES).exists():
    sys.exit(f"No encontré la llave de la cuenta de servicio en: {drive.CREDENCIALES}")

try:
    raiz = drive._api().files().get(fileId=drive.CARPETA_RAIZ, fields="name, driveId",
                                     supportsAllDrives=True).execute()
except Exception as e:  # noqa: BLE001
    sys.exit("No pude abrir la carpeta de Drive. Revisa el ID en API_DRIVE_CARPETA y que la cuenta de servicio "
             f"sea miembro de la unidad compartida (Administrador de contenido).\nDetalle: {e}")

print(f"Carpeta: {raiz['name']}")
if not raiz.get("driveId"):
    print("Aviso: esta carpeta no está en una unidad compartida; la cuenta de servicio no tiene espacio propio.")

ruta = "_prueba_conexion/prueba.jpg"
fid = drive.subir(ruta, b"prueba IT Visitas")
assert drive.descargar(ruta) == b"prueba IT Visitas"
drive._api().files().delete(fileId=fid, supportsAllDrives=True).execute()
carpeta = drive._carpetas.get("_prueba_conexion")
if carpeta:
    drive._api().files().delete(fileId=carpeta, supportsAllDrives=True).execute()
print("Drive listo: subí, leí y borré un archivo de prueba.")
pendientes = sum(1 for f in config.CARPETA_EVIDENCIAS.rglob("*") if f.is_file()) if config.CARPETA_EVIDENCIAS.exists() else 0
print(f"Fotos en el servidor por subir: {pendientes} (la API las sube sola al arrancar).")
