import hashlib, sys
import os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), "fake")); sys.path.insert(1, os.path.join(os.path.dirname(__file__), ".."))
import seguridad as seg
# 1) Contraseñas del prototipo (app en JS: sha256("sal:contraseña"))
assert hashlib.sha256(b"demo:Demo1234").hexdigest() == "1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d"
assert seg.verificar_contrasena("Demo1234", "1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d", "demo")
assert not seg.verificar_contrasena("otra", "1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d", "demo")
c = seg.cifrar_contrasena("Nueva#2026"); assert seg.verificar_contrasena("Nueva#2026", c, None) and not seg.verificar_contrasena("x", c, None)
# 2) Sesiones
t = seg.crear_token(7, "Ingeniero", "s", 1); assert seg.leer_token(t, "s")["uid"] == 7
assert seg.leer_token(t, "otro") is None and seg.leer_token(t[:-2] + "xx", "s") is None
assert seg.leer_token(seg.crear_token(7, "Ingeniero", "s", -1), "s") is None
print("seguridad ok")

# 3) Rutas con una base falsa en memoria
from contextlib import contextmanager
import repositorio as r
USUARIOS = {
  "admin@x.com": {"id": 1, "nombre": "Admin", "correo": "admin@x.com", "rol": "Administrador", "activo": True, "debe_cambiar_contrasena": False, "contrasena_hash": "1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d", "contrasena_sal": "demo"},
  "luis@x.com": {"id": 7, "nombre": "Luis", "correo": "luis@x.com", "rol": "Ingeniero", "activo": True, "debe_cambiar_contrasena": False, "contrasena_hash": seg.cifrar_contrasena("Luis1234"), "contrasena_sal": None},
}
VISITAS = {5: {"id": 5, "ingeniero_id": 8, "bloqueada": False}, 6: {"id": 6, "ingeniero_id": 7, "bloqueada": True}}
llamadas = []
SUCURSAL_ACTIVA = {"valor": 1}
class CurFalso:
    def execute(self, sql, *a): return self
    def fetchone(self): return (SUCURSAL_ACTIVA["valor"],)
@contextmanager
def conexion(): yield CurFalso()
r.conexion = conexion
r.usuario_por_correo = lambda cur, c: USUARIOS.get(c.strip().lower())
r.usuario_por_id = lambda cur, i: next((u for u in USUARIOS.values() if u["id"] == i), None)
r.guardar_contrasena = lambda cur, uid, h, d: llamadas.append(("rehash", uid, h[:7]))
r.listar_visitas = lambda cur, ing: [{"filtro": ing}]
r._fila_visita = lambda cur, vid: VISITAS.get(vid)
r.obtener_visita = lambda cur, vid: {"id": vid}
r.guardar_visita = lambda cur, v, f: llamadas.append(("guardar", v["id"]))
r.bitacora = lambda *a: llamadas.append(("bitacora", a[2], a[4]))
r.listar_bitacora = lambda cur: []
r.crear_visita = lambda cur, d, a: {"id": 9, "folio": "F0000009"}
from fastapi.testclient import TestClient
import main
cli = TestClient(main.app)
def entrar(c, p):
    res = cli.post("/api/sesion", json={"correo": c, "contrasena": p}); return res
assert entrar("admin@x.com", "mal").status_code == 401
ra = entrar("ADMIN@x.com ", "Demo1234"); assert ra.status_code == 200, ra.text
assert ("rehash", 1, "scrypt$") in llamadas  # contraseña del prototipo pasa a scrypt
A = {"Authorization": "Bearer " + ra.json()["token"]}
L = {"Authorization": "Bearer " + entrar("luis@x.com", "Luis1234").json()["token"]}
assert cli.get("/api/visitas").status_code == 401
assert cli.get("/api/visitas", headers=L).json() == [{"filtro": 7}]   # ingeniero: solo las suyas
assert cli.get("/api/visitas", headers=A).json() == [{"filtro": None}]
assert cli.get("/api/visitas/5", headers=L).status_code == 403        # de otro ingeniero
NUEVA = {"sucursalId": 3, "tipoVisitaId": 1, "fechaProgramada": "2099-01-15", "horaProgramada": "10:00"}
assert cli.post("/api/visitas", headers=L, json={**NUEVA, "ingenieroId": 8}).status_code == 403   # ingeniero: no a otro
res = cli.post("/api/visitas", headers=L, json={**NUEVA, "ingenieroId": 7})                         # ingeniero: a sí mismo
assert res.status_code == 200 and res.json()["folio"] == "F0000009", res.text
assert cli.post("/api/visitas", headers=A, json={**NUEVA, "ingenieroId": 8}).json()["folio"] == "F0000009"
assert cli.post("/api/visitas", headers=A, json={**NUEVA, "ingenieroId": 8, "fechaProgramada": "2020-01-01"}).status_code == 400  # ya pasó
SUCURSAL_ACTIVA["valor"] = 0
assert cli.post("/api/visitas", headers=A, json={**NUEVA, "ingenieroId": 8}).status_code == 400   # sucursal de baja
SUCURSAL_ACTIVA["valor"] = 1
assert cli.put("/api/visitas/6", headers=L, json={"visita": {}, "accion": "cierre", "detalle": "x"}).status_code == 409  # bloqueada
VISITAS[6]["bloqueada"] = False
assert cli.put("/api/visitas/6", headers=L, json={"visita": {}, "accion": "baja", "detalle": "x"}).status_code == 403
assert cli.put("/api/visitas/6", headers=L, json={"visita": {}, "accion": "inicio", "detalle": "Inicio"}).status_code == 200
assert ("bitacora", 6, "inicio") in llamadas
assert cli.get("/api/bitacora", headers=L).status_code == 403
assert cli.get("/api/respaldo/usuarios", headers=L).status_code == 403
pre = cli.options("/api/visitas", headers={"Origin": "https://audiponch.github.io", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
assert pre.headers.get("access-control-allow-origin") == "https://audiponch.github.io", pre.headers
assert pre.headers.get("access-control-allow-private-network") == "true"
pre2 = cli.options("/api/visitas", headers={"Origin": "https://malo.com", "Access-Control-Request-Method": "GET"})
assert pre2.headers.get("access-control-allow-origin") is None
print("rutas ok")

# 4) Fotos: se guardan con la estructura acordada y no salen de la carpeta
import config, base64, tempfile, pathlib
config.CARPETA_EVIDENCIAS = pathlib.Path(tempfile.mkdtemp())
png = "data:image/png;base64," + base64.b64encode(b"\x89PNG fake").decode()
ruta = r.guardar_foto("Pollo Pepe", "PP-001", "2026-12-03", "F0000006", "antes", "01", png)
assert ruta == "PP/PP-001/2026/12/2026-12-03_F0000006/antes_01.png", ruta
assert r.guardar_foto("Pollo Pepe", "PP-001", "2026-12-03", "F0000006", "antes", "01", png).endswith("antes_01-2.png")
assert r.leer_foto(ruta).startswith("data:image/png;base64,")
assert r.leer_foto("../../etc/passwd") is None
print("fotos ok")

# 5) PDF del reporte: solo visitas cerradas, y el ingeniero solo las suyas.
import reporte
r.visita_para_reporte = lambda cur, vid: {"folio": f"F{vid:07d}", "estado": VISITAS[vid].get("estado", "Cerrada")}
reporte.generar_pdf = lambda v: b"%PDF-1.4 prueba"
VISITAS[6]["estado"] = "Cerrada"
res = cli.get("/api/visitas/6/reporte.pdf", headers=L)
assert res.status_code == 200 and res.content.startswith(b"%PDF"), res.status_code
assert res.headers["content-type"] == "application/pdf" and "Reporte_F0000006.pdf" in res.headers["content-disposition"]
VISITAS[6]["estado"] = "En curso"
assert cli.get("/api/visitas/6/reporte.pdf", headers=L).status_code == 409
assert cli.get("/api/visitas/5/reporte.pdf", headers=L).status_code == 403   # visita de otro ingeniero
assert cli.get("/api/visitas/6/reporte.pdf").status_code == 401              # sin sesión
print("descarga del PDF ok")

# 6) Eliminar visitas: solo Administrador.
r.eliminar_visitas = lambda cur, ids, a: {"eliminadas": len(ids), "folios": [], "folioLiberado": True, "siguienteFolio": "F0000005"}
assert cli.post("/api/visitas/eliminar", headers=L, json=[6]).status_code == 403
assert cli.post("/api/visitas/eliminar", json=[6]).status_code == 401
res = cli.post("/api/visitas/eliminar", headers=A, json=[6, 7])
assert res.status_code == 200 and res.json()["eliminadas"] == 2, res.text
print("eliminar visitas ok")
