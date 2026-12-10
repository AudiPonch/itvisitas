import { useMemo, useState } from 'react';
import { BotonPdf, guardarArchivo } from '../components/BotonPdf';
import { BotonCalendario } from '../components/BotonCalendario';
import { Chip } from '../components/Chip';
import { nombreDe, TIPOS_VISITA } from '../data/catalogos';
import { useDatos } from '../data/DatosContext';
import { dinero, totalVisita } from '../logic/costos';
import { fechaLocal, hora, numero } from '../logic/formato';
import {
  calificacion, ESTADOS_FILTRO, filtrarHistorial, historialCsv, PERIODOS, resumenHistorial, type FiltroEstado, type Periodo,
} from '../logic/historial';
import { duracionMin } from '../logic/reglas';
import type { Visita } from '../types';

interface Props {
  visitas: Visita[];
  /** Solo para el ingeniero: abrir su visita. */
  onAbrir?: (id: number) => void;
}

const fecha = (yyyyMmDd: string) =>
  new Date(`${yyyyMmDd}T12:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Historial de visitas con filtros, resumen, PDF por visita y exportación a Excel.
 * Administración y coordinación ven a todos los ingenieros; cada ingeniero ve solo las suyas.
 */
export function Historial({ visitas, onAbrir }: Props) {
  const { usuario, usuarios, sucursalDe, usuarioDe } = useDatos();
  const esIngeniero = usuario.rol === 'Ingeniero';
  const [ingenieroId, setIngenieroId] = useState(0);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [estado, setEstado] = useState<FiltroEstado>('todas');
  const [texto, setTexto] = useState('');

  const propias = esIngeniero ? visitas.filter((v) => v.ingenieroId === usuario.id) : visitas;
  // Ingenieros con visitas (también los dados de baja, para no perder su historial).
  const ingenieros = useMemo(() => {
    const ids = new Set(visitas.map((v) => v.ingenieroId));
    return usuarios.filter((u) => ids.has(u.id)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [visitas, usuarios]);

  const lista = filtrarHistorial(propias, { ingenieroId: esIngeniero ? 0 : ingenieroId, periodo, estado, texto }, sucursalDe);
  const r = resumenHistorial(lista);
  const nombreIng = (id: number) => usuarioDe(id)?.nombre ?? '—';

  const exportar = () => {
    const csv = historialCsv(lista, sucursalDe, nombreIng, (id) => nombreDe(TIPOS_VISITA, id));
    const quien = esIngeniero ? `_${usuario.nombre.split(' ')[0]}` : ingenieroId ? `_${nombreIng(ingenieroId).split(' ')[0]}` : '';
    guardarArchivo(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `Historial_visitas${quien}_${fechaLocal()}.csv`);
  };

  return (
    <>
      <div className="kpis">
        <div><strong>{r.total}</strong><small>Visitas</small></div>
        <div><strong>{r.cerradas}</strong><small>Cerradas</small></div>
        <div><strong>{r.fallas}</strong><small>Fallas atendidas</small></div>
        <div><strong>{numero(r.duracionProm)}</strong><small>Duración prom. (min)</small></div>
        <div><strong>{numero(r.satisfaccionProm)}</strong><small>Satisfacción prom. (1–5)</small></div>
        <div><strong>{dinero(r.costoTotal)}</strong><small>Costo total</small></div>
      </div>

      <section className="card filtros-card">
        <div className="row filtros historial-filtros">
          <h2 className="grow">{esIngeniero ? 'Mi historial' : 'Historial de visitas'} · {lista.length}</h2>
          {!esIngeniero && (
            <select aria-label="Ingeniero" value={ingenieroId} onChange={(e) => setIngenieroId(+e.target.value)}>
              <option value={0}>Todos los ingenieros</option>
              {ingenieros.map((u) => <option key={u.id} value={u.id}>{u.nombre}{u.activo ? '' : ' (baja)'}</option>)}
            </select>
          )}
          <select aria-label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
            {PERIODOS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
          <select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value as FiltroEstado)}>
            {ESTADOS_FILTRO.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
          <input className="buscar" aria-label="Buscar" placeholder="Buscar folio o sucursal" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button className="sec" onClick={exportar} disabled={!lista.length}>Exportar a Excel</button>
        </div>
      </section>

      <table className="stack">
        <thead>
          <tr>
            <th>Folio</th><th>Fecha</th><th>Sucursal</th>{!esIngeniero && <th>Ingeniero</th>}<th>Tipo</th><th>Estado</th>
            <th>Trabajo</th><th>Fallas</th><th>Encuesta</th><th>Total</th><th>Reporte</th>
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={esIngeniero ? 10 : 11} className="mute">Sin visitas con estos filtros.</td></tr>}
          {lista.map((v) => {
            const s = sucursalDe(v.sucursalId);
            const dur = duracionMin(v);
            const cal = calificacion(v);
            return (
              <tr key={v.id}>
                <td data-l="Folio" className="n folio">{v.folio}</td>
                <td data-l="Fecha">{fecha(v.fechaProgramada)} {v.horaProgramada}</td>
                <td data-l="Sucursal">{s.codigo} · {s.nombre}</td>
                {!esIngeniero && <td data-l="Ingeniero">{nombreIng(v.ingenieroId)}</td>}
                <td data-l="Tipo">{nombreDe(TIPOS_VISITA, v.tipoVisitaId)}</td>
                <td data-l="Estado"><Chip estado={v.estado} />{v.motivo && <><br /><span className="mute">{v.motivo}</span></>}</td>
                <td data-l="Trabajo" className="n">{v.horaInicio ? `${hora(v.horaInicio)} → ${hora(v.horaFin)}` : '—'}{dur !== null ? ` · ${dur} min` : ''}</td>
                <td data-l="Fallas" title={v.fallas.map((f) => f.problema).join(', ')}>{v.fallas.length || '—'}</td>
                <td data-l="Encuesta">{cal === null ? <span className="mute">—</span> : `${numero(cal)} / 5`}</td>
                <td data-l="Total" className="n" title={v.costos ? `Uber ${dinero(v.costos.uber)} · Servicio ${dinero(v.costos.servicio)} · Productos ${v.costos.productos.length}` : ''}>
                  {totalVisita(v) ? dinero(totalVisita(v)) : <span className="mute">—</span>}
                </td>
                <td data-l="Reporte">
                  <div className="row">
                    {onAbrir && <button className="sec sm" onClick={() => onAbrir(v.id)}>Ver</button>}
                    <BotonPdf visita={v} />
                    <BotonCalendario visita={v} texto="Calendar" />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">El PDF de cada visita cerrada incluye checklist, fallas, fotos, firmas, encuesta y costos. «Exportar a Excel» descarga la lista que ves, con los filtros aplicados.</p>
    </>
  );
}
