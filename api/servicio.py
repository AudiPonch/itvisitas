"""Arranca la API sin ventana (con pythonw) y guarda todo lo que pasa en logs\\api.log.

Lo usan iniciar_api.bat y la tarea de inicio automático. Para verla en una ventana
(útil si algo falla) usa: .venv\\Scripts\\python servicio.py --ventana
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

CARPETA = Path(__file__).resolve().parent
LOGS = CARPETA / "logs"
ARCHIVO_LOG = LOGS / "api.log"
ARCHIVO_PID = LOGS / "api.pid"
LIMITE_LOG = 5 * 1024 * 1024  # al pasar de 5 MB se guarda como api.log.1 y empieza uno nuevo


def preparar_log() -> None:
    LOGS.mkdir(exist_ok=True)
    if ARCHIVO_LOG.exists() and ARCHIVO_LOG.stat().st_size > LIMITE_LOG:
        anterior = ARCHIVO_LOG.with_suffix(".log.1")
        anterior.unlink(missing_ok=True)
        ARCHIVO_LOG.rename(anterior)
    # pythonw no tiene consola: sin esto, cualquier print o mensaje de uvicorn detendría la API.
    salida = open(ARCHIVO_LOG, "a", encoding="utf-8", buffering=1)
    sys.stdout = salida
    sys.stderr = salida


def main() -> None:
    os.chdir(CARPETA)
    sys.path.insert(0, str(CARPETA))
    if "--ventana" not in sys.argv:
        preparar_log()
    LOGS.mkdir(exist_ok=True)
    ARCHIVO_PID.write_text(str(os.getpid()), encoding="ascii")

    import uvicorn
    import config  # lee .env; si falta, se detiene con un mensaje en el log

    host = config.ENV.get("API_HOST", "127.0.0.1")
    puerto = int(config.ENV.get("API_PUERTO", "8000"))
    print(f"API de IT Visitas escuchando en http://{host}:{puerto}", flush=True)
    try:
        uvicorn.run("main:app", host=host, port=puerto, proxy_headers=True, forwarded_allow_ips="127.0.0.1")
    finally:
        ARCHIVO_PID.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # sin consola, el único rastro del error es el log
        import traceback
        LOGS.mkdir(exist_ok=True)
        with open(ARCHIVO_LOG, "a", encoding="utf-8") as f:
            traceback.print_exc(file=f)
        raise
