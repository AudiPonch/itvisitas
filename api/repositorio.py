"""
Todo el acceso a SQL Server. Solo toca tablas del esquema itvisitas (base Aloha).
Convierte entre las filas de la base y los objetos que usa la app (mismos nombres que src/types.ts).
"""
from __future__ import annotations

import base64
import json
import re
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

import pyodbc

import config
import drive

pyodbc.pooling = True
_CADENA = config.cadena_conexion(pyodbc)

MARCAS = {1: "Pollo Pepe", 2: "Pollo Bronco", 3: "Barbacos"}
MARCA_ID = {v: k for k, v in MARCAS.items()}
PREFIJOS = {1: "PP", 2: "PB", 3: "BRB"}
TIPOS_VISITA = {1: "Preventivo", 2: "Correctivo", 3: "Instalación"}
TIPO_ID = {v: k for k, v in TIPOS_VISITA.items()}
LISTA_TIPO = {"problemas": "problema", "opciones": "opcion", "causas": "causa"}


class ErrorNegocio(Exception):
    """Error que se le muestra al usuario tal cual."""


def _conectar():
    """Conecta a SQL Server; si la red falla de momento, reintenta hasta 4 veces."""
    import time
    for intento in range(4):
        try:
            return pyodbc.connect(_CADENA, timeout=8, autocommit=False)
        except pyodbc.OperationalError as e:
            print(f"Conexión a SQL Server falló (intento {intento + 1} de 4): {str(e)[:160]}", flush=True)
            if intento == 3:
                raise ErrorNegocio("No se pudo conectar a la base de datos (SQL Server). Intenta de nuevo en un momento o avisa a TI.") from e
            time.sleep(1)


@contextmanager
def conexion():
    con = _conectar()
    try:
        yield con.cursor()
        con.commit()
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()


def _filas(cur) -> list[dict]:
    cols = [c[0] for c in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def _iso(v) -> str | None:
    """Las horas se piden a SQL como texto ISO (CONVERT estilo 127)."""
    if v is None:
        return None
    return v.isoformat() if isinstance(v, datetime) else str(v)


def _insertar(cur, sql: str, *args) -> int:
    """INSERT que devuelve el id nuevo. Con pyodbc, SCOPE_IDENTITY() en otra consulta regresa NULL;
    por eso se pide en la misma instrucción con OUTPUT INSERTED.id."""
    assert ") VALUES" in sql
    sql = sql.replace(") VALUES", ") OUTPUT INSERTED.id VALUES", 1)
    return int(cur.execute(sql, *args).fetchone()[0])


def bitacora(cur, tabla: str, registro_id: int, usuario_id: int | None, accion: str, detalle: str) -> None:
    cur.execute(
        "INSERT INTO itvisitas.Bitacora (tabla, registro_id, accion, usuario_id, detalle) VALUES (?,?,?,?,?)",
        tabla, registro_id, accion, usuario_id, detalle[:500],
    )


# ============================== Usuarios ==============================
_SEL_USUARIO = "SELECT id, nombre, correo, rol, activo, debe_cambiar_contrasena, contrasena_hash, contrasena_sal FROM itvisitas.Usuario"


def _usuario(f: dict) -> dict:
    return {"id": f["id"], "nombre": f["nombre"], "correo": f["correo"], "rol": f["rol"],
            "activo": bool(f["activo"]), "debeCambiarContrasena": bool(f["debe_cambiar_contrasena"])}


def usuario_por_correo(cur, correo: str) -> dict | None:
    f = _filas(cur.execute(_SEL_USUARIO + " WHERE correo = ?", correo.strip().lower()))
    return f[0] if f else None


def usuario_por_id(cur, uid: int) -> dict | None:
    f = _filas(cur.execute(_SEL_USUARIO + " WHERE id = ?", uid))
    return f[0] if f else None


def listar_usuarios(cur) -> list[dict]:
    return [_usuario(f) for f in _filas(cur.execute(_SEL_USUARIO + " ORDER BY nombre"))]


def usuarios_con_contrasena(cur) -> list[dict]:
    return [{**_usuario(f), "hash": f["contrasena_hash"], "sal": f["contrasena_sal"] or ""}
            for f in _filas(cur.execute(_SEL_USUARIO + " ORDER BY id"))]


def guardar_contrasena(cur, uid: int, cifrada: str, debe_cambiar: bool) -> None:
    cur.execute("UPDATE itvisitas.Usuario SET contrasena_hash = ?, contrasena_sal = NULL, debe_cambiar_contrasena = ?, "
                "actualizado_en = SYSDATETIMEOFFSET() WHERE id = ?", cifrada, 1 if debe_cambiar else 0, uid)


def crear_usuario(cur, d: dict, cifrada: str, actor: int) -> dict:
    if usuario_por_correo(cur, d["correo"]):
        raise ErrorNegocio("Ya existe una persona con ese correo")
    uid = _insertar(cur, "INSERT INTO itvisitas.Usuario (nombre, correo, rol, activo, debe_cambiar_contrasena, contrasena_hash) "
                    "VALUES (?,?,?,?,1,?)", d["nombre"].strip(), d["correo"].strip().lower(), d["rol"], 1 if d.get("activo", True) else 0, cifrada)
    bitacora(cur, "usuario", uid, actor, "alta", f"{d['nombre']} · {d['rol']} · contraseña temporal")
    return _usuario(usuario_por_id(cur, uid))


def guardar_usuario(cur, u: dict, cifrada: str | None, actor: int) -> dict:
    antes = usuario_por_id(cur, u["id"])
    if not antes:
        raise ErrorNegocio("Persona no encontrada")
    otro = usuario_por_correo(cur, u["correo"])
    if otro and otro["id"] != u["id"]:
        raise ErrorNegocio("Ya existe una persona con ese correo")
    cur.execute("UPDATE itvisitas.Usuario SET nombre = ?, correo = ?, rol = ?, activo = ?, actualizado_en = SYSDATETIMEOFFSET() WHERE id = ?",
                u["nombre"].strip(), u["correo"].strip().lower(), u["rol"], 1 if u["activo"] else 0, u["id"])
    if cifrada:
        guardar_contrasena(cur, u["id"], cifrada, True)
    accion = "baja" if antes["activo"] and not u["activo"] else "cambio"
    detalle = f"Dado de baja: {u['nombre']}" if accion == "baja" else f"{u['nombre']}{' · contraseña temporal asignada' if cifrada else ''}"
    bitacora(cur, "usuario", u["id"], actor, accion, detalle)
    return _usuario(usuario_por_id(cur, u["id"]))


# ============================== Catálogo ==============================
def _catalogo(cur, tipo: str) -> list[dict]:
    return _filas(cur.execute("SELECT id, nombre, padre_id, grupo, orden FROM itvisitas.Catalogo WHERE tipo = ? ORDER BY ISNULL(orden, 0), nombre", tipo))


def listar_municipios(cur) -> list[dict]:
    return [{"id": f["id"], "estado": f["grupo"] or "", "nombre": f["nombre"]} for f in _catalogo(cur, "municipio")]


def municipio(cur, estado: str, nombre: str, crear: bool) -> int | None:
    f = cur.execute("SELECT id FROM itvisitas.Catalogo WHERE tipo = N'municipio' AND grupo = ? AND nombre = ?", estado, nombre).fetchone()
    if f:
        return f[0]
    if not crear:
        return None
    return _insertar(cur, "INSERT INTO itvisitas.Catalogo (tipo, nombre, grupo) VALUES (N'municipio', ?, ?)", nombre, estado)


def listar_catalogos(cur) -> dict:
    return {
        "checklist": [{"id": f["id"], "tipoVisitaId": TIPO_ID.get(f["grupo"], 1), "orden": f["orden"] or 0,
                       "descripcion": f["nombre"], "obligatorio": True} for f in _catalogo(cur, "checklist")],
        "problemas": [{"id": f["id"], "nombre": f["nombre"]} for f in _catalogo(cur, "problema")],
        "opciones": [{"id": f["id"], "problemaId": f["padre_id"], "nombre": f["nombre"]} for f in _catalogo(cur, "opcion")],
        "causas": [{"id": f["id"], "nombre": f["nombre"]} for f in _catalogo(cur, "causa")],
    }


def crear_paso(cur, tipo_visita_id: int, descripcion: str, actor: int) -> dict:
    grupo = TIPOS_VISITA[tipo_visita_id]
    orden = cur.execute("SELECT ISNULL(MAX(orden), 0) + 1 FROM itvisitas.Catalogo WHERE tipo = N'checklist' AND grupo = ?", grupo).fetchone()[0]
    pid = _insertar(cur, "INSERT INTO itvisitas.Catalogo (tipo, nombre, grupo, orden) VALUES (N'checklist', ?, ?, ?)", descripcion, grupo, orden)
    bitacora(cur, "catalogo", pid, actor, "alta", f"Checklist: {descripcion}")
    return {"id": pid, "tipoVisitaId": tipo_visita_id, "orden": orden, "descripcion": descripcion, "obligatorio": True}


def renombrar(cur, cid: int, nombre: str, actor: int, etiqueta: str) -> dict:
    f = cur.execute("SELECT nombre, tipo, padre_id FROM itvisitas.Catalogo WHERE id = ?", cid).fetchone()
    if not f:
        raise ErrorNegocio("Elemento no encontrado")
    cur.execute("UPDATE itvisitas.Catalogo SET nombre = ? WHERE id = ?", nombre, cid)
    bitacora(cur, "catalogo", cid, actor, "cambio", f"{etiqueta}: {f[0]} → {nombre}")
    return {"id": cid, "nombre": nombre}


def mover_paso(cur, pid: int, direccion: int, actor: int) -> None:
    f = cur.execute("SELECT grupo, nombre FROM itvisitas.Catalogo WHERE id = ? AND tipo = N'checklist'", pid).fetchone()
    if not f:
        return
    pasos = [r[0] for r in cur.execute("SELECT id FROM itvisitas.Catalogo WHERE tipo = N'checklist' AND grupo = ? ORDER BY orden, id", f[0]).fetchall()]
    i = pasos.index(pid)
    j = i + direccion
    if 0 <= j < len(pasos):
        pasos[i], pasos[j] = pasos[j], pasos[i]
        for n, x in enumerate(pasos, start=1):
            cur.execute("UPDATE itvisitas.Catalogo SET orden = ? WHERE id = ?", n, x)
        bitacora(cur, "catalogo", pid, actor, "cambio", f"Checklist: {f[1]} {'sube' if direccion < 0 else 'baja'} de posición")


def eliminar_catalogo(cur, cid: int, actor: int, etiqueta: str) -> None:
    f = cur.execute("SELECT nombre, tipo, grupo FROM itvisitas.Catalogo WHERE id = ?", cid).fetchone()
    if not f:
        return
    detalle = f"{etiqueta} eliminado: {f[0]}"
    if f[1] == "problema":
        hijas = [r[0] for r in cur.execute("SELECT nombre FROM itvisitas.Catalogo WHERE padre_id = ?", cid).fetchall()]
        cur.execute("DELETE FROM itvisitas.Catalogo WHERE padre_id = ?", cid)
        if hijas:
            detalle += f" (con {len(hijas)} opciones: {', '.join(hijas)})"
    if f[1] == "municipio":
        cur.execute("UPDATE itvisitas.Sucursal SET municipio_id = NULL WHERE municipio_id = ?", cid)
    cur.execute("DELETE FROM itvisitas.Catalogo WHERE id = ?", cid)
    if f[1] == "checklist":  # reacomoda el orden
        for n, (x,) in enumerate(cur.execute("SELECT id FROM itvisitas.Catalogo WHERE tipo = N'checklist' AND grupo = ? ORDER BY orden, id", f[2]).fetchall(), 1):
            cur.execute("UPDATE itvisitas.Catalogo SET orden = ? WHERE id = ?", n, x)
    bitacora(cur, "catalogo", cid, actor, "baja", detalle)


def crear_elemento(cur, tipo: str, nombre: str, actor: int, padre_id: int | None, etiqueta: str) -> dict:
    cid = _insertar(cur, "INSERT INTO itvisitas.Catalogo (tipo, nombre, padre_id) VALUES (?,?,?)", tipo, nombre, padre_id)
    bitacora(cur, "catalogo", cid, actor, "alta", f"{etiqueta}: {nombre}")
    return {"id": cid, "nombre": nombre, **({"problemaId": padre_id} if padre_id else {})}


# ============================== Sucursales ==============================
_SEL_SUCURSAL = "SELECT id, codigo, nombre, marca, estado, municipio_id, activo FROM itvisitas.Sucursal"


def _sucursal(f: dict) -> dict:
    return {"id": f["id"], "codigo": f["codigo"], "nombre": f["nombre"], "marcaId": MARCA_ID.get(f["marca"], 1),
            "estado": f["estado"], "municipioId": f["municipio_id"] or 0, "activo": bool(f["activo"])}


def listar_sucursales(cur) -> list[dict]:
    return [_sucursal(f) for f in _filas(cur.execute(
        _SEL_SUCURSAL + " ORDER BY codigo"))]


def _sucursal_por_codigo(cur, codigo: str) -> dict | None:
    f = _filas(cur.execute(_SEL_SUCURSAL + " WHERE codigo = ?", codigo))
    return f[0] if f else None


def guardar_sucursal(cur, s: dict, actor: int) -> dict:
    otra = _sucursal_por_codigo(cur, s["codigo"].upper())
    if otra and otra["id"] != s.get("id"):
        raise ErrorNegocio(f"El código {s['codigo']} ya existe")
    valores = (s["codigo"].upper(), s["nombre"], MARCAS[s["marcaId"]], s["estado"], s.get("municipioId") or None, 1 if s.get("activo", True) else 0)
    if s.get("id"):
        cur.execute("UPDATE itvisitas.Sucursal SET codigo=?, nombre=?, marca=?, estado=?, municipio_id=?, activo=?, actualizado_en=SYSDATETIMEOFFSET() WHERE id=?", *valores, s["id"])
        sid = s["id"]
        bitacora(cur, "sucursal", sid, actor, "cambio", f"{s['codigo']} · {s['nombre']}{'' if s.get('activo', True) else ' · desactivada'}")
    else:
        sid = _insertar(cur, "INSERT INTO itvisitas.Sucursal (codigo, nombre, marca, estado, municipio_id, activo) VALUES (?,?,?,?,?,?)", *valores)
        bitacora(cur, "sucursal", sid, actor, "alta", f"{s['codigo']} · {s['nombre']}")
    return _sucursal(_filas(cur.execute(_SEL_SUCURSAL + " WHERE id = ?", sid))[0])


def importar_sucursales(cur, filas: list[dict], actor: int) -> dict:
    creadas = actualizadas = municipios_nuevos = 0
    for f in filas:
        mid = None
        if f.get("estado") and f.get("municipio"):
            mid = municipio(cur, f["estado"], f["municipio"], crear=False)
            if mid is None:
                mid = municipio(cur, f["estado"], f["municipio"], crear=True)
                municipios_nuevos += 1
        existente = _sucursal_por_codigo(cur, f["codigo"].upper())
        datos = {"id": existente["id"] if existente else None, "codigo": f["codigo"], "nombre": f["nombre"], "marcaId": f["marcaId"],
                 "estado": f["estado"], "municipioId": mid, "activo": f["activo"]}
        vals = (datos["codigo"].upper(), datos["nombre"], MARCAS[datos["marcaId"]], datos["estado"], mid, 1 if datos["activo"] else 0)
        if existente:
            cur.execute("UPDATE itvisitas.Sucursal SET codigo=?, nombre=?, marca=?, estado=?, municipio_id=?, activo=?, actualizado_en=SYSDATETIMEOFFSET() WHERE id=?", *vals, existente["id"])
            actualizadas += 1
        else:
            cur.execute("INSERT INTO itvisitas.Sucursal (codigo, nombre, marca, estado, municipio_id, activo) VALUES (?,?,?,?,?,?)", *vals)
            creadas += 1
    bitacora(cur, "sucursal", 0, actor, "alta", f"Importación CSV: {creadas} nuevas, {actualizadas} actualizadas, {municipios_nuevos} municipios nuevos")
    return {"creadas": creadas, "actualizadas": actualizadas, "municipiosNuevos": municipios_nuevos}


def eliminar_sucursales(cur, ids: list[int], actor: int) -> dict:
    borrar = []
    for sid in ids:
        f = cur.execute("SELECT codigo, activo FROM itvisitas.Sucursal WHERE id = ?", sid).fetchone()
        if not f or f[1]:
            continue
        if cur.execute("SELECT TOP 1 1 FROM itvisitas.Visita WHERE sucursal_id = ?", sid).fetchone():
            continue
        cur.execute("DELETE FROM itvisitas.Sucursal WHERE id = ?", sid)
        borrar.append(f[0])
    if borrar:
        bitacora(cur, "sucursal", 0, actor, "baja", f"Eliminadas {len(borrar)} sucursales inactivas: {', '.join(borrar)}")
    return {"eliminadas": len(borrar), "conservadas": len(ids) - len(borrar)}


# ============================== Visitas ==============================
_SEL_VISITA = """
SELECT v.id, v.folio, v.sucursal_id, v.ingeniero_id, v.coordinador_id, v.tipo_visita,
       CONVERT(char(10), v.fecha_programada, 23) AS fecha, CONVERT(char(5), v.hora_programada, 108) AS hora,
       v.estado, v.motivo,
       CONVERT(nvarchar(40), v.hora_inicio, 127) AS hora_inicio, CONVERT(nvarchar(40), v.hora_fin, 127) AS hora_fin,
       CONVERT(nvarchar(40), v.hora_servidor_inicio, 127) AS hs_inicio, CONVERT(nvarchar(40), v.hora_servidor_fin, 127) AS hs_fin,
       v.revisar_hora, v.bloqueada, v.observaciones, v.checklist, v.fallas, v.evidencias, v.firmas, v.encuesta,
       s.codigo AS sucursal_codigo, s.marca AS sucursal_marca{costos}
FROM itvisitas.Visita v JOIN itvisitas.Sucursal s ON s.id = v.sucursal_id
"""

_TIENE_COSTOS: bool | None = None


def _hay_costos(cur) -> bool:
    """La columna costos llega con db/visitas_aloha_v1.1_costos.sql; sin ella la API sigue funcionando."""
    global _TIENE_COSTOS
    # Solo se recuerda el "sí": si el script se ejecuta con la API encendida, se detecta sin reiniciarla.
    if not _TIENE_COSTOS:
        _TIENE_COSTOS = cur.execute("SELECT COL_LENGTH(N'itvisitas.Visita', N'costos')").fetchone()[0] is not None
        if not _TIENE_COSTOS:
            print("Aviso: falta la columna itvisitas.Visita.costos; ejecuta db/visitas_aloha_v1.1_costos.sql para guardar costos.", flush=True)
    return _TIENE_COSTOS


def _sel_visita(cur) -> str:
    return _SEL_VISITA.format(costos=", v.costos" if _hay_costos(cur) else ", NULL AS costos")


def _json(texto, defecto):
    try:
        return json.loads(texto) if texto else defecto
    except ValueError:
        return defecto


def _visita(f: dict, con_fotos: bool) -> dict:
    checklist = {str(x["pasoId"]): bool(x.get("cumplido")) for x in _json(f["checklist"], []) if "pasoId" in x}
    evidencias = []
    for e in _json(f["evidencias"], []):
        imagen = leer_foto(e.get("ruta")) if con_fotos else ""
        evidencias.append({"id": e.get("id"), "momento": e.get("momento"), "imagen": imagen or "", "tomadaEn": e.get("tomadaEn"), "ruta": e.get("ruta")})
    v = {
        "id": f["id"], "folio": f["folio"], "sucursalId": f["sucursal_id"], "ingenieroId": f["ingeniero_id"],
        "coordinadorId": f["coordinador_id"], "tipoVisitaId": TIPO_ID.get(f["tipo_visita"], 1),
        "fechaProgramada": f["fecha"], "horaProgramada": f["hora"], "estado": f["estado"],
        "revisarHora": bool(f["revisar_hora"]), "bloqueada": bool(f["bloqueada"]),
        "checklist": checklist, "fallas": _json(f["fallas"], []), "evidencias": evidencias,
        "firmas": _json(f["firmas"], {}),
    }
    for clave, col in (("motivo", "motivo"), ("observaciones", "observaciones")):
        if f[col]:
            v[clave] = f[col]
    for clave, col in (("horaInicio", "hora_inicio"), ("horaFin", "hora_fin"), ("horaServidorInicio", "hs_inicio"), ("horaServidorFin", "hs_fin")):
        if f[col]:
            v[clave] = _iso(f[col])
    if f["encuesta"]:
        v["encuesta"] = _json(f["encuesta"], None)
    if f.get("costos"):
        v["costos"] = _json(f["costos"], None)
    return v


def listar_visitas(cur, ingeniero_id: int | None) -> list[dict]:
    sql = _sel_visita(cur) + (" WHERE v.ingeniero_id = ?" if ingeniero_id else "") + " ORDER BY v.fecha_programada, v.hora_programada"
    filas = _filas(cur.execute(sql, ingeniero_id) if ingeniero_id else cur.execute(sql))
    return [_visita(f, con_fotos=False) for f in filas]  # las fotos se mandan solo al abrir una visita


def obtener_visita(cur, vid: int) -> dict | None:
    f = _filas(cur.execute(_sel_visita(cur) + " WHERE v.id = ?", vid))
    return _visita(f[0], con_fotos=True) if f else None


def _fila_visita(cur, vid: int) -> dict | None:
    f = _filas(cur.execute(_sel_visita(cur) + " WHERE v.id = ?", vid))
    return f[0] if f else None


def crear_visita(cur, d: dict, actor: int) -> dict:
    vid = _insertar(cur, "INSERT INTO itvisitas.Visita (sucursal_id, ingeniero_id, coordinador_id, tipo_visita, fecha_programada, hora_programada) "
                    "VALUES (?,?,?,?,?,?)", d["sucursalId"], d["ingenieroId"], d.get("coordinadorId") or actor,
                    TIPOS_VISITA[d["tipoVisitaId"]], d["fechaProgramada"], d["horaProgramada"])
    v = obtener_visita(cur, vid)
    bitacora(cur, "visita", vid, actor, "alta", f"{v['folio']} · programada {d['fechaProgramada']} {d['horaProgramada']}")
    return v


def _costos(c) -> str | None:
    """Valida y normaliza los costos (pesos, sin negativos, centavos)."""
    if not c:
        return None
    def num(x, nombre):
        try:
            n = round(float(x or 0), 2)
        except (TypeError, ValueError):
            raise ErrorNegocio(f"El costo de {nombre} no es un número.")
        if n < 0:
            raise ErrorNegocio(f"El costo de {nombre} no puede ser negativo.")
        return n
    productos = [{"id": p.get("id"), "nombre": str(p.get("nombre", "")).strip()[:120], "costo": num(p.get("costo"), p.get("nombre", "un producto"))}
                 for p in (c.get("productos") or []) if str(p.get("nombre", "")).strip()]
    limpio = {"uber": num(c.get("uber"), "Uber"), "servicio": num(c.get("servicio"), "servicio"), "productos": productos}
    return json.dumps(limpio, ensure_ascii=False) if (limpio["uber"] or limpio["servicio"] or productos) else None


def eliminar_visitas(cur, ids: list[int], actor: int) -> dict:
    """Borra definitivamente visitas (pensado para las de prueba) y libera el folio.

    El folio sale del id (IDENTITY). Tras borrar, el contador se regresa al id más alto que queda,
    así la siguiente visita toma el primer folio libre al final. Un hueco en medio no se rellena:
    los folios reales siempre quedan en orden.
    """
    ids = sorted({int(i) for i in ids if str(i).lstrip("-").isdigit() and int(i) > 0})
    if not ids:
        raise ErrorNegocio("Elige al menos una visita.")
    marcas = ",".join("?" * len(ids))
    filas = cur.execute(f"SELECT id, folio, evidencias FROM itvisitas.Visita WHERE id IN ({marcas})", *ids).fetchall()
    if not filas:
        raise ErrorNegocio("Esas visitas ya no existen.")
    borrar = [f[0] for f in filas]
    folios = [f[1] for f in filas]
    rutas = []
    for f in filas:
        rutas += [e.get("ruta") for e in (_json(f[2], []) or []) if isinstance(e, dict) and e.get("ruta")]
    marcas = ",".join("?" * len(borrar))
    # Su historial en la bitácora se va con ellas: si el folio se reutiliza, la visita nueva no hereda movimientos ajenos.
    cur.execute(f"DELETE FROM itvisitas.Bitacora WHERE tabla = N'visita' AND registro_id IN ({marcas})", *borrar)
    cur.execute(f"DELETE FROM itvisitas.Visita WHERE id IN ({marcas})", *borrar)
    maximo = cur.execute("SELECT ISNULL(MAX(id), 0) FROM itvisitas.Visita").fetchone()[0]
    liberado = True
    try:
        cur.execute(f"DBCC CHECKIDENT ('itvisitas.Visita', RESEED, {int(maximo)}) WITH NO_INFOMSGS")
    except Exception as e:  # sin permiso de ALTER sobre la tabla: se borra igual, pero el folio no se reutiliza
        liberado = False
        print(f"Aviso: no se pudo reiniciar el contador de folios ({type(e).__name__}).", flush=True)
    siguiente = f"F{maximo + 1:07d}" if liberado else None
    bitacora(cur, "visita", 0, actor, "baja",
             f"Eliminadas {len(folios)} visitas: {', '.join(folios)}" + (f" · siguiente folio {siguiente}" if siguiente else ""))
    # Fotos en el servidor (las de Drive se quedan en Drive)
    base = config.CARPETA_EVIDENCIAS.resolve()
    for ruta in rutas:
        try:
            archivo = (base / ruta).resolve()
            if base in archivo.parents and archivo.is_file():
                archivo.unlink()
                if archivo.parent != base and not any(archivo.parent.iterdir()):
                    archivo.parent.rmdir()
        except OSError:
            pass
    return {"eliminadas": len(folios), "folios": folios, "folioLiberado": liberado, "siguienteFolio": siguiente}


def _nombres_pasos(cur) -> dict[int, str]:
    return {r[0]: r[1] for r in cur.execute("SELECT id, nombre FROM itvisitas.Catalogo WHERE tipo = N'checklist'").fetchall()}


def guardar_visita(cur, v: dict, fila: dict) -> None:
    """Escribe la visita completa (las fotos nuevas se guardan en la carpeta de evidencias)."""
    pasos = _nombres_pasos(cur)
    checklist = [{"pasoId": int(k), "paso": pasos.get(int(k), ""), "cumplido": bool(c)} for k, c in (v.get("checklist") or {}).items()]
    evidencias, cuenta = [], {}
    for e in v.get("evidencias") or []:
        momento = e.get("momento", "foto")
        cuenta[momento] = cuenta.get(momento, 0) + 1
        ruta = e.get("ruta")
        if not ruta and (e.get("imagen") or "").startswith("data:"):
            ruta = guardar_foto(fila["sucursal_marca"], fila["sucursal_codigo"], v["fechaProgramada"], fila["folio"], momento, f"{cuenta[momento]:02d}", e["imagen"])
        if ruta:
            evidencias.append({"id": e.get("id"), "momento": momento, "ruta": ruta, "tomadaEn": e.get("tomadaEn")})
    dump = lambda x: json.dumps(x, ensure_ascii=False) if x else None  # noqa: E731
    cur.execute(
        """UPDATE itvisitas.Visita SET sucursal_id=?, ingeniero_id=?, tipo_visita=?, fecha_programada=?, hora_programada=?,
           estado=?, motivo=?, hora_inicio=CAST(? AS datetimeoffset), hora_fin=CAST(? AS datetimeoffset),
           hora_servidor_inicio=CAST(? AS datetimeoffset), hora_servidor_fin=CAST(? AS datetimeoffset),
           revisar_hora=?, bloqueada=?, observaciones=?, checklist=?, fallas=?, evidencias=?, firmas=?, encuesta=?,
           actualizado_en=SYSDATETIMEOFFSET() WHERE id=?""",
        v["sucursalId"], v["ingenieroId"], TIPOS_VISITA[v["tipoVisitaId"]], v["fechaProgramada"], v["horaProgramada"],
        v["estado"], v.get("motivo"), v.get("horaInicio"), v.get("horaFin"), v.get("horaServidorInicio"), v.get("horaServidorFin"),
        1 if v.get("revisarHora") else 0, 1 if v.get("bloqueada") else 0, v.get("observaciones"),
        dump(checklist), dump(v.get("fallas")), dump(evidencias), dump(v.get("firmas")), dump(v.get("encuesta")), v["id"],
    )
    costos = _costos(v.get("costos"))
    if _hay_costos(cur):
        cur.execute("UPDATE itvisitas.Visita SET costos=? WHERE id=?", costos, v["id"])
    elif costos:
        raise ErrorNegocio("Los costos no se pueden guardar: falta ejecutar db/visitas_aloha_v1.1_costos.sql en SQL Server. Avisa a TI.")


def listar_bitacora(cur, limite: int = 500) -> list[dict]:
    return [{"id": f["id"], "tabla": f["tabla"], "registroId": f["registro_id"], "accion": f["accion"], "usuarioId": f["usuario_id"] or 0,
             "detalle": f["detalle"], "ocurrioEn": _iso(f["ocurrio"])}
            for f in _filas(cur.execute(f"SELECT TOP {int(limite)} id, tabla, registro_id, accion, usuario_id, detalle, "
                                        "CONVERT(nvarchar(40), ocurrio_en, 127) AS ocurrio FROM itvisitas.Bitacora ORDER BY id DESC"))]


# ============================== Fotos de evidencia ==============================
# Ruta: MARCA/CODIGO/AAAA/MM/AAAA-MM-DD_FOLIO/antes_01.jpg  (igual en el servidor y en Drive)
_SEGURO = re.compile(r"[^A-Za-z0-9_-]")


def _existe_foto(rel: Path) -> bool:
    if (config.CARPETA_EVIDENCIAS / rel).exists():
        return True
    if drive.ACTIVO:
        try:
            return drive.existe(rel.as_posix())
        except Exception as e:  # noqa: BLE001 - sin Drive, se decide solo con el disco
            print(f"Drive: no se pudo revisar {rel.as_posix()}: {e}", flush=True)
    return False


def guardar_foto(marca: str, codigo: str, fecha: str, folio: str, momento: str, num: str, data_url: str) -> str:
    """Guarda la foto en el servidor y, si Drive está activo, la sube y borra la copia local.
    Si Drive falla, la foto se queda en el servidor y se sube después (drive.subir_pendientes)."""
    prefijo = PREFIJOS.get(MARCA_ID.get(marca, 0), "XX")
    cabecera, _, b64 = data_url.partition(",")
    ext = "png" if "png" in cabecera else "jpg"
    anio, mes = fecha[:4], fecha[5:7]
    carpeta = Path(prefijo, _SEGURO.sub("", codigo), anio, mes, f"{fecha}_{folio}")
    base = f"{_SEGURO.sub('', momento)}_{num}"
    rel = carpeta / f"{base}.{ext}"
    n = 1
    while _existe_foto(rel):  # nunca sobrescribe una foto
        n += 1
        rel = carpeta / f"{base}-{n}.{ext}"
    datos = base64.b64decode(b64)
    destino = config.CARPETA_EVIDENCIAS / rel
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(datos)
    if drive.ACTIVO:
        try:
            drive.subir(rel.as_posix(), datos)
            destino.unlink()
        except Exception as e:  # noqa: BLE001
            print(f"Drive: {rel.as_posix()} queda en el servidor para subirla después: {e}", flush=True)
    return rel.as_posix()


def leer_foto(ruta: str | None) -> str | None:
    if not ruta or ".." in Path(ruta).parts:
        return None
    tipo = "image/png" if ruta.endswith(".png") else "image/jpeg"
    archivo = (config.CARPETA_EVIDENCIAS / ruta).resolve()
    if config.CARPETA_EVIDENCIAS.resolve() in archivo.parents and archivo.exists():
        datos = archivo.read_bytes()
    elif drive.ACTIVO:
        try:
            datos = drive.descargar(ruta)
        except Exception as e:  # noqa: BLE001
            print(f"Drive: no se pudo leer {ruta}: {e}", flush=True)
            datos = None
    else:
        datos = None
    return f"data:{tipo};base64," + base64.b64encode(datos).decode() if datos else None


def visita_para_reporte(cur, vid: int) -> dict:
    """La visita completa (con fotos) y los nombres que necesita el PDF."""
    fila = _fila_visita(cur, vid)
    if not fila:
        raise ErrorNegocio("Visita no encontrada.")
    v = _visita(fila, con_fotos=True)
    s = cur.execute("SELECT codigo, nombre, marca FROM itvisitas.Sucursal WHERE id = ?", fila["sucursal_id"]).fetchone()
    ing = usuario_por_id(cur, fila["ingeniero_id"]) or {}
    coo = (usuario_por_id(cur, fila["coordinador_id"]) if fila["coordinador_id"] else None) or {}
    v.update({
        "sucursal": {"codigo": s[0], "nombre": s[1], "marca": s[2]},
        "tipo": fila["tipo_visita"],
        "ingeniero": ing.get("nombre", ""),
        "coordinador": coo.get("nombre", ""),
        "checklistNombres": _json(fila["checklist"], []),
    })
    return v


def hora_servidor(cur) -> str:
    return _iso(cur.execute("SELECT CONVERT(nvarchar(40), SYSDATETIMEOFFSET(), 127)").fetchone()[0])
