import { usePopover } from './usePopover';

interface Props {
  id: string;
  valor: string; // HH:MM (24 h)
  onCambio: (hora: string) => void;
  desde?: number; // primera hora mostrada (default 6)
  hasta?: number; // última hora mostrada (default 23)
  pasoMin?: number; // intervalo en minutos (default 30)
}

/** Selector de hora en formato 24 h con el diseño de la app. */
export function TimePicker({ id, valor, onCambio, desde = 6, hasta = 23, pasoMin = 30 }: Props) {
  const { abierto, setAbierto, ref } = usePopover();
  const horas: string[] = [];
  for (let m = desde * 60; m <= hasta * 60 + (60 - pasoMin); m += pasoMin) {
    horas.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }

  return (
    <div className="picker" ref={ref}>
      <button type="button" id={id} className="campo-picker" aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <span>{valor ? `${valor} h` : 'Elige una hora'}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 6v4.25l2.75 1.75" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      {abierto && (
        <div className="popover horas" role="dialog" aria-label="Elegir hora">
          {horas.map((h) => (
            <button
              key={h}
              type="button"
              className={`hora-op${h === valor ? ' sel' : ''}`}
              aria-pressed={h === valor}
              onClick={() => { onCambio(h); setAbierto(false); }}
              ref={h === valor ? (el) => { if (el?.parentElement) el.parentElement.scrollTop = el.offsetTop - el.parentElement.clientHeight / 2; } : undefined}
            >
              {h}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
