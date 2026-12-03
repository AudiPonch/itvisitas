import { useState, type ReactNode } from 'react';
import { api } from '../../data/api';
import { TIPOS_VISITA } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { bloqueoEliminar, opcionesDe, puedeEliminarPaso } from '../../logic/catalogosFallas';
import { normalizarTexto, validarElemento } from '../../logic/validaciones';

interface Fila { id: number; nombre: string; extra?: string }

interface ListaProps {
  titulo: string;
  ayuda: string;
  filas: Fila[];
  ordenable?: boolean;
  /** Para listas que agrupan a otra (problemas): fila elegida. */
  seleccionado?: number;
  onSeleccionar?: (id: number) => void;
  onAgregar: (texto: string) => Promise<void>;
  onRenombrar: (id: number, texto: string) => Promise<void>;
  /** Devuelve un aviso si no se puede eliminar. */
  onEliminar: (id: number) => Promise<string | void>;
  /** Texto extra de la confirmación (por ejemplo, cuántas opciones se van con el problema). */
  advertencia?: (id: number) => string;
  onMover?: (id: number, dir: -1 | 1) => Promise<void>;
  /** Reemplaza el título (por ejemplo, el selector de tipo de falla). */
  encabezado?: ReactNode;
}

/** Lista editable: agregar, renombrar, ordenar y eliminar definitivamente (con confirmación). */
function ListaEditable({ titulo, ayuda, filas, ordenable, seleccionado, onSeleccionar, onAgregar, onRenombrar, onEliminar, advertencia, onMover, encabezado }: ListaProps) {
  const [nuevo, setNuevo] = useState('');
  const [editando, setEditando] = useState<number | null>(null);
  const [confirmando, setConfirmando] = useState<number | null>(null);
  const [texto, setTexto] = useState('');
  const [errores, setErrores] = useState<string[]>([]);

  const agregar = async () => {
    const e = validarElemento(nuevo, filas);
    if (e.length) return setErrores(e);
    await onAgregar(nuevo);
    setNuevo(''); setErrores([]);
  };
  const renombrar = async (id: number) => {
    const e = validarElemento(texto, filas, id);
    if (e.length) return setErrores(e);
    await onRenombrar(id, texto);
    setEditando(null); setErrores([]);
  };
  const eliminar = async (id: number) => {
    const aviso = await onEliminar(id);
    setConfirmando(null);
    setErrores(aviso ? [aviso] : []);
  };

  return (
    <section className="card lista-cat">
      {encabezado ?? (
        <>
          <h3>{titulo} · {filas.length}</h3>
          {ayuda && <p className="mute">{ayuda}</p>}
        </>
      )}
      {filas.length === 0 && <p className="mute">Todavía no hay elementos. Agrega el primero abajo.</p>}
      <ol className="items">
        {filas.map((f, i) => (
          <li key={f.id} className={seleccionado === f.id ? 'sel' : ''}>
            {editando === f.id ? (
              <div className="con-boton grow">
                <input aria-label={`Editar ${f.nombre}`} autoFocus value={texto}
                  onChange={(e) => { setTexto(e.target.value); setErrores([]); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') renombrar(f.id); if (e.key === 'Escape') setEditando(null); }} />
                <button className="pri sm" onClick={() => renombrar(f.id)}>Guardar</button>
                <button className="sec sm" onClick={() => { setEditando(null); setErrores([]); }}>Cancelar</button>
              </div>
            ) : confirmando === f.id ? (
              <div className="confirmar-item grow" role="alert">
                <span className="grow">¿Eliminar <strong>{f.nombre}</strong> definitivamente?{advertencia?.(f.id) ? ` ${advertencia(f.id)}` : ''}</span>
                <div className="row acciones-item">
                  <button className="pri sm" onClick={() => eliminar(f.id)}>Sí, eliminar</button>
                  <button className="sec sm" onClick={() => setConfirmando(null)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <>
                {onSeleccionar ? (
                  <button className="nombre-sel grow" aria-pressed={seleccionado === f.id} onClick={() => onSeleccionar(f.id)}>
                    {f.nombre}{f.extra && <span className="mute"> · {f.extra}</span>}
                  </button>
                ) : (
                  <span className="grow">{f.nombre}{f.extra && <span className="mute"> · {f.extra}</span>}</span>
                )}
                <div className="row acciones-item">
                  {ordenable && onMover && (
                    <>
                      <button className="sec sm icono" aria-label={`Subir ${f.nombre}`} disabled={i === 0} onClick={() => onMover(f.id, -1)}>↑</button>
                      <button className="sec sm icono" aria-label={`Bajar ${f.nombre}`} disabled={i === filas.length - 1} onClick={() => onMover(f.id, 1)}>↓</button>
                    </>
                  )}
                  <button className="sec sm" onClick={() => { setEditando(f.id); setTexto(f.nombre); setErrores([]); setConfirmando(null); }}>Editar</button>
                  <button className="sec sm peligro" onClick={() => { setConfirmando(f.id); setEditando(null); setErrores([]); }}>Eliminar</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="con-boton">
        <input aria-label={`Agregar a ${titulo}`} placeholder="Escribe para agregar…" value={nuevo}
          onChange={(e) => { setNuevo(e.target.value); setErrores([]); }} onKeyDown={(e) => e.key === 'Enter' && agregar()} />
        <button className="pri sm" onClick={agregar}>Agregar</button>
      </div>
      {nuevo.trim() && !errores.length && <p className="mute">Se guardará como: {normalizarTexto(nuevo)}</p>}
      {errores.length > 0 && <div className="err" role="alert"><ul className="errores">{errores.map((e) => <li key={e}>{e}</li>)}</ul></div>}
    </section>
  );
}

type ModoTipo = 'ver' | 'nuevo' | 'renombrar' | 'eliminar';

/** Encabezado del bloque de fallas: elegir, crear, renombrar o eliminar el tipo de falla. */
function SelectorTipo({ tipoId, onCambiar }: { tipoId?: number; onCambiar: (id: number | null) => void }) {
  const { usuario: yo, catalogos, recargar } = useDatos();
  const [modo, setModo] = useState<ModoTipo>('ver');
  const [texto, setTexto] = useState('');
  const [errores, setErrores] = useState<string[]>([]);
  const tipo = catalogos.problemas.find((p) => p.id === tipoId);
  const cuantas = (id: number) => opcionesDe(catalogos, id).length;
  const cerrar = () => { setModo('ver'); setErrores([]); };

  const guardar = async () => {
    const e = validarElemento(texto, catalogos.problemas, modo === 'renombrar' ? tipo?.id : undefined);
    if (e.length) return setErrores(e);
    if (modo === 'nuevo') onCambiar((await api.crearElemento('problemas', texto, yo.id)).id);
    else if (tipo) await api.renombrarElemento('problemas', tipo.id, texto, yo.id);
    recargar(); cerrar();
  };
  const eliminar = async () => {
    if (!tipo) return;
    const b = bloqueoEliminar(catalogos, 'problemas', tipo.id);
    if (b) return setErrores([b]);
    await api.eliminarElemento('problemas', tipo.id, yo.id);
    onCambiar(null); recargar(); cerrar();
  };

  return (
    <div className="selector-tipo">
      {modo === 'nuevo' || modo === 'renombrar' ? (
        <div className="con-boton">
          <input aria-label={modo === 'nuevo' ? 'Nuevo tipo de falla' : `Renombrar ${tipo?.nombre}`} autoFocus value={texto}
            placeholder="Ej. Impresión" onChange={(e) => { setTexto(e.target.value); setErrores([]); }}
            onKeyDown={(e) => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') cerrar(); }} />
          <button className="pri sm" onClick={guardar}>{modo === 'nuevo' ? 'Crear tipo' : 'Guardar'}</button>
          <button className="sec sm" onClick={cerrar}>Cancelar</button>
        </div>
      ) : modo === 'eliminar' && tipo ? (
        <div className="confirmar-item" role="alert">
          <span className="grow">¿Eliminar el tipo <strong>{tipo.nombre}</strong> definitivamente?{cuantas(tipo.id) ? ` También se eliminan sus ${cuantas(tipo.id)} opciones.` : ''}</span>
          <button className="pri sm" onClick={eliminar}>Sí, eliminar</button>
          <button className="sec sm" onClick={cerrar}>Cancelar</button>
        </div>
      ) : (
        <div className="row fila-tipo">
          <label htmlFor="tipo-falla">Tipo de falla</label>
          <select id="tipo-falla" value={tipo?.id ?? ''} onChange={(e) => onCambiar(+e.target.value)}>
            {catalogos.problemas.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({cuantas(p.id)})</option>)}
          </select>
          <div className="row acciones-item">
            <button className="sec sm" onClick={() => { setModo('nuevo'); setTexto(''); }}>+ Nuevo tipo</button>
            {tipo && <button className="sec sm" onClick={() => { setModo('renombrar'); setTexto(tipo.nombre); }}>Renombrar</button>}
            {tipo && <button className="sec sm peligro" onClick={() => setModo('eliminar')}>Eliminar tipo</button>}
          </div>
        </div>
      )}
      {errores.length > 0 && <div className="err" role="alert"><ul className="errores">{errores.map((e) => <li key={e}>{e}</li>)}</ul></div>}
    </div>
  );
}

/** Pestaña Catálogos (solo Administrador): checklist por tipo de visita y fallas (problema → opciones). */
export function Catalogos() {
  const { usuario: yo, catalogos, recargar } = useDatos();
  const [tipo, setTipo] = useState(TIPOS_VISITA[0].id);
  const [problemaSel, setProblemaSel] = useState<number | null>(null);

  const pasos = catalogos.checklist.filter((p) => p.tipoVisitaId === tipo).sort((a, b) => a.orden - b.orden);
  const problema = catalogos.problemas.find((p) => p.id === problemaSel) ?? catalogos.problemas[0];
  const opciones = problema ? opcionesDe(catalogos, problema.id) : [];

  return (
    <>
      <p className="nota-cat">
        Los cambios se ven de inmediato en las visitas <strong>nuevas o en curso</strong>. <strong>Editar</strong> corrige el texto también en el historial.
        {' '}<strong>Eliminar</strong> lo borra definitivamente del catálogo; las visitas ya registradas conservan el nombre que tenían.
      </p>

      <h2 className="titulo-seccion">Checklist por tipo de visita</h2>
      <div className="segmentos" role="tablist" aria-label="Tipo de visita">
        {TIPOS_VISITA.map((t) => (
          <button key={t.id} role="tab" aria-selected={tipo === t.id} onClick={() => setTipo(t.id)}>
            {t.nombre} · {catalogos.checklist.filter((p) => p.tipoVisitaId === t.id).length}
          </button>
        ))}
      </div>
      <ListaEditable
        key={tipo}
        titulo={`Pasos de ${TIPOS_VISITA.find((t) => t.id === tipo)!.nombre}`}
        ayuda="El orden de esta lista es el que ve el ingeniero en la visita."
        ordenable
        filas={pasos.map((p) => ({ id: p.id, nombre: p.descripcion }))}
        onAgregar={async (t) => { await api.crearPaso(tipo, t, yo.id); recargar(); }}
        onRenombrar={async (id, t) => { const p = pasos.find((x) => x.id === id)!; await api.guardarPaso({ ...p, descripcion: t }, yo.id); recargar(); }}
        onMover={async (id, dir) => { await api.moverPaso(id, dir, yo.id); recargar(); }}
        onEliminar={async (id) => {
          const p = pasos.find((x) => x.id === id)!;
          if (!puedeEliminarPaso(p, catalogos.checklist)) return 'Cada tipo de visita debe tener al menos un paso';
          await api.eliminarPaso(id, yo.id); recargar();
        }}
      />

      <h2 className="titulo-seccion">Fallas</h2>
      <div className="grid-fallas">
        <ListaEditable
          key={problema?.id ?? 0}
          titulo={`Opciones de ${problema?.nombre ?? ''}`}
          ayuda=""
          encabezado={<SelectorTipo tipoId={problema?.id} onCambiar={setProblemaSel} />}
          filas={opciones}
          onAgregar={async (t) => { if (problema) { await api.crearOpcion(problema.id, t, yo.id); recargar(); } }}
          onRenombrar={async (id, t) => { await api.renombrarElemento('opciones', id, t, yo.id); recargar(); }}
          onEliminar={async (id) => {
            const b = bloqueoEliminar(catalogos, 'opciones', id);
            if (b) return b;
            await api.eliminarElemento('opciones', id, yo.id); recargar();
          }}
        />
        <ListaEditable
          titulo="Causas raíz"
          ayuda="Por qué ocurrió. Base de la predicción de fallas."
          filas={catalogos.causas}
          onAgregar={async (t) => { await api.crearElemento('causas', t, yo.id); recargar(); }}
          onRenombrar={async (id, t) => { await api.renombrarElemento('causas', id, t, yo.id); recargar(); }}
          onEliminar={async (id) => {
            const b = bloqueoEliminar(catalogos, 'causas', id);
            if (b) return b;
            await api.eliminarElemento('causas', id, yo.id); recargar();
          }}
        />
      </div>
    </>
  );
}
