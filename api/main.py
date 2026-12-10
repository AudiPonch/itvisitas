"""
API de IT Visitas (FastAPI). Conecta la app con SQL Server (base Aloha, esquema itvisitas).

Arrancar (dentro de la carpeta api, con el entorno activado):
    uvicorn main:app --host 127.0.0.1 --port 8000
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

import config
import drive
import reporte
import repositorio as r
import respaldo
import seguridad as seg

@asynccontextmanager
async def ciclo_de_vida(_: FastAPI):
    # Sube a Drive las fotos que estén en el servidor (al arrancar y cada 10 minutos).
    drive.iniciar_sincronizacion()
    yield


# La lista de rutas (/api/docs) queda oculta salvo API_DOCS=si en .env.
app = FastAPI(title="IT Visitas API", version="1.0", docs_url="/api/docs" if config.DOCS else None,
              openapi_url="/api/openapi.json" if config.DOCS else None, redoc_url=None, lifespan=ciclo_de_vida)


# Va antes de CORS para que un error inesperado llegue a la página como mensaje (con permisos CORS)
# y no como "sin conexión". El detalle completo queda en el registro (logs\api.log).
@app.middleware("http")
async def errores_inesperados(request: Request, call_next):
    try:
        return await call_next(request)
    except Exception as e:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        return JSONResponse(status_code=500, content={"detail": f"Error del servidor en {request.url.path}: {type(e).__name__}"})


app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ORIGENES,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def red_privada(request: Request, call_next):
    # Permite que la página publicada (https) llame a la API en esta PC durante las pruebas.
    respuesta = await call_next(request)
    if request.method == "OPTIONS":
        respuesta.headers["Access-Control-Allow-Private-Network"] = "true"
    return respuesta


@app.exception_handler(r.ErrorNegocio)
async def error_negocio(_: Request, e: r.ErrorNegocio):
    return JSONResponse(status_code=400, content={"detail": str(e)})


# ------------------------------- Sesión -------------------------------
def sesion(authorization: str = Header(default="")) -> dict:
    token = authorization.removeprefix("Bearer ").strip()
    datos = seg.leer_token(token, config.SECRETO) if token else None
    if not datos:
        raise HTTPException(401, "Tu sesión terminó. Vuelve a iniciar sesión.")
    return datos


def solo(*roles: str):
    def revisar(s: dict = Depends(sesion)) -> dict:
        if s["rol"] not in roles:
            raise HTTPException(403, "No tienes permiso para esta acción.")
        return s
    return revisar


ADMIN = solo("Administrador")
GESTION = solo("Administrador", "Coordinador")


@app.get("/api/salud")
def salud():
    with r.conexion() as cur:
        return {"ok": True, "hora": r.hora_servidor(cur), "fotos": "Google Drive" if drive.ACTIVO else "servidor"}


@app.get("/api/hora")
def hora(_: dict = Depends(sesion)):
    with r.conexion() as cur:
        return {"hora": r.hora_servidor(cur)}


@app.post("/api/sesion")
def iniciar_sesion(d: dict, request: Request):
    correo_usuario = str(d.get("correo", "")).strip().lower()
    ip = request.client.host if request.client else "?"
    espera = seg.INTENTOS.bloqueado(correo_usuario, ip)
    if espera:
        raise HTTPException(429, f"Demasiados intentos fallidos. Espera {espera} min e intenta de nuevo.")
    with r.conexion() as cur:
        u = r.usuario_por_correo(cur, correo_usuario)
        ok = bool(u) and u["activo"] and seg.verificar_contrasena(str(d.get("contrasena", "")), u["contrasena_hash"], u["contrasena_sal"])
        if not ok:
            seg.INTENTOS.fallo(correo_usuario, ip)
            raise HTTPException(401, "Correo o contraseña incorrectos, o el usuario está dado de baja.")
        seg.INTENTOS.exito(correo_usuario)
        if seg.es_del_prototipo(u["contrasena_hash"]):  # se cambia a cifrado fuerte sin que la persona lo note
            r.guardar_contrasena(cur, u["id"], seg.cifrar_contrasena(d["contrasena"]), bool(u["debe_cambiar_contrasena"]))
        usuario = r._usuario(u)
    return {"token": seg.crear_token(usuario["id"], usuario["rol"], config.SECRETO, config.HORAS_SESION), "usuario": usuario}


@app.post("/api/contrasena")
def cambiar_contrasena(d: dict, s: dict = Depends(sesion)):
    with r.conexion() as cur:
        u = r.usuario_por_id(cur, s["uid"])
        if not u or not seg.verificar_contrasena(str(d.get("actual", "")), u["contrasena_hash"], u["contrasena_sal"]):
            return {"ok": False}
        r.guardar_contrasena(cur, u["id"], seg.cifrar_contrasena(str(d["nueva"])), False)
        r.bitacora(cur, "usuario", u["id"], u["id"], "cambio", f"{u['nombre']} cambió su contraseña")
    return {"ok": True}


# ------------------------------- Personal -------------------------------
@app.get("/api/usuarios")
def usuarios(_: dict = Depends(sesion)):
    with r.conexion() as cur:
        return r.listar_usuarios(cur)


@app.post("/api/usuarios")
def crear_usuario(d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.crear_usuario(cur, d["datos"], seg.cifrar_contrasena(d["contrasena"]), s["uid"])


@app.put("/api/usuarios/{uid}")
def guardar_usuario(uid: int, d: dict, s: dict = Depends(ADMIN)):
    clave = d.get("contrasena") or ""
    with r.conexion() as cur:
        return r.guardar_usuario(cur, {**d["usuario"], "id": uid}, seg.cifrar_contrasena(clave) if clave else None, s["uid"])


# ------------------------------- Sucursales y municipios -------------------------------
@app.get("/api/sucursales")
def sucursales(_: dict = Depends(sesion)):
    with r.conexion() as cur:
        return r.listar_sucursales(cur)


@app.post("/api/sucursales")
def crear_sucursal(d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.guardar_sucursal(cur, {**d, "id": None}, s["uid"])


@app.put("/api/sucursales/{sid}")
def guardar_sucursal(sid: int, d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.guardar_sucursal(cur, {**d, "id": sid}, s["uid"])


@app.post("/api/sucursales/importar")
def importar_sucursales(filas: list[dict], s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.importar_sucursales(cur, filas, s["uid"])


@app.post("/api/sucursales/eliminar")
def eliminar_sucursales(ids: list[int], s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.eliminar_sucursales(cur, ids, s["uid"])


@app.get("/api/municipios")
def municipios(_: dict = Depends(sesion)):
    with r.conexion() as cur:
        return r.listar_municipios(cur)


@app.post("/api/municipios")
def crear_municipio(d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        mid = r.municipio(cur, d["estado"], d["nombre"], crear=True)
        r.bitacora(cur, "municipio", mid, s["uid"], "alta", f"{d['nombre']}, {d['estado']}")
        return {"id": mid, "estado": d["estado"], "nombre": d["nombre"]}


# ------------------------------- Catálogos -------------------------------
ETIQUETAS = {"problemas": "Problema", "opciones": "Opción de falla", "causas": "Causa raíz"}


@app.get("/api/catalogos")
def catalogos(_: dict = Depends(sesion)):
    with r.conexion() as cur:
        return r.listar_catalogos(cur)


@app.post("/api/catalogos/pasos")
def crear_paso(d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.crear_paso(cur, int(d["tipoVisitaId"]), d["descripcion"], s["uid"])


@app.put("/api/catalogos/pasos/{pid}")
def guardar_paso(pid: int, d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        r.renombrar(cur, pid, d["descripcion"], s["uid"], "Checklist")
        return {**d, "id": pid}


@app.post("/api/catalogos/pasos/{pid}/mover")
def mover_paso(pid: int, d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        r.mover_paso(cur, pid, -1 if int(d["direccion"]) < 0 else 1, s["uid"])
    return {"ok": True}


@app.delete("/api/catalogos/pasos/{pid}")
def eliminar_paso(pid: int, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        r.eliminar_catalogo(cur, pid, s["uid"], "Checklist")
    return {"ok": True}


@app.post("/api/catalogos/{lista}")
def crear_elemento(lista: str, d: dict, s: dict = Depends(ADMIN)):
    if lista not in ETIQUETAS:
        raise HTTPException(404, "Lista desconocida")
    with r.conexion() as cur:
        return r.crear_elemento(cur, r.LISTA_TIPO[lista], d["nombre"], s["uid"], d.get("problemaId"), ETIQUETAS[lista])


@app.put("/api/catalogos/{lista}/{cid}")
def renombrar_elemento(lista: str, cid: int, d: dict, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.renombrar(cur, cid, d["nombre"], s["uid"], ETIQUETAS.get(lista, "Catálogo"))


@app.delete("/api/catalogos/{lista}/{cid}")
def eliminar_elemento(lista: str, cid: int, s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        r.eliminar_catalogo(cur, cid, s["uid"], ETIQUETAS.get(lista, "Catálogo"))
    return {"ok": True}


# ------------------------------- Visitas -------------------------------
@app.get("/api/visitas")
def visitas(s: dict = Depends(sesion)):
    with r.conexion() as cur:
        return r.listar_visitas(cur, s["uid"] if s["rol"] == "Ingeniero" else None)


def _visita_permitida(cur, vid: int, s: dict) -> dict:
    fila = r._fila_visita(cur, vid)
    if not fila:
        raise HTTPException(404, "Visita no encontrada")
    if s["rol"] == "Ingeniero" and fila["ingeniero_id"] != s["uid"]:
        raise HTTPException(403, "Esta visita está asignada a otra persona.")
    return fila


@app.get("/api/visitas/{vid}")
def visita(vid: int, s: dict = Depends(sesion)):
    with r.conexion() as cur:
        _visita_permitida(cur, vid, s)
        return r.obtener_visita(cur, vid)


@app.post("/api/visitas")
def crear_visita(d: dict, s: dict = Depends(sesion)):
    """Coordinación asigna a cualquier ingeniero; el ingeniero solo se programa a sí mismo."""
    if s["rol"] == "Ingeniero":
        if int(d.get("ingenieroId") or 0) != s["uid"]:
            raise HTTPException(403, "Solo puedes programar visitas para ti.")
        d = {**d, "coordinadorId": s["uid"]}
    elif s["rol"] not in ("Administrador", "Coordinador"):
        raise HTTPException(403, "No tienes permiso para esta acción.")
    ahora = datetime.now(reporte._MX).strftime("%Y-%m-%d %H:%M")
    if f"{d.get('fechaProgramada', '')} {d.get('horaProgramada', '')}" < ahora:
        raise HTTPException(400, "Esa fecha y hora ya pasaron: elige un horario posterior.")
    with r.conexion() as cur:
        suc = cur.execute("SELECT activo FROM itvisitas.Sucursal WHERE id = ?", d.get("sucursalId")).fetchone()
        if not suc or not suc[0]:
            raise HTTPException(400, "La sucursal no existe o está dada de baja.")
        return r.crear_visita(cur, d, s["uid"])


@app.post("/api/visitas/eliminar")
def eliminar_visitas(ids: list[int], s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.eliminar_visitas(cur, ids, s["uid"])


@app.put("/api/visitas/{vid}/borrador")
def borrador(vid: int, v: dict, s: dict = Depends(sesion)):
    with r.conexion() as cur:
        fila = _visita_permitida(cur, vid, s)
        if not fila["bloqueada"]:
            r.guardar_visita(cur, {**v, "id": vid}, fila)
    return {"ok": True}


@app.put("/api/visitas/{vid}")
def guardar_visita(vid: int, d: dict, s: dict = Depends(sesion)):
    accion = d.get("accion", "cambio")
    with r.conexion() as cur:
        fila = _visita_permitida(cur, vid, s)
        if fila["bloqueada"] and accion != "cambio":
            raise HTTPException(409, "La visita está cerrada y bloqueada.")
        if s["rol"] == "Ingeniero" and accion in ("reprogramacion", "baja"):
            raise HTTPException(403, "Solo coordinación puede reprogramar o cancelar.")
        r.guardar_visita(cur, {**d["visita"], "id": vid}, fila)
        r.bitacora(cur, "visita", vid, s["uid"], accion, str(d.get("detalle", ""))[:500])
        return r.obtener_visita(cur, vid)


@app.get("/api/visitas/{vid}/reporte.pdf")
def reporte_pdf(vid: int, s: dict = Depends(sesion)):
    """Reporte en PDF de una visita cerrada. El ingeniero solo descarga los de sus visitas."""
    with r.conexion() as cur:
        _visita_permitida(cur, vid, s)
        v = r.visita_para_reporte(cur, vid)
    if v["estado"] != "Cerrada":
        raise HTTPException(409, "El reporte se genera cuando la visita está cerrada.")
    return Response(reporte.generar_pdf(v), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="Reporte_{v["folio"]}.pdf"'})


@app.get("/api/bitacora")
def bitacora(_: dict = Depends(GESTION)):
    with r.conexion() as cur:
        return r.listar_bitacora(cur)


# ------------------------------- Respaldo -------------------------------
@app.get("/api/respaldo/usuarios")
def usuarios_respaldo(_: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return r.usuarios_con_contrasena(cur)


@app.post("/api/respaldo")
def cargar_respaldo(archivo: dict[str, Any], s: dict = Depends(ADMIN)):
    with r.conexion() as cur:
        return respaldo.cargar(cur, archivo, s["uid"])


if config.SECRETO_TEMPORAL:
    print("⚠️  Falta API_SECRETO en .env: las sesiones se pierden cada vez que reinicias la API.")
