import type { EstadoVisita } from '../types';

export function Chip({ estado }: { estado: EstadoVisita }) {
  return <span className={`chip chip-${estado.replace(' ', '-').toLowerCase()}`}>{estado}</span>;
}
