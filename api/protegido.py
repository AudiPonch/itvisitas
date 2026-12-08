"""Cifrado de contraseñas del .env con DPAPI de Windows.

El texto cifrado solo se puede descifrar en ESTE equipo (llave de la máquina): si alguien copia
el .env o lo ve en una captura, no le sirve en ningún otro lado. Funciona igual si la API corre
con tu usuario o como SYSTEM (arranque automático).

En el .env se guarda así:   DB_CONTRASENA_CIFRADA=dpapi:AQAAANCMnd8BFdER...
"""
from __future__ import annotations

import base64
import sys

PREFIJO = "dpapi:"
_LOCAL_MACHINE = 0x4  # CRYPTPROTECT_LOCAL_MACHINE: cualquier cuenta de este equipo puede descifrar
_SIN_INTERFAZ = 0x1   # CRYPTPROTECT_UI_FORBIDDEN
_ENTROPIA = b"IT Visitas API"  # dato extra: sin él tampoco se descifra


def _dpapi(proteger: bool, datos: bytes) -> bytes:
    if sys.platform != "win32":
        raise RuntimeError("El cifrado con DPAPI solo funciona en Windows.")
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    def blob(b: bytes) -> BLOB:
        buf = ctypes.create_string_buffer(b, len(b))
        return BLOB(len(b), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))

    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    entrada, entropia, salida = blob(datos), blob(_ENTROPIA), BLOB()
    fn = crypt32.CryptProtectData if proteger else crypt32.CryptUnprotectData
    banderas = _SIN_INTERFAZ | (_LOCAL_MACHINE if proteger else 0)
    descripcion = "IT Visitas" if proteger else None
    if not fn(ctypes.byref(entrada), descripcion, ctypes.byref(entropia), None, None, banderas, ctypes.byref(salida)):
        raise RuntimeError("Windows no pudo " + ("cifrar" if proteger else "descifrar") +
                           " el dato (¿se cifró en otro equipo?). Vuelve a cifrarlo en este servidor con proteger_env.py.")
    try:
        return ctypes.string_at(salida.pbData, salida.cbData)
    finally:
        kernel32.LocalFree(salida.pbData)


def cifrar(texto: str) -> str:
    return PREFIJO + base64.b64encode(_dpapi(True, texto.encode("utf-8"))).decode("ascii")


def descifrar(valor: str) -> str:
    if not valor.startswith(PREFIJO):
        raise ValueError("El valor no está cifrado con proteger_env.py.")
    return _dpapi(False, base64.b64decode(valor[len(PREFIJO):])).decode("utf-8")


def leer(env: dict[str, str], nombre: str) -> str | None:
    """Valor de NOMBRE_CIFRADA (descifrado) o, si no existe, de NOMBRE en texto (compatibilidad)."""
    cifrado = env.get(f"{nombre}_CIFRADA")
    if cifrado:
        return descifrar(cifrado)
    return env.get(nombre) or None
