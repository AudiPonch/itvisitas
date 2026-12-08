import { useState } from 'react';
import { api, usaBaseDeDatos } from '../../data/api';
import { ESTADOS_MX, etiquetaMunicipio, MARCAS, nombreDe, prefijoDe } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import {
  armarCodigo, armarNombreSucursal, normalizarNombre, numeroDeCodigo, restoNombreSucursal, siguienteCodigo, validarMunicipio, validarSucursal,
} from '../../logic/validaciones';
import type { Sucursal } from '../../types';
import { ImportarSucursales } from './ImportarSucursales';
import { armarSemilla, leerSemilla, NOMBRE_ARCHIVO_SEMILLA, type ArchivoSemilla } from '../../logic/semilla';

interface Form {
  marcaId: number;
  numero: string; // parte numérica del código; el prefijo lo pone la marca
  resto: string; // nombre después de la marca; la marca la pone la app
  estado: string;
  municipioId: number;
}

/** CRUD de sucursales: código por marca (PP, PB, BRB), nombre real, estado y municipio. Solo Administrador. */
export function Sucursales() {
  const { usuario: yo, sucursales, municipios, catalogos, municipioDe, recargar } = useDatos();
  const nuevoForm = (marcaId = 1, estado = ''): Form => ({
    marcaId, numero: numeroDeCodigo(siguienteCodigo(marcaId, sucursales)), resto: '', estado, municipioId: 0,
  });
  const [form, setForm] = useState<Form>(() => nuevoForm());
  const [editando, setEditando] = useState<Sucursal | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [nuevoMun, setNuevoMun] = useState<string | null>(null); // texto del municipio que se agrega
  const [errMun, setErrMun] = useState<string[]>([]);
  const [filtroMarca, setFiltroMarca] = useState(0);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [busca, setBusca] = useState('');
  const [verInactivas, setVerInactivas] = useState(false);
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [porCargar, setPorCargar] = useState<ArchivoSemilla | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const inactivas = sucursales.filter((s) => !s.activo);

  // Si el formulario quedó sin número tras guardar, propone el siguiente libre.
  const numeroMostrado = form.numero || (editando ? '' : numeroDeCodigo(siguienteCodigo(form.marcaId, sucursales)));
  const codigo = armarCodigo(form.marcaId, numeroMostrado || '0');
  const municipiosDelEstado = municipios.filter((m) => m.estado === form.estado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const etiqueta = etiquetaMunicipio(form.estado);

  const limpiar = () => { setForm(nuevoForm()); setEditando(null); setErrores([]); setNuevoMun(null); setErrMun([]); };

  const guardar = async () => {
    const datos = { codigo, nombre: armarNombreSucursal(form.marcaId, form.resto), marcaId: form.marcaId, estado: form.estado, municipioId: form.municipioId, activo: editando?.activo ?? true };
    const errs = validarSucursal(editando ? { ...datos, id: editando.id } : datos, sucursales, municipios);
    if (errs.length) return setErrores(errs);
    if (editando) await api.guardarSucursal({ ...editando, ...datos }, yo.id);
    else await api.crearSucursal(datos, yo.id);
    setAviso(editando ? `Se actualizó ${codigo} · ${datos.nombre}.` : `Se dio de alta ${codigo} · ${datos.nombre}.`);
    setResaltado(codigo);
    setFiltroMarca((f) => (f && f !== datos.marcaId ? datos.marcaId : f));
    setFiltroEstado((f) => (f && f !== datos.estado ? datos.estado : f));
    setBusca('');
    setEditando(null);
    setErrores([]);
    setNuevoMun(null);
    recargar();
    // El número sugerido se recalcula en el siguiente render con la lista nueva
    setForm({ marcaId: datos.marcaId, numero: '', resto: '', estado: datos.estado, municipioId: 0 });
  };

  const agregarMunicipio = async () => {
    if (nuevoMun === null) return;
    const errs = validarMunicipio(form.estado, nuevoMun, municipios);
    if (errs.length) return setErrMun(errs);
    const m = await api.crearMunicipio(form.estado, nuevoMun, yo.id);
    setForm({ ...form, municipioId: m.id });
    setNuevoMun(null);
    setErrMun([]);
    recargar();
  };

  const cambiarActivo = async (s: Sucursal) => {
    await api.guardarSucursal({ ...s, activo: !s.activo }, yo.id);
    setAviso(s.activo ? `${s.nombre} se desactivó; ya no aparece al programar visitas.` : `${s.nombre} se reactivó.`);
    recargar();
  };

  const eliminarInactivas = async () => {
    const r = await api.eliminarSucursales(inactivas.map((s) => s.id), yo.id);
    setConfirmarBorrar(false);
    setVerInactivas(false);
    setAviso(`Se eliminaron ${r.eliminadas} sucursales inactivas.${r.conservadas ? ` ${r.conservadas} se conservaron porque tienen visitas registradas.` : ''}`);
    recargar();
  };

  const exportar = async () => {
    const datos = armarSemilla(sucursales, municipios, catalogos, new Date(), await api.usuariosParaRespaldo());
    const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = NOMBRE_ARCHIVO_SEMILLA;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setAviso(`Se descargó ${NOMBRE_ARCHIVO_SEMILLA} con ${sucursales.length} sucursales, ${municipios.length} municipios y ${datos.usuarios?.length ?? 0} personas. Guárdalo en AppMovilTI\\datos\\ para que la app arranque con estos datos.`);
  };

  const elegirRespaldo = async (archivo?: File) => {
    setErrorCarga(''); setPorCargar(null);
    if (!archivo) return;
    try {
      const s = leerSemilla(JSON.parse(await archivo.text()));
      if (!s) return setErrorCarga('Ese archivo no es un respaldo de esta app. Usa el semilla.json que descargas con "Exportar datos".');
      setPorCargar(s);
    } catch {
      setErrorCarga('No se pudo leer el archivo. Usa el semilla.json que descargas con "Exportar datos".');
    }
  };

  const cargarRespaldo = async () => {
    if (!porCargar) return;
    try {
      const r = await api.cargarRespaldo(porCargar, yo.id);
      setPorCargar(null);
      setAviso(usaBaseDeDatos
        ? `Respaldo cargado: ${r.sucursales} sucursales, ${r.municipios} municipios y ${r.personas} personas nuevas.${r.personas ? ' Asigna a cada persona nueva una contraseña temporal desde Personal.' : ''}`
        : `Respaldo cargado: ${r.sucursales} sucursales, ${r.municipios} municipios y ${r.personas} personas nuevas. Lo que había antes quedó guardado y se recupera desde Bitácora.`);
      recargar();
    } catch (e) {
      setPorCargar(null);
      setErrorCarga(e instanceof Error ? e.message : 'No se pudo cargar el respaldo.');
    }
  };

  const q = busca.trim().toLowerCase();
  const lista = sucursales
    .filter((s) => verInactivas || s.activo)
    .filter((s) => !filtroMarca || s.marcaId === filtroMarca)
    .filter((s) => !filtroEstado || s.estado === filtroEstado)
    .filter((s) => !q || `${s.codigo} ${s.nombre} ${s.estado} ${municipioDe(s.municipioId)?.nombre ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
  const estadosConSucursal = [...new Set(sucursales.map((s) => s.estado).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

  return (
    <>
      <ImportarSucursales />
      <section className="card">
        <h2>Respaldo de datos</h2>
        <p className="mute">Descarga tus sucursales, municipios, catálogos y personal en <strong>{NOMBRE_ARCHIVO_SEMILLA}</strong>. Con <strong>Cargar respaldo</strong> lo pasas a otro navegador (por ejemplo, la versión en línea) sin publicarlo en internet.</p>
        <div className="row acciones">
          <button className="pri" onClick={exportar}>Exportar datos</button>
          <label className="sec boton-archivo-res">
            Cargar respaldo
            <input type="file" accept=".json,application/json" onChange={(e) => { elegirRespaldo(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {inactivas.length > 0 && !confirmarBorrar && (
            <button className="sec" onClick={() => setConfirmarBorrar(true)}>Eliminar inactivas ({inactivas.length})</button>
          )}
        </div>
        {errorCarga && <p className="err" role="alert">{errorCarga}</p>}
        {porCargar && (
          <div className="err" role="alert">
            <p>
              Respaldo del {new Date(porCargar.exportadoEn).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}: {porCargar.sucursales.length} sucursales,
              {' '}{porCargar.municipios.length} municipios y {porCargar.usuarios?.length ?? 0} personas.
              {usaBaseDeDatos
                ? 'Se agregan o actualizan (por código y nombre) sucursales, municipios y catálogos; no se borra nada. El personal que no exista se agrega y luego le asignas una contraseña temporal. ¿Continuar?'
                : 'Reemplazará las sucursales, municipios y catálogos de este navegador; el personal que no exista se agrega. ¿Continuar?'}
            </p>
            <div className="row acciones">
              <button className="pri" onClick={cargarRespaldo}>Sí, cargar</button>
              <button className="sec" onClick={() => setPorCargar(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {confirmarBorrar && (
          <div className="err" role="alert">
            <p>Se borrarán definitivamente {inactivas.length} sucursales inactivas. Las que tengan visitas registradas se conservan. ¿Continuar?</p>
            <div className="row acciones">
              <button className="pri" onClick={eliminarInactivas}>Sí, eliminar</button>
              <button className="sec" onClick={() => setConfirmarBorrar(false)}>Cancelar</button>
            </div>
          </div>
        )}
      </section>
      <section className="card">
        <h2>{editando ? `Editar ${editando.codigo}` : 'Dar de alta sucursal'}</h2>
        <div className="form">
          <div>
            <label htmlFor="s-mar">Marca</label>
            <select id="s-mar" value={form.marcaId} onChange={(e) => {
              const marcaId = +e.target.value;
              setForm({ ...form, marcaId, numero: editando ? form.numero : numeroDeCodigo(siguienteCodigo(marcaId, sucursales)) });
            }}>
              {MARCAS.map((m) => <option key={m.id} value={m.id}>{m.nombre} ({m.prefijo})</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="s-num">Código</label>
            <div className="codigo">
              <span className="prefijo" aria-hidden="true">{prefijoDe(form.marcaId)}-</span>
              <input
                id="s-num"
                inputMode="numeric"
                maxLength={3}
                aria-label={`Número de sucursal; el código queda ${codigo}`}
                value={numeroMostrado}
                onChange={(e) => setForm({ ...form, numero: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                onBlur={() => form.numero && setForm({ ...form, numero: form.numero.padStart(3, '0') })}
              />
            </div>
          </div>
          <div className="ancho2">
            <label htmlFor="s-nom">Nombre real de la sucursal</label>
            <div className="codigo">
              <span className="prefijo" aria-hidden="true">{nombreDe(MARCAS, form.marcaId)}</span>
              <input
                id="s-nom"
                aria-label={`Nombre después de ${nombreDe(MARCAS, form.marcaId)}`}
                placeholder="Ej. Minerva"
                value={form.resto}
                onChange={(e) => setForm({ ...form, resto: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label htmlFor="s-est">Estado</label>
            <select id="s-est" value={form.estado} onChange={(e) => { setForm({ ...form, estado: e.target.value, municipioId: 0 }); setNuevoMun(null); setErrMun([]); }}>
              <option value="">Elige el estado</option>
              {ESTADOS_MX.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="s-mun">{etiqueta}</label>
            {nuevoMun === null ? (
              <select
                id="s-mun"
                value={form.municipioId}
                disabled={!form.estado}
                onChange={(e) => (e.target.value === 'nuevo' ? setNuevoMun('') : setForm({ ...form, municipioId: +e.target.value }))}
              >
                <option value={0}>{form.estado ? `Elige ${etiqueta.toLowerCase()}` : 'Primero elige el estado'}</option>
                {municipiosDelEstado.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                {form.estado && <option value="nuevo">+ Agregar {etiqueta.toLowerCase()}…</option>}
              </select>
            ) : (
              <div className="con-boton">
                <input
                  id="s-mun"
                  autoFocus
                  placeholder={`Nueva ${etiqueta.toLowerCase()} en ${form.estado}`}
                  value={nuevoMun}
                  onChange={(e) => { setNuevoMun(e.target.value); setErrMun([]); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') agregarMunicipio(); if (e.key === 'Escape') setNuevoMun(null); }}
                />
                <button type="button" className="sec sm" onClick={agregarMunicipio}>Agregar</button>
                <button type="button" className="sec sm" onClick={() => { setNuevoMun(null); setErrMun([]); }} aria-label="Cancelar">×</button>
              </div>
            )}
            {nuevoMun && !errMun.length && <p className="mute">Se guardará como: {normalizarNombre(nuevoMun)}</p>}
          </div>
        </div>
        {errMun.length > 0 && <div className="err" role="alert"><ul className="errores">{errMun.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        {errores.length > 0 && (
          <div className="err" role="alert"><ul className="errores">{errores.map((e) => <li key={e}>{e}</li>)}</ul></div>
        )}
        <div className="row acciones">
          <button className="pri" onClick={guardar}>{editando ? 'Guardar cambios' : 'Dar de alta'}</button>
          {editando && <button className="sec" onClick={limpiar}>Cancelar edición</button>}
          <span className="mute">Quedará: <strong>{codigo} · {armarNombreSucursal(form.marcaId, form.resto)}</strong></span>
        </div>
      </section>

      {aviso && <p className="okb" role="status">{aviso}</p>}

      <div className="row filtros">
        <h2 className="grow">Sucursales · {lista.length}</h2>
        <input className="buscar" aria-label="Buscar sucursal" placeholder="Buscar código, nombre o municipio" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Filtrar por marca" value={filtroMarca} onChange={(e) => setFiltroMarca(+e.target.value)}>
          <option value={0}>Todas las marcas</option>
          {MARCAS.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
        <select aria-label="Filtrar por estado" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {estadosConSucursal.map((x) => <option key={x}>{x}</option>)}
        </select>
        <label className="ck inline"><input type="checkbox" checked={verInactivas} onChange={(e) => setVerInactivas(e.target.checked)} />Ver inactivas</label>
      </div>

      <table className="stack">
        <thead><tr><th>Código</th><th>Nombre</th><th>Marca</th><th>Estado</th><th>Municipio / alcaldía</th><th>Situación</th><th>Acciones</th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={7} className="mute">Sin sucursales con estos filtros.</td></tr>}
          {lista.map((s) => (
            <tr key={s.id} className={`${s.activo ? '' : 'inactivo'}${s.codigo === resaltado ? ' nuevo' : ''}`}>
              <td data-l="Código"><strong>{s.codigo}</strong></td>
              <td data-l="Nombre">{s.nombre}</td>
              <td data-l="Marca">{nombreDe(MARCAS, s.marcaId)}</td>
              <td data-l="Estado">{s.estado || <span className="aviso-txt">Falta</span>}</td>
              <td data-l="Municipio">{municipioDe(s.municipioId)?.nombre ?? <span className="aviso-txt">Falta capturar</span>}</td>
              <td data-l="Situación"><span className={`chip ${s.activo ? 'chip-cerrada' : 'chip-cancelada'}`}>{s.activo ? 'Activa' : 'Inactiva'}</span></td>
              <td data-l="Acciones">
                <div className="row">
                  <button className="sec sm" onClick={() => {
                    setEditando(s);
                    setForm({ marcaId: s.marcaId, numero: numeroDeCodigo(s.codigo), resto: restoNombreSucursal(s.marcaId, s.nombre), estado: s.estado, municipioId: s.municipioId });
                    setErrores([]); setAviso(''); setNuevoMun(null); setErrMun([]);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}>Editar</button>
                  <button className="sec sm" onClick={() => cambiarActivo(s)}>{s.activo ? 'Desactivar' : 'Reactivar'}</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">Desactivar no borra la sucursal: conserva su historial y deja de aparecer al programar visitas. Los municipios que agregues quedan disponibles para las demás sucursales del mismo estado.</p>
    </>
  );
}
