"""Configuración de la API: se lee del archivo .env de esta carpeta (no se sube a GitHub)."""
from __future__ import annotations

import secrets
import sys
from pathlib import Path

CARPETA = Path(__file__).resolve().parent


def leer_env(ruta: Path = CARPETA / ".env") -> dict[str, str]:
    if not ruta.exists():
        sys.exit("No encontré .env. Copia plantilla-conexion.txt como .env y llena tus datos.")
    datos: dict[str, str] = {}
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, valor = linea.split("=", 1)
        datos[clave.strip()] = valor.strip().strip('"').strip("'")
    return datos


ENV = leer_env()
SI = ("si", "sí", "yes", "true", "1")


def cadena_conexion(pyodbc) -> str:
    drivers = pyodbc.drivers()
    driver = next((d for d in ("ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server") if d in drivers), None)
    if not driver:
        sys.exit("Falta el driver ODBC de SQL Server (winget install Microsoft.msodbcsql.18).")
    servidor = ENV["DB_SERVIDOR"].split(",")[0].strip()
    return (
        f"DRIVER={{{driver}}};SERVER={servidor},{ENV['DB_PUERTO']};DATABASE={ENV.get('DB_BASE', 'Aloha')};"
        f"UID={ENV['DB_USUARIO']};PWD={ENV['DB_CONTRASENA']};"
        f"Encrypt={'yes' if ENV.get('DB_CIFRAR', 'no').lower() in SI else 'no'};"
        f"TrustServerCertificate={'yes' if ENV.get('DB_CONFIAR_CERTIFICADO', 'si').lower() in SI else 'no'};"
        # Si el nombre del servidor tiene varias IP, las prueba todas a la vez y usa la que conteste primero.
        "MultiSubnetFailover=Yes;"
    )


# Firma de las sesiones. Si no está en .env, se genera una al arrancar (las sesiones se pierden al reiniciar).
SECRETO = ENV.get("API_SECRETO") or secrets.token_urlsafe(48)
SECRETO_TEMPORAL = "API_SECRETO" not in ENV

# Páginas que pueden usar la API.
ORIGENES = [o.strip() for o in ENV.get(
    "API_ORIGENES", "https://audiponch.github.io,http://localhost:5173,http://localhost:4173"
).split(",") if o.strip()]

# Carpeta de fotos de evidencia: MARCA/CODIGO/AAAA/MM/AAAA-MM-DD_FOLIO/antes_01.jpg
CARPETA_EVIDENCIAS = Path(ENV.get("API_EVIDENCIAS", str(CARPETA / "evidencias")))

HORAS_SESION = int(ENV.get("API_HORAS_SESION", "12"))
