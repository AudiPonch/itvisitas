"""Genera un PDF de ejemplo y revisa su contenido (no necesita la base)."""
import base64, io, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import reporte

PNG = "data:image/png;base64," + base64.b64encode(
    bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                  "1f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082")).decode()
v = {
    "folio": "F0000009", "estado": "Cerrada", "fechaProgramada": "2026-12-08", "horaProgramada": "16:30",
    "horaInicio": "2026-12-08T22:35:00Z", "horaFin": "2026-12-08T23:20:00Z", "revisarHora": False,
    "sucursal": {"codigo": "PP-014", "nombre": "Chapalita", "marca": "Pollo Pepe"},
    "tipo": "Correctivo", "ingeniero": "Ariel García", "coordinador": "Iván",
    "checklistNombres": [{"paso": "Revisar red", "cumplido": True}, {"paso": "Limpieza", "cumplido": False}],
    "fallas": [{"problema": "Red", "opciones": ["Switch"], "causa": "Cable", "solucion": "Cambio de cable → listo"},
               {"problema": "Hardware", "opciones": ["CPU"], "causa": "Polvo", "solucion": "Limpieza", "tiempoMin": 15}],
    "observaciones": "Sin novedad", "evidencias": [{"momento": "antes", "imagen": PNG}, {"momento": "despues", "imagen": "data:image/jpeg;base64,xx"}],
    "firmas": {"ingeniero": {"nombre": "Ariel", "puesto": "", "imagen": PNG}, "receptor": {"nombre": "María", "puesto": "Gerente", "imagen": PNG}},
    "encuesta": {"calificaciones": [5, 4, 5, 5, 4], "comentario": "¡Gracias!"},
    "costos": {"uber": 120.5, "servicio": 500, "productos": [{"id": 1, "nombre": "Fuente de poder", "costo": 650}]},
}
pdf = reporte.generar_pdf(v)
assert pdf.startswith(b"%PDF") and len(pdf) > 2000, len(pdf)
# Sin encuesta, sin fotos ni firmas: también sale.
assert reporte.generar_pdf({**v, "encuesta": None, "evidencias": [], "firmas": {}, "fallas": []}).startswith(b"%PDF")
assert reporte.duracion_min(v) == 45 and reporte.numero(reporte.promedio(v)) == "4.6"
assert reporte.hora("2026-12-08T22:35:00Z") == "16:35"   # hora de México
assert reporte.desglose(v["costos"]) == (1270.5, 104.0, 1374.5)   # IVA solo de la fuente ($650)
assert reporte.total_costos(v["costos"]) == 1374.5 and reporte.dinero(1374.5) == "$1,374.50"
assert reporte.desglose({"uber": 134.65, "servicio": 900, "productos": [{"nombre": "DVR", "costo": 1250}]}) == (2284.65, 200.0, 2484.65)
assert reporte.total_costos(None) == 0
# Sin costos capturados: el PDF sale con todo en $0.00
assert reporte.generar_pdf({**v, "costos": None}).startswith(b"%PDF")
print("reporte PDF ok")
