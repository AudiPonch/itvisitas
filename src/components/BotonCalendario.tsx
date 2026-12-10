import { nombreDe, TIPOS_VISITA } from '../data/catalogos';
import { useDatos } from '../data/DatosContext';
import { enlaceGoogleCalendar } from '../logic/calendario';
import type { Visita } from '../types';

/** "Agregar a Google Calendar": abre el evento de la visita ya lleno en una pestaña nueva. Solo para visitas por realizar. */
export function BotonCalendario({ visita, texto = 'Google Calendar', clase = 'sec sm' }: { visita: Visita; texto?: string; clase?: string }) {
  const { sucursalDe, usuarioDe, municipioDe } = useDatos();
  if (visita.estado !== 'Programada' && visita.estado !== 'Reprogramada') return null;
  const s = sucursalDe(visita.sucursalId);
  const m = municipioDe(s.municipioId);
  const url = enlaceGoogleCalendar(visita, {
    sucursal: s.nombre, codigo: s.codigo, tipo: nombreDe(TIPOS_VISITA, visita.tipoVisitaId),
    ingeniero: usuarioDe(visita.ingenieroId)?.nombre ?? '', lugar: [s.nombre, m?.nombre, s.estado].filter(Boolean).join(', '),
  });
  return (
    <a className={`boton ${clase}`} href={url} target="_blank" rel="noopener noreferrer" title="Agregar esta visita a tu Google Calendar">
      📅 {texto}
    </a>
  );
}
