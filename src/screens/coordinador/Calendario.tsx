import { useEffect, useRef, useState } from 'react';
import { usePopover } from '../../components/usePopover';
import { BotonCalendario } from '../../components/BotonCalendario';
import { BotonPdf } from '../../components/BotonPdf';
import { Chip } from '../../components/Chip';
import { DatePicker } from '../../components/DatePicker';
import { TimePicker } from '../../components/TimePicker';
import { Modal } from '../../components/Modal';
import { api } from '../../data/api';
import { nombreDe, TIPOS_VISITA } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { dinero, totalVisita } from '../../logic/costos';
import { fechaCorta, fechaLocal, hora, horaMinima, numero, siguienteHorario, yaPaso } from '../../logic/formato';
import { cancelar, duracionMin, promedio, reprogramar } from '../../logic/reglas';
import type { EstadoVisita, Sucursal, Usuario, Visita } from '../../types';

interface Props {
  usuario: Usuario;
  visitas: Visita[];
  onCambio: () => void;
  /** Ingeniero ya elegido al venir de "Asignar caso" en Personal. */
  ingenieroInicial?: number | null;
}

const PENDIENTES: EstadoVisita[] = ['Programada', 'Reprogramada', 'En curso'];

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Sucursal con buscador propio (mismo diseño que la app): se escribe el código o parte del nombre y se elige. */
export function BuscaSucursal({ valor, opciones, onCambio }: { valor: number; opciones: Sucursal[]; onCambio: (id: number) => void }) {
  const etiqueta = (s: Sucursal) => `${s.codigo} · ${s.nombre}`;
  const actual = opciones.find((s) => s.id === valor);
  const [texto, setTexto] = useState(actual ? etiqueta(actual) : '');
  const [marcado, setMarcado] = useState(0);
  const { abierto, setAbierto, ref } = usePopover();
  const listaRef = useRef<HTMLUListElement>(null);

  const q = sinAcentos(texto.trim());
  const elegida = actual && texto === etiqueta(actual);
  // Con una sucursal ya elegida se muestran todas; al escribir, solo las que coinciden.
  const resultados = (q && !elegida ? opciones.filter((s) => sinAcentos(etiqueta(s)).includes(q)) : opciones).slice(0, 60);

  const elegir = (s: Sucursal) => {
    onCambio(s.id);
    setTexto(etiqueta(s));
    setAbierto(false);
  };

  useEffect(() => {
    listaRef.current?.querySelector<HTMLElement>(`[data-i="${marcado}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [marcado]);

  return (
    <div className="combo" ref={ref}>
      <input
        id="a-suc" role="combobox" aria-expanded={abierto} aria-controls="lista-sucursales" aria-autocomplete="list" autoComplete="off"
        placeholder="Código o nombre, ej. PP-001 o Chapalita"
        value={texto}
        onFocus={() => setAbierto(true)}
        onClick={() => setAbierto(true)}
        onChange={(e) => {
          setTexto(e.target.value);
          setMarcado(0);
          setAbierto(true);
          if (actual) onCambio(0); // al cambiar el texto se debe volver a elegir
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); setMarcado((m) => Math.min(m + 1, resultados.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado((m) => Math.max(m - 1, 0)); }
          if (e.key === 'Enter' && abierto && resultados[marcado]) { e.preventDefault(); elegir(resultados[marcado]); }
          if (e.key === 'Tab') setAbierto(false);
        }}
      />
      {abierto && (
        <ul className="combo-lista popover" id="lista-sucursales" role="listbox" ref={listaRef}>
          {resultados.length === 0 && <li className="mute combo-vacio">Ninguna sucursal coincide con “{texto}”.</li>}
          {resultados.map((s, i) => (
            <li
              key={s.id} data-i={i} role="option" aria-selected={s.id === valor}
              className={`${i === marcado ? 'marcado' : ''}${s.id === valor ? ' elegido' : ''}`}
              onMouseEnter={() => setMarcado(i)}
              onMouseDown={(e) => { e.preventDefault(); elegir(s); }}
            >
              <strong>{s.codigo}</strong>
              <span>{s.nombre}</span>
            </li>
          ))}
          {!elegida && q && opciones.filter((s) => sinAcentos(etiqueta(s)).includes(q)).length > 60 && (
            <li className="mute combo-vacio">Sigue escribiendo para ver más…</li>
          )}
        </ul>
      )}
    </div>
  );
}

type Dialogo = { tipo: 'reprogramar' | 'cancelar'; visita: Visita } | null;

/** Horario inicial al asignar: hoy a las 09:00 o, si ya pasó, el siguiente horario libre. */
export function horarioInicial() {
  const hoy = fechaLocal();
  return yaPaso(hoy, '09:00') ? siguienteHorario() : { fecha: hoy, hora: '09:00' };
}

/** Al cambiar la fecha: si es hoy y la hora elegida ya pasó, se recorre al siguiente horario libre. */
export function ajustarHora(fecha: string, horaActual: string) {
  if (!yaPaso(fecha, horaActual)) return horaActual;
  const s = siguienteHorario();
  return s.fecha === fecha ? s.hora : horaActual;
}

/** Pantalla del coordinador: asignar casos, editar, reprogramar y cancelar. Las estadísticas por ingeniero están en Personal. */
export function Calendario({ usuario, visitas, onCambio, ingenieroInicial }: Props) {
  const { sucursalDe, usuarioDe, ingenierosActivos, sucursalesActivas } = useDatos();
  const ingenieroElegido = ingenierosActivos.some((u) => u.id === ingenieroInicial) ? ingenieroInicial! : ingenierosActivos[0]?.id ?? 0;
  const inicial = horarioInicial();
  const formVacio = { sucursalId: 0, ingenieroId: ingenieroElegido, tipoVisitaId: 1, fechaProgramada: inicial.fecha, horaProgramada: inicial.hora };
  const [form, setForm] = useState(formVacio);
  const [formClave, setFormClave] = useState(0); // reinicia el buscador de sucursal al limpiar el formulario
  const [editando, setEditando] = useState<Visita | null>(null);
  const [avisoFolio, setAvisoFolio] = useState('');
  const [errorForm, setErrorForm] = useState('');
  const [busca, setBusca] = useState('');
  const [verTodos, setVerTodos] = useState(false);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [dlg, setDlg] = useState({ fecha: '', hora: '', motivo: '', error: '' });

  // Al llegar desde Personal con un ingeniero elegido, el formulario ya lo trae.
  useEffect(() => {
    if (ingenieroInicial) {
      setForm((f) => ({ ...f, ingenieroId: ingenieroInicial }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [ingenieroInicial]);

  // Estadísticas generales (las de cada ingeniero están en Personal).
  const cerradas = visitas.filter((v) => v.estado === 'Cerrada');
  const durs = cerradas.map(duracionMin).filter((d): d is number => d !== null);
  const encs = cerradas.flatMap((v) => (v.encuesta ? [promedio(v.encuesta.calificaciones)!] : []));

  const q = busca.trim().toLowerCase();
  const lista = visitas
    .filter((v) => verTodos || PENDIENTES.includes(v.estado))
    .filter((v) => {
      if (!q) return true;
      const s = sucursalDe(v.sucursalId);
      return `${v.folio} ${s.codigo} ${s.nombre} ${usuarioDe(v.ingenieroId)?.nombre ?? ''}`.toLowerCase().includes(q);
    })
    .sort((a, b) => (a.fechaProgramada + a.horaProgramada).localeCompare(b.fechaProgramada + b.horaProgramada));

  const guardar = async () => {
    if (!form.sucursalId) return setErrorForm('Elige la sucursal de la lista (escribe el código o parte del nombre).');
    if (!form.ingenieroId) return setErrorForm('Elige al ingeniero.');
    if (!form.fechaProgramada || !form.horaProgramada) return setErrorForm('Indica fecha y hora.');
    const cambioHorario = !editando || editando.fechaProgramada !== form.fechaProgramada || editando.horaProgramada !== form.horaProgramada;
    if (cambioHorario && yaPaso(form.fechaProgramada, form.horaProgramada)) {
      return setErrorForm('Esa fecha y hora ya pasaron: elige un horario posterior.');
    }
    setErrorForm('');
    const datos = { ...form };
    if (editando) {
      await api.guardarVisita({ ...editando, ...datos }, usuario.id, 'cambio', `${editando.folio} · editada: ${sucursalDe(datos.sucursalId).nombre}`);
      setAvisoFolio(`Visita ${editando.folio} actualizada.`);
      setEditando(null);
    } else {
      const v = await api.crearVisita({ ...datos, coordinadorId: usuario.id }, usuario.id);
      setAvisoFolio(`Caso ${v.folio} asignado a ${usuarioDe(datos.ingenieroId)?.nombre ?? 'el ingeniero'}.`);
    }
    setForm(formVacio);
    setFormClave((k) => k + 1);
    onCambio();
  };

  const abrirDialogo = (tipo: 'reprogramar' | 'cancelar', visita: Visita) => {
    setDlg({ fecha: visita.fechaProgramada, hora: ajustarHora(visita.fechaProgramada, visita.horaProgramada), motivo: '', error: '' });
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
      <div className="kpis">
        <div><strong>{visitas.filter((v) => v.estado === 'Programada' || v.estado === 'Reprogramada').length}</strong><small>Por realizar</small></div>
        <div><strong>{visitas.filter((v) => v.estado === 'En curso').length}</strong><small>En curso</small></div>
        <div><strong>{cerradas.length}</strong><small>Cerradas</small></div>
        <div><strong>{numero(promedio(durs))}</strong><small>Duración prom. (min)</small></div>
        <div><strong>{numero(promedio(encs))}</strong><small>Satisfacción prom. (1–5)</small></div>
      </div>

      <section className="card">
        <h2>{editando ? `Editar caso ${editando.folio}` : 'Asignar caso'}</h2>
        <div className="form">
          <div className="ancho2">
            <label htmlFor="a-suc">Sucursal</label>
            <BuscaSucursal key={formClave} valor={form.sucursalId} opciones={editando && !sucursalesActivas.some((s) => s.id === editando.sucursalId) ? [...sucursalesActivas, sucursalDe(editando.sucursalId)] : sucursalesActivas} onCambio={(id) => { setForm({ ...form, sucursalId: id }); setErrorForm(''); }} />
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
            <DatePicker id="a-fec" valor={form.fechaProgramada} minimo={editando ? undefined : fechaLocal()}
              onCambio={(f) => setForm({ ...form, fechaProgramada: f, horaProgramada: ajustarHora(f, form.horaProgramada) })} />
          </div>
          <div>
            <label htmlFor="a-hor">Hora</label>
            <TimePicker id="a-hor" valor={form.horaProgramada} minimo={horaMinima(form.fechaProgramada)} onCambio={(h) => setForm({ ...form, horaProgramada: h })} />
          </div>
          <div>
            <span className="lbl">Folio</span>
            <p className="folio-auto" aria-live="polite">{editando ? editando.folio : 'Se asigna al agregar'}</p>
          </div>
        </div>
        <div className="row acciones">
          <button className="pri" onClick={guardar}>{editando ? 'Guardar cambios' : 'Asignar'}</button>
          {editando && <button className="sec" onClick={() => { setEditando(null); setForm(formVacio); setFormClave((k) => k + 1); }}>Cancelar edición</button>}
        </div>
        {errorForm && <p className="err" role="alert">{errorForm}</p>}
        {avisoFolio && <p className="okb" role="status">{avisoFolio}</p>}
      </section>

      <div className="row filtros">
        <h2 className="grow">{verTodos ? 'Todos los casos' : 'Casos pendientes'} · {lista.length}</h2>
        <input className="buscar" aria-label="Buscar caso" placeholder="Buscar folio, sucursal o ingeniero" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label className="ck inline"><input type="checkbox" checked={verTodos} onChange={(e) => setVerTodos(e.target.checked)} />Ver cerrados y cancelados</label>
      </div>

      <table className="stack">
        <thead>
          <tr><th>Folio</th><th>Fecha</th><th>Sucursal</th><th>Ingeniero</th><th>Tipo</th><th>Estado</th><th>Inicio → fin</th><th>Total</th><th>Acciones</th></tr>
        </thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={9} className="mute">Sin casos que coincidan.</td></tr>}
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
                <td data-l="Total" className="n">{totalVisita(v) ? dinero(totalVisita(v)) : <span className="mute">—</span>}</td>
                <td data-l="Acciones">
                  {editable ? (
                    <div className="row">
                      <button className="sec sm" onClick={() => {
                        setEditando(v);
                        setForm({ sucursalId: v.sucursalId, ingenieroId: v.ingenieroId, tipoVisitaId: v.tipoVisitaId, fechaProgramada: v.fechaProgramada, horaProgramada: v.horaProgramada });
                        setFormClave((k) => k + 1); setErrorForm(''); setAvisoFolio('');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}>Editar</button>
                      <button className="sec sm" onClick={() => abrirDialogo('reprogramar', v)}>Reprogramar</button>
                      <button className="sec sm" onClick={() => abrirDialogo('cancelar', v)}>Cancelar</button>
                      <BotonCalendario visita={v} texto="Calendar" />
                    </div>
                  ) : v.estado === 'Cerrada' && api.descargarReporte ? (
                    <BotonPdf visita={v} />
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
              <DatePicker id="d-fec" valor={dlg.fecha} minimo={fechaLocal()} onCambio={(f) => setDlg({ ...dlg, fecha: f, hora: ajustarHora(f, dlg.hora) })} />
            </div>
            <div className="grow">
              <label htmlFor="d-hor">Nueva hora</label>
              <TimePicker id="d-hor" valor={dlg.hora} minimo={horaMinima(dlg.fecha)} onCambio={(h) => setDlg({ ...dlg, hora: h })} />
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
