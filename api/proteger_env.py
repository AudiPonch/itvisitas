"""Cifra la contraseña de SQL Server y la firma de sesiones dentro de .env (solo Windows).

Uso, en la carpeta api del SERVIDOR:
    .venv\\Scripts\\python proteger_env.py               cifra lo que esté en texto (DB_CONTRASENA, API_SECRETO)
    .venv\\Scripts\\python proteger_env.py --contrasena  pide la contraseña NUEVA de SQL Server (no se ve al escribir)
    .venv\\Scripts\\python proteger_env.py --secreto     genera una firma de sesiones nueva (cierra las sesiones abiertas)

Después reinicia la API. Lo cifrado solo funciona en el equipo donde se cifró: si cambias de
servidor, vuelve a ejecutarlo ahí con --contrasena y --secreto.
"""
from __future__ import annotations

import argparse
import getpass
import secrets
import sys
from pathlib import Path

import protegido

RUTA = Path(__file__).resolve().parent / ".env"
CIFRABLES = ("DB_CONTRASENA", "API_SECRETO")


def main() -> None:
    p = argparse.ArgumentParser(description="Cifra los datos sensibles del .env con DPAPI de Windows.")
    p.add_argument("--contrasena", action="store_true", help="capturar una contraseña nueva de SQL Server")
    p.add_argument("--secreto", action="store_true", help="generar una firma de sesiones nueva")
    a = p.parse_args()

    if not RUTA.exists():
        sys.exit("No encontré .env en esta carpeta.")
    lineas = RUTA.read_text(encoding="utf-8").splitlines()
    nuevos: dict[str, str] = {}

    if a.contrasena:
        clave = getpass.getpass("Contraseña nueva de SQL Server (no se verá al escribir): ")
        if not clave or clave != getpass.getpass("Repítela: "):
            sys.exit("Las contraseñas no coinciden o están vacías. No se cambió nada.")
        nuevos["DB_CONTRASENA"] = clave
    if a.secreto:
        nuevos["API_SECRETO"] = secrets.token_urlsafe(48)

    # Lo que siga en texto en el .env también se cifra.
    for linea in lineas:
        clave, _, valor = linea.partition("=")
        clave = clave.strip()
        if clave in CIFRABLES and clave not in nuevos and valor.strip():
            nuevos[clave] = valor.strip().strip('"').strip("'")

    if not nuevos:
        print("No hay nada en texto que cifrar: el .env ya está protegido.")
        return

    cifrados = {k: protegido.cifrar(v) for k, v in nuevos.items()}
    assert all(protegido.descifrar(c) == nuevos[k] for k, c in cifrados.items())  # comprobación antes de escribir

    quitar = set(cifrados) | {f"{k}_CIFRADA" for k in cifrados}
    resultado = [l for l in lineas if l.partition("=")[0].strip() not in quitar]
    resultado += [f"{k}_CIFRADA={v}" for k, v in cifrados.items()]
    RUTA.write_text("\n".join(resultado) + "\n", encoding="utf-8")

    for k in cifrados:
        print(f"✓ {k} quedó cifrado (línea {k}_CIFRADA); el texto original se borró del .env.")
    print("Reinicia la API para que tome los cambios.")


if __name__ == "__main__":
    main()
