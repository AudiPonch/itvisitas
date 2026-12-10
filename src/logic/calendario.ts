// Enlace para agregar una visita a Google Calendar (abre el evento ya lleno; no requiere configurar nada en Google).
import type { Visita } from '../types';

const compacto = (fecha: string, hora: string) => `${fecha.replace(/-/g, '')}T${hora.replace(':', '')}00`;

/** Suma minutos a una fecha/hora local (YYYY-MM-DD, HH:MM) sin depender de la zona del equipo. */
function sumar(fecha: string, hora: string, min: number): [string, string] {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d, h, mi + min));
  const dos = (n: number) => String(n).padStart(2, '0');
  return [`${t.getUTCFullYear()}-${dos(t.getUTCMonth() + 1)}-${dos(t.getUTCDate())}`, `${dos(t.getUTCHours())}:${dos(t.getUTCMinutes())}`];
}

export function enlaceGoogleCalendar(
  v: Visita,
  datos: { sucursal: string; codigo: string; tipo: string; ingeniero: string; lugar?: string },
  duracionMin = 60,
): string {
  const [fFin, hFin] = sumar(v.fechaProgramada, v.horaProgramada, duracionMin);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Visita ${v.folio} · ${datos.codigo} ${datos.sucursal}`,
    dates: `${compacto(v.fechaProgramada, v.horaProgramada)}/${compacto(fFin, hFin)}`,
    ctz: 'America/Mexico_City',
    details: `${datos.tipo} · Ingeniero: ${datos.ingeniero}\nFolio ${v.folio}${v.motivo ? `\nMotivo: ${v.motivo}` : ''}`,
    location: datos.lugar ?? datos.sucursal,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
