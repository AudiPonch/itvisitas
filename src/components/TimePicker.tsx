import { usePopover } from './usePopover';

interface Props {
  id: string;
  valor: string; // HH:MM (24 h)
  onCambio: (hora: string) => void;
  desde?: number; // primera hora mostrada (default 6)
  hasta?: number; // última hora mostrada (default 23)
  pasoMin?: number; // intervalo en minutos (default 30)
  minimo?: string; // HH:MM: las horas anteriores aparecen bloqueadas (por ejemplo, las que ya pasaron hoy)
}

/** Selector de hora en formato 24 h con el diseño de la app. */
export function TimePicker({ id, valor, onCambio, desde = 6, hasta = 23, pasoMin = 30, minimo }: Props) {
  const { abierto, setAbierto, ref } = usePopover();
  const horas: string[] = [];
  for (let m = desde * 60; m <= hasta * 60 + (60 - pasoMin); m += pasoMin) {
    horas.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }

  // La hora ya guardada se respeta aunque haya pasado (por ejemplo, al editar otra cosa de la visita).
  const bloqueada = (h: string) => Boolean(minimo) && h < minimo! && h !== valor;
  const primeraLibre = horas.find((h) => !bloqueada(h));
  const enfoque = horas.includes(valor) && !bloqueada(valor) ? valor : primeraLibre;

  return (
    <div className="picker" ref={ref}>
      <button type="button" id={id} className="campo-picker" aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <span>{valor ? `${valor} h` : 'Elige una hora'}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 6v4.25l2.75 1.75" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      {abierto && (
        <div className="popover horas" role="dialog" aria-label="Elegir hora">
          {!primeraLibre && <p className="horas-vacio">Ya no quedan horarios hoy: elige otra fecha.</p>}
          {horas.map((h) => (
            <button
              key={h}
              type="button"
              className={`hora-op${h === valor ? ' sel' : ''}`}
              aria-pressed={h === valor}
              disabled={bloqueada(h)}
              title={bloqueada(h) ? 'Esta hora ya pasó' : undefined}
              onClick={() => { onCambio(h); setAbierto(false); }}
              ref={h === enfoque ? (el) => { if (el?.parentElement) el.parentElement.scrollTop = el.offsetTop - el.parentElement.clientHeight / 2; } : undefined}
            >
              {h}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
