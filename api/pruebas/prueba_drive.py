"""Prueba las fotos en Drive con un Drive simulado (no se conecta a Google)."""
import base64, os, pathlib, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "fake")); sys.path.insert(1, os.path.join(os.path.dirname(__file__), ".."))
import config
config.CARPETA_EVIDENCIAS = pathlib.Path(tempfile.mkdtemp())
import drive, repositorio as r


class Exec:
    def __init__(s, v): s.v = v
    def execute(s):
        if isinstance(s.v, Exception): raise s.v
        return s.v


class FakeFiles:
    def __init__(s): s.items, s.falla = {}, False  # id -> (padre, nombre, mime, datos)
    def list(s, q, **_):
        padre = q.split("'")[1]
        nombre = q.split("name = '")[1].split("' and")[0].replace("\\'", "'")
        carpeta = "!=" not in q.split("mimeType")[1][:4]
        f = [{"id": i} for i, (p, n, m, _) in s.items.items() if p == padre and n == nombre and (m == drive.CARPETA_MIME) == carpeta]
        return Exec({"files": f[:1]})
    def create(s, body, media_body=None, **_):
        if s.falla: return Exec(RuntimeError("sin internet"))
        i = f"id{len(s.items) + 1}"
        datos = media_body._fd.getvalue() if media_body else None
        s.items[i] = (body["parents"][0], body["name"], body.get("mimeType", "image/jpeg"), datos)
        return Exec({"id": i})
    def get_media(s, fileId, **_): return Exec(s.items[fileId][3])


class FakeServicio:
    def __init__(s): s.f = FakeFiles()
    def files(s): return s.f


falso = FakeServicio()
drive._servicio, drive.ACTIVO, drive.CARPETA_RAIZ = falso, True, "RAIZ"
foto = "data:image/jpeg;base64," + base64.b64encode(b"foto1").decode()

# 1. Se sube a Drive, con la estructura de carpetas, y no queda copia en el servidor.
ruta = r.guardar_foto("Pollo Pepe", "PP001", "2026-12-08", "F0000009", "antes", "01", foto)
assert ruta == "PP/PP001/2026/12/2026-12-08_F0000009/antes_01.jpg", ruta
assert not (config.CARPETA_EVIDENCIAS / ruta).exists()
assert sorted(n for _, n, m, _ in falso.f.items.values() if m == drive.CARPETA_MIME) == ["12", "2026", "2026-12-08_F0000009", "PP", "PP001"]
assert r.leer_foto(ruta) == foto

# 2. Mismo nombre: no sobrescribe, crea antes_01-2.
ruta2 = r.guardar_foto("Pollo Pepe", "PP001", "2026-12-08", "F0000009", "antes", "01", foto)
assert ruta2.endswith("antes_01-2.jpg"), ruta2

# 3. Drive falla: la foto se queda en el servidor y se sigue viendo.
falso.f.falla = True
ruta3 = r.guardar_foto("Pollo Pepe", "PP001", "2026-12-08", "F0000009", "despues", "01", foto)
assert (config.CARPETA_EVIDENCIAS / ruta3).exists() and r.leer_foto(ruta3) == foto
assert drive.subir_pendientes() == 0 and (config.CARPETA_EVIDENCIAS / ruta3).exists()

# 4. Vuelve Drive: se sube la pendiente, se borra del servidor y se limpian carpetas vacías.
falso.f.falla = False
assert drive.subir_pendientes() == 1
assert not any(config.CARPETA_EVIDENCIAS.iterdir())
assert r.leer_foto(ruta3) == foto

# 5. Rutas raras no salen de la carpeta.
assert r.leer_foto("../../.env") is None
print("fotos en Drive ok")
