"""
Prueba de conexión a SQL Server para IT Visitas.

SOLO LEE: no crea, modifica ni borra nada en la base.
Uso (dentro de la carpeta api):
    python probar_conexion.py
Lee los datos de conexión del archivo .env (ver plantilla-conexion.txt). Nunca imprime la contraseña.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

CARPETA = Path(__file__).resolve().parent


def leer_env(ruta: Path) -> dict[str, str]:
    """Lee un archivo .env sencillo (CLAVE=valor). Ignora comentarios y líneas vacías."""
    if not ruta.exists():
        sys.exit(f"No encontré {ruta.name}. Copia plantilla-conexion.txt como .env y llena tus datos.")
    datos: dict[str, str] = {}
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, valor = linea.split("=", 1)
        datos[clave.strip()] = valor.strip().strip('"').strip("'")
    return datos


def elegir_driver(pyodbc) -> str:
    disponibles = pyodbc.drivers()
    for preferido in ("ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server"):
        if preferido in disponibles:
            return preferido
    sys.exit(
        "No encontré el driver ODBC de SQL Server.\n"
        "Instálalo con:  winget install Microsoft.msodbcsql.18\n"
        f"Drivers encontrados: {', '.join(disponibles) or 'ninguno'}"
    )


def main() -> None:
    try:
        import pyodbc
    except ImportError:
        sys.exit("Falta pyodbc. Ejecuta:  pip install -r requirements.txt")

    env = leer_env(CARPETA / ".env")
    sys.path.insert(0, str(CARPETA))
    import protegido
    contrasena = protegido.leer(env, "DB_CONTRASENA")
    pwd = "{" + (contrasena or "").replace("}", "}}") + "}"  # admite ; o llaves en la contraseña
    faltan = [c for c in ("DB_SERVIDOR", "DB_PUERTO", "DB_BASE", "DB_USUARIO") if not env.get(c)] + ([] if contrasena else ["DB_CONTRASENA"])
    if faltan:
        sys.exit(f"Faltan datos en .env: {', '.join(faltan)}")

    driver = elegir_driver(pyodbc)
    si = ("si", "sí", "yes", "true", "1")
    confiar = "yes" if env.get("DB_CONFIAR_CERTIFICADO", "si").lower() in si else "no"
    cifrar = "yes" if env.get("DB_CIFRAR", "no").lower() in si else "no"
    # Solo el nombre del servidor: el puerto va aparte (evita "servidor,puerto,puerto").
    servidor = env["DB_SERVIDOR"].split(",")[0].strip()
    cadena = (
        f"DRIVER={{{driver}}};SERVER={servidor},{env['DB_PUERTO']};DATABASE={env['DB_BASE']};"
        f"UID={env['DB_USUARIO']};PWD={pwd};"
        f"Encrypt={cifrar};TrustServerCertificate={confiar};MultiSubnetFailover=Yes;"
    )

    print(f"Conectando a {servidor}:{env['DB_PUERTO']} / {env['DB_BASE']} como {env['DB_USUARIO']} ({driver})…")
    inicio = time.perf_counter()
    try:
        con = pyodbc.connect(cadena, timeout=15)
    except pyodbc.Error as e:
        print("\n❌ No se pudo conectar.")
        print(f"   Detalle: {e.args[-1] if e.args else e}")
        print("   Revisa: dirección y puerto, usuario y contraseña, y que tu red llegue al servidor")
        print("   (Test-NetConnection DIRECCION -Port PUERTO en PowerShell).")
        sys.exit(1)
    ms = (time.perf_counter() - inicio) * 1000
    print(f"✅ Conectado en {ms:.0f} ms.\n")

    cur = con.cursor()
    version = cur.execute("SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(40)), CAST(SERVERPROPERTY('Edition') AS nvarchar(80))").fetchone()
    base, usuario = cur.execute("SELECT DB_NAME(), SUSER_SNAME()").fetchone()
    print(f"SQL Server {version[0]} · {version[1]}")
    print(f"Base actual: {base} · Usuario: {usuario}\n")

    tablas = [r[0] for r in cur.execute(
        "SELECT t.name FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id "
        "WHERE s.name = N'itvisitas' ORDER BY t.name").fetchall()]
    esperadas = ["Bitacora", "Catalogo", "Sucursal", "Usuario", "Visita"]
    if not tablas:
        print("ℹ️  Aún no existen las tablas de la app (esquema itvisitas). Ejecuta el script de las 5 tablas.")
    else:
        print(f"Tablas de la app en itvisitas: {', '.join(tablas)}")
        faltantes = [t for t in esperadas if t not in tablas]
        print("✅ Están las 5 tablas." if not faltantes else f"⚠️  Faltan: {', '.join(faltantes)}")
        if "Sucursal" in tablas:
            try:
                n = cur.execute("SELECT COUNT(*) FROM itvisitas.Sucursal").fetchone()[0]
                print(f"✅ Lectura correcta: itvisitas.Sucursal tiene {n} registros.")
            except pyodbc.Error as e:
                print(f"⚠️  El usuario no puede leer itvisitas.Sucursal: {e.args[-1] if e.args else e}")
    con.close()
    print("\nPrueba terminada. No se modificó nada en la base.")


if __name__ == "__main__":
    main()
