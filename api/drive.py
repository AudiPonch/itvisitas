"""Fotos de evidencia en Google Drive (unidad compartida de Workspace).

Se activa con dos líneas en .env:
    API_DRIVE_CREDENCIALES=C:\\TI\\AppMovilTI\\api\\credenciales\\drive.json   (llave de la cuenta de servicio)
    API_DRIVE_CARPETA=<ID de la carpeta de Drive donde van las evidencias>

En Drive se usa la misma estructura que en disco: MARCA/CODIGO/AAAA/MM/AAAA-MM-DD_FOLIO/antes_01.jpg,
así la base guarda la misma ruta esté la foto en el servidor o en Drive.
"""
from __future__ import annotations

import io
import threading
import time
from pathlib import PurePosixPath

import config

CREDENCIALES = config.ENV.get("API_DRIVE_CREDENCIALES", "").strip()
CARPETA_RAIZ = config.ENV.get("API_DRIVE_CARPETA", "").strip()
ACTIVO = bool(CREDENCIALES and CARPETA_RAIZ)
CARPETA_MIME = "application/vnd.google-apps.folder"

_candado = threading.RLock()  # el cliente de Google no es seguro entre hilos
_servicio = None
_carpetas: dict[str, str] = {}  # "PP/PP001/2026" -> id
_archivos: dict[str, str] = {}  # "PP/.../antes_01.jpg" -> id


def _api():
    global _servicio
    if _servicio is None:
        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        cred = service_account.Credentials.from_service_account_file(
            CREDENCIALES, scopes=["https://www.googleapis.com/auth/drive"])
        _servicio = build("drive", "v3", credentials=cred, cache_discovery=False)
    return _servicio


def _q(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("'", "\\'")


def _buscar(padre: str, nombre: str, carpeta: bool) -> str | None:
    tipo = f"mimeType = '{CARPETA_MIME}'" if carpeta else f"mimeType != '{CARPETA_MIME}'"
    r = _api().files().list(
        q=f"'{padre}' in parents and name = '{_q(nombre)}' and {tipo} and trashed = false",
        fields="files(id)", pageSize=1, corpora="allDrives",
        supportsAllDrives=True, includeItemsFromAllDrives=True).execute()
    f = r.get("files", [])
    return f[0]["id"] if f else None


def _carpeta(partes: tuple[str, ...], crear: bool) -> str | None:
    """ID de la carpeta MARCA/CODIGO/... (la crea si falta y crear=True)."""
    padre, camino = CARPETA_RAIZ, ""
    for parte in partes:
        camino = f"{camino}/{parte}" if camino else parte
        if camino in _carpetas:
            padre = _carpetas[camino]
            continue
        hallada = _buscar(padre, parte, carpeta=True)
        if not hallada:
            if not crear:
                return None
            hallada = _api().files().create(
                body={"name": parte, "mimeType": CARPETA_MIME, "parents": [padre]},
                fields="id", supportsAllDrives=True).execute()["id"]
        _carpetas[camino] = padre = hallada
    return padre


def _id_archivo(ruta: str) -> str | None:
    if ruta in _archivos:
        return _archivos[ruta]
    p = PurePosixPath(ruta)
    carpeta = _carpeta(p.parent.parts, crear=False)
    hallado = _buscar(carpeta, p.name, carpeta=False) if carpeta else None
    if hallado:
        _archivos[ruta] = hallado
    return hallado


def existe(ruta: str) -> bool:
    with _candado:
        return _id_archivo(ruta) is not None


def subir(ruta: str, datos: bytes) -> str:
    """Sube la foto a Drive con su ruta. Si ya existe con ese nombre, no la duplica."""
    from googleapiclient.http import MediaIoBaseUpload

    with _candado:
        ya = _id_archivo(ruta)
        if ya:
            return ya
        p = PurePosixPath(ruta)
        carpeta = _carpeta(p.parent.parts, crear=True)
        tipo = "image/png" if p.suffix == ".png" else "image/jpeg"
        media = MediaIoBaseUpload(io.BytesIO(datos), mimetype=tipo, resumable=False)
        nuevo = _api().files().create(body={"name": p.name, "parents": [carpeta]}, media_body=media,
                                      fields="id", supportsAllDrives=True).execute()["id"]
        _archivos[ruta] = nuevo
        return nuevo


def descargar(ruta: str) -> bytes | None:
    with _candado:
        fid = _id_archivo(ruta)
        if not fid:
            return None
        return _api().files().get_media(fileId=fid, supportsAllDrives=True).execute()


def subir_pendientes() -> int:
    """Sube a Drive las fotos que siguen en el servidor y borra la copia local. Devuelve cuántas subió."""
    raiz = config.CARPETA_EVIDENCIAS
    if not ACTIVO or not raiz.exists():
        return 0
    subidas = 0
    for archivo in sorted(raiz.rglob("*")):
        if not archivo.is_file() or archivo.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        ruta = archivo.relative_to(raiz).as_posix()
        try:
            subir(ruta, archivo.read_bytes())
            archivo.unlink()
            subidas += 1
        except Exception as e:  # noqa: BLE001 - se reintenta en la siguiente vuelta
            print(f"Drive: no se pudo subir {ruta}: {e}", flush=True)
            break
    for carpeta in sorted((c for c in raiz.rglob("*") if c.is_dir()), key=lambda c: len(c.parts), reverse=True):
        try:
            carpeta.rmdir()  # solo borra carpetas vacías
        except OSError:
            pass
    if subidas:
        print(f"Drive: {subidas} foto(s) subidas.", flush=True)
    return subidas


def iniciar_sincronizacion(minutos: int = 10) -> None:
    """Hilo que sube las fotos pendientes al arrancar y luego cada N minutos."""
    if not ACTIVO:
        return

    def ciclo():
        while True:
            try:
                subir_pendientes()
            except Exception as e:  # noqa: BLE001
                print(f"Drive: error al sincronizar: {e}", flush=True)
            time.sleep(minutos * 60)

    threading.Thread(target=ciclo, name="drive-sync", daemon=True).start()
