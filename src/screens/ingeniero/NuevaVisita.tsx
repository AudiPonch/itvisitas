import { useState } from 'react';
import { DatePicker } from '../../components/DatePicker';
import { TimePicker } from '../../components/TimePicker';
import { api } from '../../data/api';
import { TIPOS_VISITA } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { fechaLocal, horaMinima, yaPaso } from '../../logic/formato';
import type { Usuario } from '../../types';
import { ajustarHora, BuscaSucursal, horarioInicial } from '../coordinador/Calendario';

/**
 * El ingeniero programa una visita para sí mismo, con las mismas reglas que coordinación:
 * sucursal activa, sin fechas ni horas que ya pasaron. Queda en el calendario de coordinación como cualquier otra.
 */
export function NuevaVisita({ usuario, onCreada }: { usuario: Usuario; onCreada: () => void }) {
  const { sucursalesActivas, sucursalDe } = useDatos();
  const [abierto, setAbierto] = useState(false);
  const inicial = horarioInicial();
  const vacio = { sucursalId: 0, tipoVisitaId: 1, fechaProgramada: inicial.fecha, horaProgramada: inicial.hora };
  const [form, setForm] = useState(vacio);
  const [clave, setClave] = useState(0);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const guardar = async () => {
    if (!form.sucursalId) return setError('Elige la sucursal de la lista (escribe el código o parte del nombre).');
    if (yaPaso(form.fechaProgramada, form.horaProgramada)) return setError('Esa fecha y hora ya pasaron: elige un horario posterior.');
    setError('');
    setOcupado(true);
    try {
      const v = await api.crearVisita({ ...form, ingenieroId: usuario.id, coordinadorId: usuario.id }, usuario.id);
      setAviso(`Visita ${v.folio} programada en ${sucursalDe(form.sucursalId).nombre}.`);
      const h = horarioInicial();
      setForm({ sucursalId: 0, tipoVisitaId: 1, fechaProgramada: h.fecha, horaProgramada: h.hora });
      setClave((k) => k + 1);
      setAbierto(false);
      onCreada();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo programar la visita.');
    } finally {
      setOcupado(false);
    }
  };

  if (!abierto) {
    return (
      <>
        {aviso && <p className="okb" role="status">{aviso}</p>}
        <button className="sec full" onClick={() => { setAbierto(true); setAviso(''); }}>+ Programar una visita</button>
      </>
    );
  }

  return (
    <section className="card">
      <h3>Programar una visita</h3>
      <p className="mute">Queda asignada a ti y la ve coordinación.</p>
      <label htmlFor="a-suc">Sucursal</label>
      <BuscaSucursal key={clave} valor={form.sucursalId} opciones={sucursalesActivas} onCambio={(id) => { setForm({ ...form, sucursalId: id }); setError(''); }} />
      <label htmlFor="n-tipo">Tipo</label>
      <select id="n-tipo" value={form.tipoVisitaId} onChange={(e) => setForm({ ...form, tipoVisitaId: +e.target.value })}>
        {TIPOS_VISITA.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
      </select>
      <div className="form">
        <div>
          <label htmlFor="n-fec">Fecha</label>
          <DatePicker id="n-fec" valor={form.fechaProgramada} minimo={fechaLocal()}
            onCambio={(f) => setForm({ ...form, fechaProgramada: f, horaProgramada: ajustarHora(f, form.horaProgramada) })} />
        </div>
        <div>
          <label htmlFor="n-hor">Hora</label>
          <TimePicker id="n-hor" valor={form.horaProgramada} minimo={horaMinima(form.fechaProgramada)} onCambio={(h) => setForm({ ...form, horaProgramada: h })} />
        </div>
      </div>
      {error && <div className="err" role="alert">{error}</div>}
      <div className="row acciones">
        <button className="pri grow" onClick={guardar} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Programar'}</button>
        <button className="sec" onClick={() => { setAbierto(false); setError(''); setForm(vacio); setClave((k) => k + 1); }}>Cancelar</button>
      </div>
    </section>
  );
}
