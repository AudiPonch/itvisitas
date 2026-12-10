import sys, json, tempfile, pathlib, base64
import os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), "fake")); sys.path.insert(1, os.path.join(os.path.dirname(__file__), ".."))
import repositorio as r, config
config.CARPETA_EVIDENCIAS = pathlib.Path(tempfile.mkdtemp())
fila = {"id": 6, "folio": "F0000006", "sucursal_id": 1, "ingeniero_id": 7, "coordinador_id": 1, "tipo_visita": "Correctivo",
        "fecha": "2026-12-03", "hora": "09:00", "estado": "En curso", "motivo": None,
        "hora_inicio": "2026-12-03T15:01:02Z", "hora_fin": None, "hs_inicio": "2026-12-03T09:01:03-06:00", "hs_fin": None,
        "revisar_hora": False, "bloqueada": False, "observaciones": None,
        "checklist": json.dumps([{"pasoId": 12, "paso": "Limpieza", "cumplido": True}]),
        "fallas": json.dumps([{"problema": "Hardware", "opciones": ["CPU", "Monitor"], "causa": "Desgaste", "solucion": "x", "tiempoMin": 5}]),
        "evidencias": None, "firmas": None, "encuesta": None, "sucursal_codigo": "PP-001", "sucursal_marca": "Pollo Pepe"}
v = r._visita(fila, con_fotos=True)
assert v["tipoVisitaId"] == 2 and v["checklist"] == {"12": True} and v["horaInicio"] == "2026-12-03T15:01:02Z" and "motivo" not in v
assert v["fallas"][0]["opciones"] == ["CPU", "Monitor"]
class Cur:
    def __init__(s): s.sql = []
    def execute(s, sql, *a):
        s.sql.append((sql, a)); return s
    def fetchall(s): return [(12, "Limpieza de equipos POS"), (13, "Prueba de red")]
    def fetchone(s): return (8,)  # COL_LENGTH: la columna costos existe
cur = Cur()
png = "data:image/jpeg;base64," + base64.b64encode(b"jpg").decode()
v["checklist"] = {"12": True, "13": False}
v["evidencias"] = [{"id": 1, "momento": "antes", "imagen": png, "tomadaEn": "t"}, {"id": 2, "momento": "antes", "imagen": png, "tomadaEn": "t"},
                   {"id": 3, "momento": "despues", "imagen": "", "ruta": "PP/PP-001/2026/12/2026-12-03_F0000006/despues_01.jpg", "tomadaEn": "t"}]
v["costos"] = {"uber": 100, "servicio": 0, "productos": []}
r.guardar_visita(cur, v, fila)
sql, args = [x for x in cur.sql if "estado=?" in x[0]][-1]
assert cur.sql[-1][0].startswith("UPDATE itvisitas.Visita SET costos=?") and json.loads(cur.sql[-1][1][0])["uber"] == 100
assert "UPDATE itvisitas.Visita" in sql and args[-1] == 6
chk, fallas, evid = json.loads(args[14]), json.loads(args[15]), json.loads(args[16])
assert chk == [{"pasoId": 12, "paso": "Limpieza de equipos POS", "cumplido": True}, {"pasoId": 13, "paso": "Prueba de red", "cumplido": False}], chk
assert [e["ruta"] for e in evid] == ["PP/PP-001/2026/12/2026-12-03_F0000006/antes_01.jpg", "PP/PP-001/2026/12/2026-12-03_F0000006/antes_02.jpg", "PP/PP-001/2026/12/2026-12-03_F0000006/despues_01.jpg"], evid
assert all("imagen" not in e for e in evid)  # la foto no va a la base, solo su ruta
assert args[2] == "Correctivo" and args[7] == "2026-12-03T15:01:02Z" and args[6] is None
print("conversión de visitas ok")

# Costos: se validan y normalizan
import repositorio as r2, json as js
assert r2._costos(None) is None and r2._costos({"uber": 0, "servicio": 0, "productos": []}) is None
c = js.loads(r2._costos({"uber": "120.456", "servicio": 500, "productos": [{"id": 1, "nombre": " Fuente ", "costo": "650"}, {"nombre": "", "costo": 5}]}))
assert c == {"uber": 120.46, "servicio": 500.0, "productos": [{"id": 1, "nombre": "Fuente", "costo": 650.0}]}, c
for malo in ({"uber": -1}, {"uber": "abc"}):
    try:
        r2._costos(malo); raise SystemExit("debió rechazar")
    except r2.ErrorNegocio:
        pass
print("costos ok")

# Sin columna costos: no se pierden en silencio; y en cuanto se crea la columna, se detecta sin reiniciar la API.
class CurSin(Cur):
    def fetchone(s): return (None,)
r._TIENE_COSTOS = None
vv = {**r._visita(fila, con_fotos=True), "id": 6, "costos": {"uber": 100, "servicio": 0, "productos": []}}
try:
    r.guardar_visita(CurSin(), vv, fila); raise SystemExit("debió avisar que falta la columna")
except r.ErrorNegocio as e:
    assert "visitas_aloha_v1.1_costos.sql" in str(e)
r.guardar_visita(CurSin(), {**vv, "costos": None}, fila)  # sin costos guarda normal
assert r._hay_costos(Cur()) is True
print("prueba_visita (columna costos): ok")

# Eliminar visitas de prueba: borra visita y su bitácora, regresa el contador y quita las fotos del servidor.
foto = config.CARPETA_EVIDENCIAS / "PP/PP-001/2026/12/2026-12-10_F0000009/antes_01.jpg"
foto.parent.mkdir(parents=True, exist_ok=True); foto.write_bytes(b"x")
class CurBorrar:
    def __init__(s, permiso=True): s.sql = []; s.permiso = permiso; s._f = None
    def execute(s, q, *a):
        s.sql.append((q, a))
        if q.startswith("DBCC") and not s.permiso: raise RuntimeError("sin permiso")
        if q.startswith("SELECT id, folio"):
            s._f = [(9, "F0000009", json.dumps([{"momento": "antes", "ruta": "PP/PP-001/2026/12/2026-12-10_F0000009/antes_01.jpg"}])), (8, "F0000008", None)]
        elif q.startswith("SELECT ISNULL(MAX(id)"):
            s._f = [(7,)]
        return s
    def fetchall(s): return s._f
    def fetchone(s): return s._f[0]
c = CurBorrar()
res = r.eliminar_visitas(c, [9, 8, 8, "x"], actor=1)
assert res == {"eliminadas": 2, "folios": ["F0000009", "F0000008"], "folioLiberado": True, "siguienteFolio": "F0000008"}, res
q = [x[0] for x in c.sql]
assert any(x.startswith("DELETE FROM itvisitas.Bitacora") for x in q) and any(x.startswith("DELETE FROM itvisitas.Visita") for x in q)
assert any("RESEED, 7" in x for x in q) and not foto.exists() and not foto.parent.exists()
assert c.sql[-1][1][4].startswith("Eliminadas 2 visitas: F0000009, F0000008")
res = r.eliminar_visitas(CurBorrar(permiso=False), [9], actor=1)
assert res["folioLiberado"] is False and res["siguienteFolio"] is None
try:
    r.eliminar_visitas(CurBorrar(), [], actor=1); raise SystemExit("debió pedir visitas")
except r.ErrorNegocio:
    pass
print("prueba_visita (eliminar visitas): ok")
