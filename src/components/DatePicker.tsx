import { useState } from 'react';
import { HOY } from '../logic/formato';
import { usePopover } from './usePopover';

interface Props {
  id: string;
  valor: string; // YYYY-MM-DD
  onCambio: (fecha: string) => void;
  minimo?: string; // YYYY-MM-DD; días anteriores quedan deshabilitados
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const iso = (a: number, m: number, d: number) =>
  `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** Formato corto en un renglón: "mié 2 dic 2026". */
const texto = (f: string) => {
  if (!f) return 'Elige una fecha';
  const d = new Date(`${f}T12:00`);
  return `${SEMANA[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
};

/** Calendario con el diseño de la app (sustituye al selector nativo del navegador). */
export function DatePicker({ id, valor, onCambio, minimo }: Props) {
  const { abierto, setAbierto, ref } = usePopover();
  const base = new Date(`${valor || HOY}T12:00`);
  const [anio, setAnio] = useState(base.getFullYear());
  const [mes, setMes] = useState(base.getMonth());

  const abrir = () => {
    const b = new Date(`${valor || HOY}T12:00`);
    setAnio(b.getFullYear());
    setMes(b.getMonth());
    setAbierto(!abierto);
  };

  const mover = (delta: number) => {
    const d = new Date(anio, mes + delta, 1);
    setAnio(d.getFullYear());
    setMes(d.getMonth());
  };

  // Semana inicia en lunes
  const primerDia = (new Date(anio, mes, 1).getDay() + 6) % 7;
  const diasMes = new Date(anio, mes + 1, 0).getDate();
  const celdas: (number | null)[] = [
    ...Array.from({ length: primerDia }, () => null),
    ...Array.from({ length: diasMes }, (_, i) => i + 1),
  ];

  const elegir = (f: string) => {
    onCambio(f);
    setAbierto(false);
  };

  return (
    <div className="picker" ref={ref}>
      <button type="button" id={id} className="campo-picker" aria-haspopup="dialog" aria-expanded={abierto} onClick={abrir}>
        <span>{texto(valor)}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M3 8.5h14M7 2.5v4M13 2.5v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      {abierto && (
        <div className="popover calendario" role="dialog" aria-label="Elegir fecha">
          <div className="cal-cab">
            <button type="button" className="cal-nav" aria-label="Mes anterior" onClick={() => mover(-1)}>‹</button>
            <strong>{MESES[mes]} {anio}</strong>
            <button type="button" className="cal-nav" aria-label="Mes siguiente" onClick={() => mover(1)}>›</button>
          </div>
          <div className="cal-grid">
            {DIAS.map((d, i) => <span key={i} className="cal-dia">{d}</span>)}
            {celdas.map((d, i) => {
              if (d === null) return <span key={`v${i}`} />;
              const f = iso(anio, mes, d);
              const deshabilitado = !!minimo && f < minimo;
              return (
                <button
                  key={f}
                  type="button"
                  className={`cal-num${f === valor ? ' sel' : ''}${f === HOY ? ' hoy' : ''}`}
                  disabled={deshabilitado}
                  aria-pressed={f === valor}
                  aria-label={texto(f)}
                  onClick={() => elegir(f)}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="cal-pie">
            <button type="button" className="sec sm" onClick={() => elegir(HOY)} disabled={!!minimo && HOY < minimo}>Hoy</button>
          </div>
        </div>
      )}
    </div>
  );
}
