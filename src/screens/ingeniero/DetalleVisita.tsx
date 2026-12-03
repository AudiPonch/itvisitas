import { useEffect, useState } from 'react';
import { Cargando } from '../../components/Cargando';
import { Chip } from '../../components/Chip';
import { PhotoInput } from '../../components/PhotoInput';
import { SignaturePad } from '../../components/SignaturePad';
import { api } from '../../data/api';
import {
  MARCAS, nombreDe, PUESTOS_RECEPTOR, TIPOS_VISITA,
} from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { opcionesDe, problemasConOpciones, textoFalla } from '../../logic/catalogosFallas';
import { fechaCorta, hora } from '../../logic/formato';
import { cerrarVisita, duracionMin, faltantesCierre, iniciarTrabajo, MIN_CHECKLIST } from '../../logic/reglas';
import type { AccionBitacora, Falla, Firma, Momento, Usuario, Visita } from '../../types';
import { EncuestaForm } from './EncuestaForm';
import { Reporte } from './Reporte';

interface Props {
  visitaId: number;
  usuario: Usuario;
  onVolver: () => void;
  onCambio: () => void;
}

// tiempoMin se guarda como texto mientras se escribe, para poder borrarlo por completo.
// Los catálogos los edita el Administrador; 0 = usar el primero de la lista.
const fallaVacia = { problemaId: 0, opcionIds: [] as number[], causaFallaId: 0, solucion: '', tiempoMin: '' };

export function DetalleVisita({ visitaId, usuario, onVolver, onCambio }: Props) {
  const { sucursalDe, pasosDe, catalogos } = useDatos();
  const problemas = problemasConOpciones(catalogos), causas = catalogos.causas;
  const [visita, setVisita] = useState<Visita>();
  const [error, setError] = useState('');
  const [faltan, setFaltan] = useState<string[]>([]);
  const [falla, setFalla] = useState(fallaVacia);
  // Problema y opción elegidos (si lo elegido se eliminó del catálogo, se toma el primero).
  const problemaElegido = problemas.find((p) => p.id === falla.problemaId) ?? problemas[0];
  const opcionesElegibles = problemaElegido ? opcionesDe(catalogos, problemaElegido.id) : [];
  const opcionesMarcadas = opcionesElegibles.filter((o) => falla.opcionIds.includes(o.id));
  const causaElegida = causas.find((c) => c.id === falla.causaFallaId) ?? causas[0];
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api.obtenerVisita(visitaId).then(setVisita);
  }, [visitaId]);

  if (!visita) return <div className="phone"><Cargando compacto /></div>;

  const s = sucursalDe(visita.sucursalId);
  const pasos = pasosDe(visita.tipoVisitaId);
  const esMia = visita.ingenieroId === usuario.id;

  /** Cambios en curso: se guardan sin bitácora. */
  const editar = (cambios: Partial<Visita>) => {
    const nueva = { ...visita, ...cambios };
    setVisita(nueva);
    setFaltan([]);
    api.guardarBorrador(nueva);
  };

  /** Cambios importantes: se guardan con registro en bitácora. */
  const confirmar = async (nueva: Visita, accion: AccionBitacora, detalle: string) => {
    setOcupado(true);
    try {
      setVisita(await api.guardarVisita(nueva, usuario.id, accion, detalle));
      onCambio();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const iniciar = async () => {
    const r = iniciarTrabajo(visita, usuario.id, new Date(), await api.horaServidor());
    if (!r.ok) return setError(r.error);
    setError('');
    confirmar(r.valor, 'inicio', `Hora de inicio ${hora(r.valor.horaInicio)}`);
  };

  const cerrar = async () => {
    const r = cerrarVisita(visita, pasos, new Date(), await api.horaServidor());
    if (!r.ok) {
      setFaltan(faltantesCierre(visita, pasos));
      return;
    }
    confirmar(r.valor, 'cierre', `${hora(r.valor.horaInicio)} → ${hora(r.valor.horaFin)} · ${duracionMin(r.valor)} min`);
  };

  const agregarFalla = () => {
    if (!falla.solucion.trim()) return setError('Describe la solución aplicada');
    const minutos = Number.parseInt(falla.tiempoMin, 10);
    if (!Number.isInteger(minutos) || minutos < 1) return setError('Indica el tiempo en minutos (1 o más)');
    if (!problemaElegido || !causaElegida) return setError('El catálogo de fallas está incompleto; avisa al administrador');
    if (!opcionesMarcadas.length) return setError(`Marca al menos una opción de ${problemaElegido.nombre}`);
    setError('');
    const nueva: Falla = {
      id: Date.now(),
      problemaId: problemaElegido.id, opcionIds: opcionesMarcadas.map((o) => o.id), causaFallaId: causaElegida.id,
      problema: problemaElegido.nombre, opciones: opcionesMarcadas.map((o) => o.nombre), causa: causaElegida.nombre,
      solucion: falla.solucion.trim(),
      tiempoMin: minutos,
    };
    editar({ fallas: [...visita.fallas, nueva] });
    setFalla(fallaVacia);
  };

  const agregarFotos = (momento: Momento, imagenes: string[]) =>
    editar({
      evidencias: [
        ...visita.evidencias,
        ...imagenes.map((imagen, i) => ({ id: Date.now() + i, momento, imagen, tomadaEn: new Date().toISOString() })),
      ],
    });

  const receptor = visita.firmas.receptor ?? { nombre: '', puesto: '', imagen: '', firmadaEn: '' };
  const setReceptor = (cambios: Partial<Firma>) => {
    const r = { ...receptor, ...cambios };
    editar({ firmas: { ...visita.firmas, receptor: r.imagen || r.nombre || r.puesto ? r : undefined } });
  };

  const encabezado = (
    <>
      <button className="back" onClick={onVolver}>← Mis visitas</button>
      <div className="row between">
        <h2>{s.nombre}</h2>
        <Chip estado={visita.estado} />
      </div>
      <p className="mute">
        <strong className="folio">{visita.folio}</strong> · {s.codigo} · {nombreDe(MARCAS, s.marcaId)} · {nombreDe(TIPOS_VISITA, visita.tipoVisitaId)} ·{' '}
        {fechaCorta(visita.fechaProgramada)} {visita.horaProgramada}
      </p>
      {visita.motivo && <p className="mute">Motivo: {visita.motivo}</p>}
      <div className="time">
        <div><small>Hora de inicio</small><strong>{hora(visita.horaInicio)}</strong></div>
        <div><small>Hora de fin</small><strong>{hora(visita.horaFin)}</strong></div>
      </div>
      {visita.revisarHora && <p className="aviso">La hora del celular no coincide con la del servidor. Se revisará.</p>}
      {error && <p className="err" role="alert">{error}</p>}
    </>
  );

  if (visita.estado === 'Programada' || visita.estado === 'Reprogramada') {
    return (
      <div className="phone">
        {encabezado}
        {esMia ? (
          <>
            <button className="pri full" onClick={iniciar} disabled={ocupado}>Iniciar trabajo</button>
            <p className="mute">Registra la hora de inicio con el reloj del celular.</p>
          </>
        ) : (
          <p className="mute">Esta visita está asignada a otro ingeniero.</p>
        )}
      </div>
    );
  }

  if (visita.estado === 'Cerrada') {
    return (
      <div className="phone">
        {encabezado}
        <Reporte visita={visita} />
        {visita.encuesta ? null : (
          <EncuestaForm
            onEnviar={(encuesta) => confirmar({ ...visita, encuesta }, 'cambio', 'Encuesta contestada')}
          />
        )}
      </div>
    );
  }

  if (visita.estado === 'Cancelada') {
    return <div className="phone">{encabezado}</div>;
  }

  // En curso
  const hechos = pasos.filter((p) => visita.checklist[p.id]).length;
  return (
    <div className="phone">
      {encabezado}

      <section className="card">
        <h3>Checklist · {hechos}/{pasos.length}</h3>
        <p className="mute">Marca lo que se realizó (mínimo {MIN_CHECKLIST} {MIN_CHECKLIST === 1 ? 'paso' : 'pasos'}).</p>
        {pasos.map((p) => (
          <label key={p.id} className="ck">
            <input
              type="checkbox"
              checked={!!visita.checklist[p.id]}
              onChange={(e) => editar({ checklist: { ...visita.checklist, [p.id]: e.target.checked } })}
            />
            {p.descripcion}
          </label>
        ))}
      </section>

      <section className="card">
        <h3>Fallas encontradas</h3>
        {visita.fallas.length === 0 && <p className="mute">Ninguna registrada.</p>}
        {visita.fallas.map((f) => (
          <div key={f.id} className="falla">
            <span>
              <strong>{textoFalla(f)}</strong> · causa: {f.causa}
              <br />
              <span className="mute">{f.solucion} · {f.tiempoMin} min</span>
            </span>
            <button className="sec sm" onClick={() => editar({ fallas: visita.fallas.filter((x) => x.id !== f.id) })}>Quitar</button>
          </div>
        ))}
        <label htmlFor="f-prob">Tipo de falla</label>
        <select id="f-prob" value={problemaElegido?.id ?? ''} onChange={(e) => setFalla({ ...falla, problemaId: +e.target.value, opcionIds: [] })}>
          {problemas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <fieldset className="opciones-falla">
          <legend>¿Qué falló? <span className="mute">· puedes marcar varias</span></legend>
          {opcionesElegibles.map((o) => {
            const marcada = falla.opcionIds.includes(o.id);
            return (
              <label key={o.id} className={`chip-op${marcada ? ' on' : ''}`}>
                <input type="checkbox" checked={marcada}
                  onChange={() => setFalla({ ...falla, opcionIds: marcada ? falla.opcionIds.filter((x) => x !== o.id) : [...falla.opcionIds, o.id] })} />
                {o.nombre}
              </label>
            );
          })}
        </fieldset>
        <label htmlFor="f-cau">Causa raíz</label>
        <select id="f-cau" value={causaElegida?.id ?? ''} onChange={(e) => setFalla({ ...falla, causaFallaId: +e.target.value })}>
          {causas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <label htmlFor="f-sol">Solución aplicada</label>
        <input id="f-sol" placeholder="Ej. cambio de cabezal térmico" value={falla.solucion} onChange={(e) => setFalla({ ...falla, solucion: e.target.value })} />
        <label htmlFor="f-min">Tiempo (min)</label>
        <input
          id="f-min"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Ej. 15"
          value={falla.tiempoMin}
          onChange={(e) => setFalla({ ...falla, tiempoMin: e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4) })}
        />
        <button className="sec full" onClick={agregarFalla}>Agregar falla</button>
      </section>

      <section className="card">
        <h3>Evidencia fotográfica</h3>
        {(['antes', 'despues'] as Momento[]).map((m) => (
          <PhotoInput
            key={m}
            momento={m}
            fotos={visita.evidencias.filter((e) => e.momento === m)}
            onAgregar={(imgs) => agregarFotos(m, imgs)}
            onQuitar={(id) => editar({ evidencias: visita.evidencias.filter((e) => e.id !== id) })}
          />
        ))}
      </section>

      <section className="card">
        <h3>Observaciones</h3>
        <textarea
          rows={3}
          aria-label="Observaciones"
          value={visita.observaciones ?? ''}
          onChange={(e) => editar({ observaciones: e.target.value })}
        />
      </section>

      <section className="card">
        <h3>Firmas</h3>
        <SignaturePad
          etiqueta={`Firma del ingeniero · ${usuario.nombre}`}
          valor={visita.firmas.ingeniero?.imagen}
          onCambio={(imagen) =>
            editar({
              firmas: {
                ...visita.firmas,
                ingeniero: imagen
                  ? { nombre: usuario.nombre, puesto: 'Ingeniero de soporte', imagen, firmadaEn: new Date().toISOString() }
                  : undefined,
              },
            })
          }
        />
        <label htmlFor="r-nom">Recibe: nombre</label>
        <input id="r-nom" value={receptor.nombre} onChange={(e) => setReceptor({ nombre: e.target.value })} />
        <label htmlFor="r-pue">Puesto</label>
        <select id="r-pue" value={receptor.puesto} onChange={(e) => setReceptor({ puesto: e.target.value })}>
          <option value="">Selecciona el puesto</option>
          {PUESTOS_RECEPTOR.map((p) => <option key={p}>{p}</option>)}
        </select>
        <SignaturePad
          etiqueta="Firma de quien recibe"
          valor={visita.firmas.receptor?.imagen || undefined}
          onCambio={(imagen) => setReceptor({ imagen: imagen ?? '', firmadaEn: new Date().toISOString() })}
        />
      </section>

      {faltan.length > 0 && (
        <p className="err" role="alert"><strong>No se puede cerrar.</strong> Falta: {faltan.join(', ')}.</p>
      )}
      <button className="pri full" onClick={cerrar} disabled={ocupado}>Cerrar visita</button>
    </div>
  );
}
