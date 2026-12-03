"""
Carga un semilla.json (el que descarga "Exportar datos" en la app) a SQL Server.
Solo AGREGA o ACTUALIZA dentro del esquema itvisitas; nunca borra.
  - Municipios: por estado + nombre.
  - Sucursales: por código (actualiza nombre, marca, estado, municipio y si está activa).
  - Checklist, tipos de falla, opciones y causas: por nombre (agrega los que falten).
  - Personal: agrega a quien no exista (por correo); a quien ya existe no lo toca.
    Las cuentas de prueba (@ejemplo.com) se omiten siempre.

Uso directo (primera carga, cuando aún no hay usuarios en la base):
    python respaldo.py C:\\ruta\\semilla.json
"""
from __future__ import annotations

import json
import sys

import repositorio as r


def _buscar(cur, tipo: str, nombre: str, grupo: str | None = None, padre: int | None = None) -> int | None:
    sql = "SELECT id FROM itvisitas.Catalogo WHERE tipo = ? AND nombre = ?"
    args: list = [tipo, nombre]
    if grupo is not None:
        sql += " AND grupo = ?"; args.append(grupo)
    if padre is not None:
        sql += " AND padre_id = ?"; args.append(padre)
    f = cur.execute(sql, *args).fetchone()
    return f[0] if f else None


def cargar(cur, archivo: dict, actor: int | None) -> dict:
    if archivo.get("tipo") != "visitas-semilla":
        raise r.ErrorNegocio("El archivo no es un respaldo de esta app (semilla.json).")
    cat = archivo.get("catalogos") or {}
    if "equipos" in cat:
        raise r.ErrorNegocio("El respaldo es de una versión anterior: ábrelo en la app local y vuelve a exportarlo.")

    # Municipios
    mapa_mun: dict[int, int] = {}
    mun_nuevos = 0
    for m in archivo.get("municipios", []):
        mid = _buscar(cur, "municipio", m["nombre"], grupo=m["estado"])
        if mid is None:
            mid = r._insertar(cur, "INSERT INTO itvisitas.Catalogo (tipo, nombre, grupo) VALUES (N'municipio', ?, ?)", m["nombre"], m["estado"])
            mun_nuevos += 1
        mapa_mun[m["id"]] = mid

    # Sucursales
    creadas = actualizadas = 0
    for s in archivo.get("sucursales", []):
        vals = (s["nombre"], r.MARCAS.get(s["marcaId"], "Pollo Pepe"), s["estado"], mapa_mun.get(s.get("municipioId") or 0), 1 if s.get("activo", True) else 0)
        f = cur.execute("SELECT id FROM itvisitas.Sucursal WHERE codigo = ?", s["codigo"].upper()).fetchone()
        if f:
            cur.execute("UPDATE itvisitas.Sucursal SET nombre=?, marca=?, estado=?, municipio_id=?, activo=?, actualizado_en=SYSDATETIMEOFFSET() WHERE id=?", *vals, f[0])
            actualizadas += 1
        else:
            cur.execute("INSERT INTO itvisitas.Sucursal (codigo, nombre, marca, estado, municipio_id, activo) VALUES (?,?,?,?,?,?)", s["codigo"].upper(), *vals)
            creadas += 1

    # Catálogos
    cat_nuevos = 0
    for p in sorted(cat.get("checklist", []), key=lambda x: (x["tipoVisitaId"], x["orden"])):
        grupo = r.TIPOS_VISITA.get(p["tipoVisitaId"], "Preventivo")
        pid = _buscar(cur, "checklist", p["descripcion"], grupo=grupo)
        if pid is None:
            cur.execute("INSERT INTO itvisitas.Catalogo (tipo, nombre, grupo, orden) VALUES (N'checklist', ?, ?, ?)", p["descripcion"], grupo, p["orden"])
            cat_nuevos += 1
        else:
            cur.execute("UPDATE itvisitas.Catalogo SET orden = ? WHERE id = ?", p["orden"], pid)
    mapa_prob: dict[int, int] = {}
    for p in cat.get("problemas", []):
        pid = _buscar(cur, "problema", p["nombre"])
        if pid is None:
            pid = r._insertar(cur, "INSERT INTO itvisitas.Catalogo (tipo, nombre) VALUES (N'problema', ?)", p["nombre"])
            cat_nuevos += 1
        mapa_prob[p["id"]] = pid
    for o in cat.get("opciones", []):
        padre = mapa_prob.get(o["problemaId"])
        if padre and _buscar(cur, "opcion", o["nombre"], padre=padre) is None:
            cur.execute("INSERT INTO itvisitas.Catalogo (tipo, nombre, padre_id) VALUES (N'opcion', ?, ?)", o["nombre"], padre)
            cat_nuevos += 1
    for c in cat.get("causas", []):
        if _buscar(cur, "causa", c["nombre"]) is None:
            cur.execute("INSERT INTO itvisitas.Catalogo (tipo, nombre) VALUES (N'causa', ?)", c["nombre"])
            cat_nuevos += 1

    # Personal (las contraseñas llegan cifradas; nunca en texto)
    personas = 0
    for u in archivo.get("usuarios", []):
        if u["correo"].strip().lower().endswith("@ejemplo.com"):
            continue  # cuentas de prueba de la app (contraseña pública Demo1234): nunca a la base real
        if r.usuario_por_correo(cur, u["correo"]):
            continue
        if u.get("rol") not in ("Administrador", "Coordinador", "Ingeniero"):
            continue
        cur.execute("INSERT INTO itvisitas.Usuario (nombre, correo, rol, activo, debe_cambiar_contrasena, contrasena_hash, contrasena_sal) VALUES (?,?,?,?,?,?,?)",
                    u["nombre"], u["correo"].strip().lower(), u["rol"], 1 if u.get("activo", True) else 0,
                    1 if u.get("debeCambiarContrasena") else 0, u["hash"], u.get("sal") or None)
        personas += 1

    res = {"sucursales": creadas + actualizadas, "creadas": creadas, "actualizadas": actualizadas,
           "municipios": mun_nuevos, "catalogos": cat_nuevos, "personas": personas}
    r.bitacora(cur, "sucursal", 0, actor, "cambio",
               f"Respaldo cargado ({str(archivo.get('exportadoEn', ''))[:10]}): {creadas} sucursales nuevas, {actualizadas} actualizadas, "
               f"{mun_nuevos} municipios, {cat_nuevos} elementos de catálogo, {personas} personas nuevas")
    return res


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Uso: python respaldo.py C:\\ruta\\semilla.json")
    datos = json.loads(open(sys.argv[1], encoding="utf-8").read())
    with r.conexion() as cur:
        res = cargar(cur, datos, None)
    print("✅ Respaldo cargado en SQL Server:")
    for k, v in res.items():
        print(f"   {k}: {v}")
