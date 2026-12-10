"""Reporte en PDF (fpdf2) de una visita cerrada, para descargar desde la app.

Recibe la visita ya armada (repositorio.visita_para_reporte) y no toca la base de datos.
"""
from __future__ import annotations

import base64
import io
from datetime import datetime, timedelta, timezone
from pathlib import Path

PREGUNTAS = [  # mismas preguntas que la app (src/data/catalogos.ts)
    "¿El problema quedó resuelto?",
    "Puntualidad del ingeniero",
    "Trato y comunicación",
    "Limpieza del área al terminar",
    "Satisfacción general",
]
LOGO = Path(__file__).resolve().parent / "recursos" / "logo.png"
ROJO, AMARILLO, GRIS, TINTA = (227, 6, 19), (255, 203, 0), (110, 110, 110), (25, 25, 25)

try:
    from zoneinfo import ZoneInfo
    _MX = ZoneInfo("America/Mexico_City")
except Exception:  # noqa: BLE001 - Windows sin el paquete tzdata
    _MX = timezone(timedelta(hours=-6))


# ------------------------------- utilidades -------------------------------
def _local(iso: str | None) -> datetime | None:
    if not iso:
        return None
    d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(_MX)


def hora(iso: str | None) -> str:
    d = _local(iso)
    return d.strftime("%H:%M") if d else "—"


def fecha_larga(yyyy_mm_dd: str) -> str:
    meses = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
    a, m, d = (int(x) for x in yyyy_mm_dd[:10].split("-"))
    return f"{d} de {meses[m - 1]} de {a}"


def duracion_min(v: dict) -> int | None:
    i, f = _local(v.get("horaInicio")), _local(v.get("horaFin"))
    return round((f - i).total_seconds() / 60) if i and f else None


def promedio(v: dict) -> float | None:
    c = [x for x in (v.get("encuesta") or {}).get("calificaciones", []) if isinstance(x, (int, float)) and x > 0]
    return sum(c) / len(c) if c else None


def numero(n: float | None) -> str:
    if n is None:
        return "—"
    r = round(n, 1)
    return str(int(r)) if r == int(r) else f"{r:.1f}"


IVA = 0.16  # México; solo se agrega a los productos (Uber y servicio van tal cual)


def subtotal_costos(c: dict | None) -> float:
    c = c or {}
    return round((c.get("uber") or 0) + (c.get("servicio") or 0) + sum(p.get("costo") or 0 for p in c.get("productos") or []), 2)


def desglose(c: dict | None) -> tuple[float, float, float]:
    """(subtotal, IVA 16 % de los productos, total)"""
    s = subtotal_costos(c)
    productos = round(sum(p.get("costo") or 0 for p in (c or {}).get("productos") or []), 2)
    iva = round(productos * IVA + 1e-9, 2)
    return s, iva, round(s + iva, 2)


def total_costos(c: dict | None) -> float:
    return desglose(c)[2]


def dinero(n: float) -> str:
    return f"${n:,.2f}"


def _bytes_imagen(data_url: str | None) -> bytes | None:
    if not data_url or not data_url.startswith("data:") or "," not in data_url:
        return None
    try:
        return base64.b64decode(data_url.split(",", 1)[1])
    except ValueError:
        return None


# Fuente estándar del PDF (Helvetica): acentos y ñ sí; flechas y emojis no.
_REEMPLAZOS = {"→": "->", "–": "-", "—": "-", "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...", "✓": "Sí", "✔": "Sí", "✗": "No"}


def _t(texto) -> str:
    s = "" if texto is None else str(texto)
    for a, b in _REEMPLAZOS.items():
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


# ---------------------------------- PDF ----------------------------------
def generar_pdf(v: dict) -> bytes:
    """v: visita con extras: sucursal{codigo,nombre,marca}, ingeniero, coordinador, tipo, checklistNombres[{paso,cumplido}]."""
    from fpdf import FPDF

    class PDF(FPDF):
        def header(self):
            self.set_fill_color(*AMARILLO)
            self.rect(0, 0, self.w, 24, "F")
            self.set_fill_color(*ROJO)
            self.rect(0, 24, self.w, 1.2, "F")
            if LOGO.exists():
                self.image(str(LOGO), x=10, y=3, h=18)
            self.set_xy(50, 6)
            self.set_text_color(*TINTA)
            self.set_font("Helvetica", "B", 15)
            self.cell(0, 7, _t("Reporte de visita a sucursal"), align="R", new_x="LMARGIN", new_y="NEXT")
            self.set_x(50)
            self.set_font("Helvetica", "", 10)
            self.cell(0, 6, _t(f"Folio {v['folio']} · {v['sucursal']['codigo']} {v['sucursal']['nombre']}"), align="R")
            self.set_y(32)

        def footer(self):
            self.set_y(-12)
            self.set_font("Helvetica", "", 8)
            self.set_text_color(*GRIS)
            self.cell(0, 5, _t(f"IT Visitas · Grupo Pollo Pepe · Folio {v['folio']} · Página {self.page_no()} de {{nb}}"), align="C")

    pdf = PDF(format="Letter")
    pdf.set_auto_page_break(True, margin=16)
    pdf.set_margins(14, 14, 14)
    pdf.alias_nb_pages()
    pdf.add_page()
    ancho = pdf.w - pdf.l_margin - pdf.r_margin

    def titulo(texto: str, espacio: float = 40):
        """espacio: mm que necesita la sección para no quedar partida al final de la página."""
        if pdf.get_y() > pdf.h - 16 - espacio:
            pdf.add_page()
        pdf.ln(3)
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(*ROJO)
        pdf.cell(0, 7, _t(texto), new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(230, 230, 230)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(2)
        pdf.set_text_color(*TINTA)

    def par(etiqueta: str, valor: str, w_et: float = 42):
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(w_et, 6, _t(etiqueta))
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(ancho - w_et, 6, _t(valor), new_x="LMARGIN", new_y="NEXT")

    # --- Datos generales
    titulo("Datos de la visita")
    dur = duracion_min(v)
    par("Sucursal", f"{v['sucursal']['codigo']} · {v['sucursal']['nombre']} ({v['sucursal']['marca']})")
    par("Tipo de visita", v.get("tipo", ""))
    par("Ingeniero", v.get("ingeniero", ""))
    par("Programada", f"{fecha_larga(v['fechaProgramada'])}, {v['horaProgramada']} h")
    inicio = _local(v.get("horaInicio"))
    dia = f"{fecha_larga(inicio.strftime('%Y-%m-%d'))}, " if inicio else ""
    par("Trabajo", f"{dia}{hora(v.get('horaInicio'))} a {hora(v.get('horaFin'))} h" + (f" · {dur} min" if dur is not None else ""))
    if v.get("revisarHora"):
        par("Revisar hora", "El reloj del celular estaba adelantado más de 5 min respecto al servidor; verificar las horas de inicio y fin.")

    # --- Checklist
    pasos = v.get("checklistNombres") or []
    if pasos:
        titulo(f"Checklist ({sum(1 for p in pasos if p.get('cumplido'))} de {len(pasos)})")
        pdf.set_font("Helvetica", "", 10)
        for p in pasos:
            ok = bool(p.get("cumplido"))
            pdf.set_text_color(*((0, 130, 60) if ok else ROJO))
            pdf.set_font("Helvetica", "B", 10)
            pdf.cell(12, 6, "Sí" if ok else "No")
            pdf.set_text_color(*TINTA)
            pdf.set_font("Helvetica", "", 10)
            pdf.multi_cell(ancho - 12, 6, _t(p.get("paso", "")), new_x="LMARGIN", new_y="NEXT")

    # --- Fallas
    fallas = v.get("fallas") or []
    titulo(f"Fallas atendidas ({len(fallas)})")
    if not fallas:
        pdf.set_font("Helvetica", "I", 10)
        pdf.cell(0, 6, _t("Sin fallas registradas."), new_x="LMARGIN", new_y="NEXT")
    for i, f in enumerate(fallas, 1):
        opciones = ", ".join(f.get("opciones") or [])
        pdf.set_font("Helvetica", "B", 10)
        pdf.multi_cell(ancho, 6, _t(f"{i}. {f.get('problema', '')}" + (f": {opciones}" if opciones else "")), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 10)
        pdf.set_x(pdf.l_margin + 5)
        tiempo = f" · Tiempo: {f['tiempoMin']} min" if f.get("tiempoMin") else ""  # fallas anteriores lo traían
        pdf.multi_cell(ancho - 5, 5.5, _t(f"Causa: {f.get('causa', '')}{tiempo}"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_x(pdf.l_margin + 5)
        pdf.multi_cell(ancho - 5, 5.5, _t(f"Solución: {f.get('solucion', '')}"), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)

    if v.get("observaciones"):
        titulo("Observaciones")
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(ancho, 6, _t(v["observaciones"]), new_x="LMARGIN", new_y="NEXT")

    # --- Costos
    c = v.get("costos") or {}
    productos = c.get("productos") or []
    titulo("Costos", espacio=8 * (5 + len(productos)) + 12)
    filas = [("Uber", c.get("uber") or 0), ("Servicio", c.get("servicio") or 0)] + [(p.get("nombre", ""), p.get("costo") or 0) for p in productos]
    pdf.set_font("Helvetica", "", 10)
    for nombre, monto in filas:
        pdf.cell(ancho - 40, 6.5, _t(nombre))
        pdf.cell(40, 6.5, dinero(monto), align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(200, 200, 200)
    pdf.line(pdf.l_margin, pdf.get_y() + 1, pdf.w - pdf.r_margin, pdf.get_y() + 1)
    pdf.ln(2)
    sub, iva, total = desglose(c)
    for nombre, monto in (("Subtotal", sub), ("IVA 16 % (productos)", iva)):
        pdf.cell(ancho - 40, 6.5, nombre)
        pdf.cell(40, 6.5, dinero(monto), align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(ancho - 40, 7, "Total")
    pdf.cell(40, 7, dinero(total), align="R", new_x="LMARGIN", new_y="NEXT")

    # --- Fotos (3 por renglón)
    fotos = [(e.get("momento"), _bytes_imagen(e.get("imagen"))) for e in v.get("evidencias") or []]
    fotos = [(m, b) for m, b in fotos if b]
    for momento, etiqueta in (("antes", "Fotos antes"), ("despues", "Fotos después")):
        grupo = [b for m, b in fotos if m == momento]
        if not grupo:
            continue
        lado, sep = (ancho - 8) / 3, 4
        alto = lado * 0.75  # las fotos de la app son 4:3
        titulo(f"{etiqueta} ({len(grupo)})", espacio=alto + 12)
        for i, b in enumerate(grupo):
            col = i % 3
            if col == 0:
                if pdf.get_y() + alto > pdf.h - 18:
                    pdf.add_page()
                fila_y = pdf.get_y()
            x = pdf.l_margin + col * (lado + sep)
            try:
                pdf.image(io.BytesIO(b), x=x, y=fila_y, w=lado, h=alto, keep_aspect_ratio=True)
            except Exception:  # noqa: BLE001 - una foto dañada no detiene el reporte
                pdf.set_xy(x, fila_y)
                pdf.cell(lado, 6, _t("(foto no disponible)"))
            if col == 2 or i == len(grupo) - 1:
                pdf.set_y(fila_y + alto + sep)

    # --- Firmas
    firmas = v.get("firmas") or {}
    if firmas.get("ingeniero") or firmas.get("receptor"):
        titulo("Firmas", espacio=52)
        y0, w = pdf.get_y(), (ancho - 10) / 2
        for i, (clave, rol) in enumerate((("ingeniero", "Ingeniero"), ("receptor", "Recibe en sucursal"))):
            fi = firmas.get(clave)
            if not fi:
                continue
            x = pdf.l_margin + i * (w + 10)
            img = _bytes_imagen(fi.get("imagen"))
            if img:
                try:
                    pdf.image(io.BytesIO(img), x=x, y=y0, w=w, h=26, keep_aspect_ratio=True)
                except Exception:  # noqa: BLE001
                    pass
            pdf.set_draw_color(150, 150, 150)
            pdf.line(x, y0 + 28, x + w, y0 + 28)
            pdf.set_xy(x, y0 + 29)
            pdf.set_font("Helvetica", "B", 9)
            nombre = fi.get("nombre", "") + (f" · {fi['puesto']}" if fi.get("puesto") else "")
            pdf.cell(w, 5, _t(nombre), align="C")
            pdf.set_xy(x, y0 + 34)
            pdf.set_font("Helvetica", "", 8)
            pdf.set_text_color(*GRIS)
            pdf.cell(w, 4, _t(rol), align="C")
            pdf.set_text_color(*TINTA)
        pdf.set_y(y0 + 42)

    # --- Encuesta
    enc = v.get("encuesta")
    if enc:
        titulo(f"Encuesta de satisfacción · promedio {numero(promedio(v))} de 5", espacio=7 * len(PREGUNTAS) + 20)
        cal = enc.get("calificaciones") or []
        for i, pregunta in enumerate(PREGUNTAS):
            n = int(cal[i]) if i < len(cal) and cal[i] else 0
            y = pdf.get_y()
            pdf.set_font("Helvetica", "", 10)
            pdf.cell(ancho - 40, 7, _t(pregunta))
            x0 = pdf.get_x()
            for k in range(5):  # cinco círculos: llenos hasta la calificación
                pdf.set_draw_color(*(AMARILLO if k < n else (200, 200, 200)))
                pdf.set_fill_color(*AMARILLO)
                pdf.ellipse(x0 + k * 5.4, y + 1.6, 3.8, 3.8, style="DF" if k < n else "D")
            pdf.set_x(x0 + 28)
            pdf.set_font("Helvetica", "B", 10)
            pdf.cell(12, 7, f"{n}/5" if n else "-", align="R", new_x="LMARGIN", new_y="NEXT")
        if enc.get("comentario"):
            pdf.ln(1)
            pdf.set_font("Helvetica", "I", 10)
            pdf.multi_cell(ancho, 6, _t(f"Comentario: \"{enc['comentario']}\""), new_x="LMARGIN", new_y="NEXT")

    return bytes(pdf.output())
