"""Contraseñas y sesiones. Solo biblioteca estándar de Python."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time

# --- Contraseñas ---------------------------------------------------------------
# Nuevas: scrypt (lento a propósito, resiste ataques por fuerza bruta).
# Del prototipo (respaldos de la app): SHA-256 con sal; se cambian a scrypt al entrar.
N, R, P = 2**14, 8, 1


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def cifrar_contrasena(contrasena: str) -> str:
    sal = secrets.token_bytes(16)
    h = hashlib.scrypt(contrasena.encode(), salt=sal, n=N, r=R, p=P, dklen=32)
    return f"scrypt${N}${R}${P}${_b64(sal)}${_b64(h)}"


def verificar_contrasena(contrasena: str, guardado: str, sal_prototipo: str | None) -> bool:
    if guardado.startswith("scrypt$"):
        _, n, r, p, sal, h = guardado.split("$")
        calc = hashlib.scrypt(contrasena.encode(), salt=_unb64(sal), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(calc, _unb64(h))
    if sal_prototipo is not None:
        calc = hashlib.sha256(f"{sal_prototipo}:{contrasena}".encode()).hexdigest()
        return hmac.compare_digest(calc, guardado)
    return False


def es_del_prototipo(guardado: str) -> bool:
    return not guardado.startswith("scrypt$")


# --- Sesiones (token firmado con HMAC) --------------------------------------------
def crear_token(usuario_id: int, rol: str, secreto: str, horas: int) -> str:
    datos = {"uid": usuario_id, "rol": rol, "exp": int(time.time()) + horas * 3600}
    cuerpo = _b64(json.dumps(datos, separators=(",", ":")).encode())
    firma = _b64(hmac.new(secreto.encode(), cuerpo.encode(), hashlib.sha256).digest())
    return f"{cuerpo}.{firma}"


def leer_token(token: str, secreto: str) -> dict | None:
    try:
        cuerpo, firma = token.split(".")
        esperada = _b64(hmac.new(secreto.encode(), cuerpo.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(firma, esperada):
            return None
        datos = json.loads(_unb64(cuerpo))
        return datos if datos.get("exp", 0) > time.time() else None
    except Exception:
        return None
