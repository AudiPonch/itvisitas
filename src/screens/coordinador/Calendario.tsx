import { useState } from 'react';
import { Chip } from '../../components/Chip';
import { DatePicker } from '../../components/DatePicker';
import { TimePicker } from '../../components/TimePicker';
import { Modal } from '../../components/Modal';
import { api } from '../../data/api';
import { MARCAS, nombreDe, TIPOS_VISITA } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { fechaCorta, hora, HOY, numero } from '../../logic/formato';
import { cancelar, duracionMin, promedio, reprogramar } from '../../logic/reglas';
import type { EstadoVisita, Usuario, Visita } from '../../types';

interface Props {
  usuario: Usuario;
  visitas: Visita[];
  onCambio: () => void;
}

const ESTADOS: EstadoVisita[] = ['Programada', 'Reprogramada', 'En curso', 'Cerrada', 'Cancelada'];

type Dialogo = { tipo: 'reprogramar' | 'cancelar'; visita: Visita } | null;

/** Pantalla del coordinador: programar, editar, reprogramar y cancelar (CRUD). */
export function Calendario({ usuario, visitas, onCambio }: Props) {
  const { sucursalDe, usuarioDe, usuarios, ingenierosActivos, sucursalesActivas } = useDatos();
  const formVacio = { sucursalId: sucursalesActivas[0]?.id ?? 0, ingenieroId: ingenierosActivos[0]?.id ?? 0, tipoVisitaId: 1, fechaProgramada: HOY, horaProgramada: '09:00' };
  const [form, setForm] = useState(formVacio);
  const [editando, setEditando] = useState<Visita | null>(null);
  const [avisoFolio, setAvisoFolio] = useState('');
  // Filtros combinables: se aplican todos a la vez, a la lista y a las estadísticas.
  const filtrosVacios = { marcaId: 0, ingenieroId: 0, sucursal: '', estado: '' as EstadoVisita | '' };
  const [filtros, setFiltros] = useState(filtrosVacios);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [dlg, setDlg] = useState({ fecha: '', hora: '', motivo: '', error: '' });

  const busca = filtros.sucursal.trim().toLowerCase();
  const filtradas = visitas
    .filter((v) => !filtros.marcaId || sucursalDe(v.sucursalId).marcaId === filtros.marcaId)
    .filter((v) => !filtros.ingenieroId || v.ingenieroId === filtros.ingenieroId)
    .filter((v) => { const s = sucursalDe(v.sucursalId); return !busca || `${v.folio} ${s.codigo} ${s.nombre}`.toLowerCase().includes(busca); })
    .filter((v) => !filtros.estado || v.estado === filtros.estado);
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(filtrosVacios);
  // Ingenieros que se pueden elegir: los activos y los que ya tienen visitas (aunque estén de baja).
  const ingenierosFiltro = usuarios
    .filter((u) => u.rol === 'Ingeniero' && (u.activo || visitas.some((v) => v.ingenieroId === u.id)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  const cerradas = filtradas.filter((v) => v.estado === 'Cerrada');
  const durs = cerradas.map(duracionMin).filter((d): d is number => d !== null);
  const encs = cerradas.flatMap((v) => (v.encuesta ? [promedio(v.encuesta.calificaciones)!] : []));

  const lista = [...filtradas]
    .sort((a, b) => (a.fechaProgramada + a.horaProgramada).localeCompare(b.fechaProgramada + b.horaProgramada));

  const guardar = async () => {
    if (!form.fechaProgramada || !form.horaProgramada || !form.sucursalId || !form.ingenieroId) return;
    const datos = { ...form };
    if (editando) {
      await api.guardarVisita({ ...editando, ...datos }, usuario.id, 'cambio', `${editando.folio} · editada: ${sucursalDe(datos.sucursalId).nombre}`);
      setAvisoFolio(`Visita ${editando.folio} actualizada.`);
      setEditando(null);
    } else {
      const v = await api.crearVisita({ ...datos, coordinadorId: usuario.id }, usuario.id);
      setAvisoFolio(`Visita programada con el folio ${v.folio}.`);
    }
    setForm(formVacio);
    onCambio();
  };

  const abrirDialogo = (tipo: 'reprogramar' | 'cancelar', visita: Visita) => {
    setDlg({ fecha: visita.fechaProgramada, hora: visita.horaProgramada, motivo: '', error: '' });
    setDialogo({ tipo, visita });
  };

  const confirmarDialogo = async () => {
    if (!dialogo) return;
    const v = dialogo.visita;
    const r = dialogo.tipo === 'reprogramar' ? reprogramar(v, dlg.fecha, dlg.hora, dlg.motivo) : cancelar(v, dlg.motivo);
    if (!r.ok) return setDlg({ ...dlg, error: r.error });
    const detalle = dialogo.tipo === 'reprogramar'
      ? `${v.fechaProgramada} ${v.horaProgramada} → ${dlg.fecha} ${dlg.hora}: ${dlg.motivo}`
      : `Cancelada: ${dlg.motivo}`;
    await api.guardarVisita(r.valor, usuario.id, dialogo.tipo === 'reprogramar' ? 'reprogramacion' : 'baja', detalle);
    setDialogo(null);
    onCambio();
  };

  return (
    <>
      <section className="card filtros-card">
        <div className="row filtros">
          <h2 className="grow">Filtros</h2>
          {hayFiltros && <button className="sec sm" onClick={() => setFiltros(filtrosVacios)}>Quitar filtros</button>}
        </div>
        <div className="form filtros-grid">
          <div>
            <label htmlFor="f-ing">Ingeniero</label>
            <select id="f-ing" value={filtros.ingenieroId} onChange={(e) => setFiltros({ ...filtros, ingenieroId: +e.target.value })}>
              <option value={0}>Todos los ingenieros</option>
              {ingenierosFiltro.map((u) => <option key={u.id} value={u.id}>{u.nombre}{u.activo ? '' : ' (baja)'}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="f-suc">Sucursal o folio</label>
            <input id="f-suc" placeholder="Ej. PP-001, Chapalita o F0000012" value={filtros.sucursal} onChange={(e) => setFiltros({ ...filtros, sucursal: e.target.value })} />
          </div>
          <div>
            <label htmlFor="f-mar">Marca</label>
            <select id="f-mar" value={filtros.marcaId} onChange={(e) => setFiltros({ ...filtros, marcaId: +e.target.value })}>
              <option value={0}>Todas las marcas</option>
              {MARCAS.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="f-est">Estado</label>
            <select id="f-est" value={filtros.estado} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value as EstadoVisita | '' })}>
              <option value="">Todos los estados</option>
              {ESTADOS.map((e) => <option key={e}>{e}</option>)}
            </select>
          </div>
        </div>
        <p className="mute resumen-filtro">
          {hayFiltros ? `Estadísticas de ${filtradas.length} de ${visitas.length} visitas con los filtros elegidos.` : `Estadísticas de todas las visitas (${visitas.length}).`}
        </p>
      </section>

      <div className="kpis">
        <div><strong>{filtradas.filter((v) => v.estado === 'Programada' || v.estado === 'Reprogramada').length}</strong><small>Por realizar</small></div>
        <div><strong>{filtradas.filter((v) => v.estado === 'En curso').length}</strong><small>En curso</small></div>
        <div><strong>{cerradas.length}</strong><small>Cerradas</small></div>
        <div><strong>{numero(promedio(durs))}</strong><small>Duración prom. (min)</small></div>
        <div><strong>{numero(promedio(encs))}</strong><small>Satisfacción prom. (1–5)</small></div>
      </div>

      <section className="card">
        <h2>{editando ? `Editar visita ${editando.folio}` : 'Programar visita'}</h2>
        <div className="form">
          <div>
            <label htmlFor="a-suc">Sucursal</label>
            <select id="a-suc" value={form.sucursalId} onChange={(e) => setForm({ ...form, sucursalId: +e.target.value })}>
              {sucursalesActivas.map((s) => <option key={s.id} value={s.id}>{s.codigo} · {s.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="a-ing">Ingeniero</label>
            <select id="a-ing" value={form.ingenieroId} onChange={(e) => setForm({ ...form, ingenieroId: +e.target.value })}>
              {ingenierosActivos.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="a-tip">Tipo</label>
            <select id="a-tip" value={form.tipoVisitaId} onChange={(e) => setForm({ ...form, tipoVisitaId: +e.target.value })}>
              {TIPOS_VISITA.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="a-fec">Fecha</label>
            <DatePicker id="a-fec" valor={form.fechaProgramada} minimo={editando ? undefined : HOY} onCambio={(f) => setForm({ ...form, fechaProgramada: f })} />
          </div>
          <div>
            <label htmlFor="a-hor">Hora</label>
            <TimePicker id="a-hor" valor={form.horaProgramada} onCambio={(h) => setForm({ ...form, horaProgramada: h })} />
          </div>
          <div>
            <span className="lbl">Folio</span>
            <p className="folio-auto" aria-live="polite">{editando ? editando.folio : 'Se asigna al agregar'}</p>
          </div>
        </div>
        <div className="row acciones">
          <button className="pri" onClick={guardar}>{editando ? 'Guardar cambios' : 'Agregar'}</button>
          {editando && <button className="sec" onClick={() => { setEditando(null); setForm(formVacio); }}>Cancelar edición</button>}
        </div>
        {avisoFolio && <p className="okb" role="status">{avisoFolio}</p>}
      </section>

      <div className="row filtros">
        <h2 className="grow">Visitas · {lista.length}</h2>
      </div>
      {lista.length === 0 && <p className="mute">No hay visitas con estos filtros.</p>}

      <table className="stack">
        <thead>
          <tr><th>Folio</th><th>Fecha</th><th>Sucursal</th><th>Ingeniero</th><th>Tipo</th><th>Estado</th><th>Inicio → fin</th><th>Acciones</th></tr>
        </thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={8} className="mute">Sin visitas con estos filtros.</td></tr>}
          {lista.map((v) => {
            const editable = v.estado === 'Programada' || v.estado === 'Reprogramada';
            const dur = duracionMin(v);
            return (
              <tr key={v.id}>
                <td data-l="Folio" className="n folio">{v.folio}</td>
                <td data-l="Fecha">{fechaCorta(v.fechaProgramada)} {v.horaProgramada}</td>
                <td data-l="Sucursal">{sucursalDe(v.sucursalId).codigo} · {sucursalDe(v.sucursalId).nombre}</td>
                <td data-l="Ingeniero">{usuarioDe(v.ingenieroId)?.nombre}{usuarioDe(v.ingenieroId)?.activo === false && editable && <><br /><span className="aviso-txt">Dado de baja: reasigna</span></>}</td>
                <td data-l="Tipo">{nombreDe(TIPOS_VISITA, v.tipoVisitaId)}</td>
                <td data-l="Estado"><Chip estado={v.estado} />{v.motivo && <><br /><span className="mute">{v.motivo}</span></>}</td>
                <td data-l="Inicio → fin" className="n">{hora(v.horaInicio)} → {hora(v.horaFin)}{dur !== null ? ` · ${dur} min` : ''}</td>
                <td data-l="Acciones">
                  {editable ? (
                    <div className="row">
                      <button className="sec sm" onClick={() => {
                        setEditando(v);
                        setForm({ sucursalId: v.sucursalId, ingenieroId: v.ingenieroId, tipoVisitaId: v.tipoVisitaId, fechaProgramada: v.fechaProgramada, horaProgramada: v.horaProgramada });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}>Editar</button>
                      <button className="sec sm" onClick={() => abrirDialogo('reprogramar', v)}>Reprogramar</button>
                      <button className="sec sm" onClick={() => abrirDialogo('cancelar', v)}>Cancelar</button>
                    </div>
                  ) : (
                    <span className="mute">{v.estado === 'En curso' ? 'En sitio' : 'Bloqueada'}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">Cancelar es un borrado lógico: la visita se conserva con su motivo y queda en la bitácora.</p>

      <Modal titulo={dialogo?.tipo === 'reprogramar' ? 'Reprogramar visita' : 'Cancelar visita'} abierto={!!dialogo} onCerrar={() => setDialogo(null)}>
        {dialogo?.tipo === 'reprogramar' && (
          <div className="row">
            <div className="grow">
              <label htmlFor="d-fec">Nueva fecha</label>
              <DatePicker id="d-fec" valor={dlg.fecha} minimo={HOY} onCambio={(f) => setDlg({ ...dlg, fecha: f })} />
            </div>
            <div className="grow">
              <label htmlFor="d-hor">Nueva hora</label>
              <TimePicker id="d-hor" valor={dlg.hora} onCambio={(h) => setDlg({ ...dlg, hora: h })} />
            </div>
          </div>
        )}
        <label htmlFor="d-mot">Motivo (obligatorio)</label>
        <textarea id="d-mot" rows={3} value={dlg.motivo} onChange={(e) => setDlg({ ...dlg, motivo: e.target.value })} />
        {dlg.error && <p className="err" role="alert">{dlg.error}</p>}
        <div className="row acciones end">
          <button className="sec" onClick={() => setDialogo(null)}>Volver</button>
          <button className="pri" onClick={confirmarDialogo}>Confirmar</button>
        </div>
      </Modal>
    </>
  );
}
