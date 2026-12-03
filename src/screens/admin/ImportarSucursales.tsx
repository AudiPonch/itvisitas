import { useState } from 'react';
import { api } from '../../data/api';
import { useDatos } from '../../data/DatosContext';
import { leerCsv, PLANTILLA, revisarImportacion, type ResultadoFila } from '../../logic/importacion';

const ETIQUETA: Record<ResultadoFila['accion'], string> = { crear: 'Nueva', actualizar: 'Actualiza', omitir: 'Se omite', error: 'Error' };
const CLASE: Record<ResultadoFila['accion'], string> = { crear: 'chip-cerrada', actualizar: 'chip-reprogramada', omitir: 'chip-cancelada', error: 'chip-error' };

/** Importa sucursales desde un CSV con vista previa: nada se guarda hasta confirmar. */
export function ImportarSucursales() {
  const { usuario: yo, sucursales, recargar } = useDatos();
  const [archivo, setArchivo] = useState('');
  const [tabla, setTabla] = useState<string[][]>([]);
  const [actualizar, setActualizar] = useState(true);
  const [filtro, setFiltro] = useState<ResultadoFila['accion'] | ''>('');
  const [hecho, setHecho] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const { resultados, errorGeneral } = tabla.length ? revisarImportacion(tabla, sucursales, actualizar) : { resultados: [], errorGeneral: undefined };
  const cuenta = (a: ResultadoFila['accion']) => resultados.filter((r) => r.accion === a).length;
  const aplicables = resultados.filter((r) => r.accion === 'crear' || r.accion === 'actualizar');
  const visibles = resultados.filter((r) => !filtro || r.accion === filtro);

  const leer = async (f: File) => {
    setHecho('');
    setArchivo(f.name);
    setTabla(leerCsv(await f.text()));
  };

  const importar = async () => {
    setOcupado(true);
    try {
      const r = await api.importarSucursales(aplicables.map((x) => x.datos!), yo.id);
      setHecho(`Listo: ${r.creadas} sucursales nuevas, ${r.actualizadas} actualizadas y ${r.municipiosNuevos} municipios agregados.`);
      setTabla([]);
      setArchivo('');
      recargar();
    } finally {
      setOcupado(false);
    }
  };

  const plantilla = () => {
    const url = URL.createObjectURL(new Blob([PLANTILLA], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'plantilla_sucursales.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <details className="card importar">
      <summary><strong>Importar sucursales desde CSV</strong> <span className="mute">· para dar de alta muchas a la vez</span></summary>
      <p className="mute">
        Columnas: <code>marca, codigo, sucursal, municipio, estado, activa, nota</code>. La marca pone el prefijo (PP, PB, BRB) y el inicio del nombre,
        igual que al darlas de alta a mano. Nada se guarda hasta que confirmes.
      </p>
      <div className="row">
        <label className="sec boton-archivo">
          Elegir archivo CSV
          <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) leer(f); }} />
        </label>
        <button className="sec sm" onClick={plantilla}>Descargar plantilla</button>
        <label className="ck inline"><input type="checkbox" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} />Actualizar las que ya existen (mismo código)</label>
      </div>
      {archivo && <p className="mute">Archivo: <strong>{archivo}</strong> · {resultados.length} filas</p>}
      {errorGeneral && <p className="err" role="alert">{errorGeneral}</p>}
      {hecho && <p className="okb" role="status">{hecho}</p>}

      {resultados.length > 0 && (
        <>
          <div className="row resumen-imp" role="group" aria-label="Filtrar vista previa">
            <button className={`sec sm${filtro === '' ? ' activo' : ''}`} onClick={() => setFiltro('')}>Todas · {resultados.length}</button>
            {(['crear', 'actualizar', 'omitir', 'error'] as const).map((a) => cuenta(a) > 0 && (
              <button key={a} className={`sec sm${filtro === a ? ' activo' : ''}`} onClick={() => setFiltro(a)}>{ETIQUETA[a]} · {cuenta(a)}</button>
            ))}
          </div>
          <div className="scroll tabla-imp">
            <table className="stack">
              <thead><tr><th>Línea</th><th>Resultado</th><th>Código</th><th>Nombre</th><th>Municipio, estado</th><th>Activa</th><th>Detalle</th></tr></thead>
              <tbody>
                {visibles.map((r) => (
                  <tr key={r.linea}>
                    <td data-l="Línea" className="n">{r.linea}</td>
                    <td data-l="Resultado"><span className={`chip ${CLASE[r.accion]}`}>{ETIQUETA[r.accion]}</span></td>
                    <td data-l="Código" className="n">{r.datos?.codigo ?? "—"}</td>
                    <td data-l="Nombre">{r.datos?.nombre ?? '—'}</td>
                    <td data-l="Ubicación">{r.datos ? [r.datos.municipio, r.datos.estado].filter(Boolean).join(', ') || <span className="aviso-txt">Falta capturar</span> : '—'}</td>
                    <td data-l="Activa">{r.datos ? (r.datos.activo ? 'Sí' : 'No') : '—'}</td>
                    <td data-l="Detalle" className="detalle-imp">
                      {r.errores.map((e) => <div key={e} className="txt-error">{e}</div>)}
                      {r.avisos.map((a) => <div key={a} className="mute">{a}</div>)}
                      {r.nota && <div className="mute">Nota: {r.nota}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row acciones">
            <button className="pri" disabled={!aplicables.length || ocupado} onClick={importar}>
              {ocupado ? 'Importando…' : `Importar ${aplicables.length} sucursales`}
            </button>
            <button className="sec" onClick={() => { setTabla([]); setArchivo(''); }}>Cancelar</button>
            {cuenta('error') > 0 && <span className="mute">Las {cuenta('error')} filas con error no se importan; corrígelas en el archivo y vuelve a cargarlo.</span>}
          </div>
        </>
      )}
    </details>
  );
}
