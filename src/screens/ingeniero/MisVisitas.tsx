import { Chip } from '../../components/Chip';
import { nombreDe, TIPOS_VISITA } from '../../data/catalogos';
import { useDatos } from '../../data/DatosContext';
import { dinero, totalVisita } from '../../logic/costos';
import { fechaCorta, HOY } from '../../logic/formato';
import { NuevaVisita } from './NuevaVisita';
import type { Usuario, Visita } from '../../types';

interface Props {
  usuario: Usuario;
  visitas: Visita[];
  onAbrir: (id: number) => void;
  onCambio: () => void;
}

/** Pantalla inicial del ingeniero: sus visitas de hoy primero. */
export function MisVisitas({ usuario, visitas, onAbrir, onCambio }: Props) {
  const { sucursalDe } = useDatos();
  const mias = visitas
    .filter((v) => v.ingenieroId === usuario.id && v.estado !== 'Cancelada')
    .sort((a, b) => (a.fechaProgramada + a.horaProgramada).localeCompare(b.fechaProgramada + b.horaProgramada));

  const grupos: [string, Visita[]][] = [
    ['Hoy', mias.filter((v) => v.fechaProgramada === HOY)],
    ['Próximas', mias.filter((v) => v.fechaProgramada > HOY)],
    ['Anteriores', mias.filter((v) => v.fechaProgramada < HOY).reverse()],
  ];

  return (
    <>
      <NuevaVisita usuario={usuario} onCreada={onCambio} />
      {!mias.length && <p className="mute">No tienes visitas asignadas.</p>}
      {grupos.map(([titulo, lista]) =>
        lista.length ? (
          <section key={titulo}>
            <h3 className="grupo">{titulo}</h3>
            {lista.map((v) => {
              const s = sucursalDe(v.sucursalId);
              return (
                <button key={v.id} className="vis" onClick={() => onAbrir(v.id)}>
                  <b>{v.horaProgramada}</b>
                  <span>
                    <strong>{s.nombre}</strong>
                    <br />
                    <span className="mute">
                      {v.folio} · {s.codigo} · {nombreDe(TIPOS_VISITA, v.tipoVisitaId)} · {fechaCorta(v.fechaProgramada)}
                      {totalVisita(v) ? ` · Total ${dinero(totalVisita(v))}` : ''}
                    </span>
                  </span>
                  <Chip estado={v.estado} />
                </button>
              );
            })}
          </section>
        ) : null,
      )}
    </>
  );
}
