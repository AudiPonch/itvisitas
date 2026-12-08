// Formatos de fecha y hora para México.
export const HOY = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

export const hora = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—';

export const fechaCorta = (yyyyMmDd: string) =>
  new Date(`${yyyyMmDd}T12:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });

/** Folio de visita: F + 7 dígitos consecutivos (F0000001). Lo asigna el sistema y nunca se reutiliza. */
export const formatoFolio = (consecutivo: number) => `F${String(consecutivo).padStart(7, '0')}`;

/** Número para mostrar: 5 → "5", 4.25 → "4.3" (un decimal solo cuando no es entero). */
export const numero = (n: number | null | undefined) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

/** Reduce una foto a máx. 1280 px y JPEG 75 % antes de guardarla. */
export function reducirImagen(archivo: File, maxLado = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

// ---------------------- Horarios que todavía se pueden programar ----------------------
const dos = (n: number) => String(n).padStart(2, '0');

/** Fecha local (YYYY-MM-DD). */
export const fechaLocal = (d = new Date()) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

/** Hora local (HH:MM). */
export const horaLocal = (d = new Date()) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** true si esa fecha y hora ya pasaron. */
export const yaPaso = (fecha: string, hora: string, ahora = new Date()) =>
  `${fecha} ${hora}` < `${fechaLocal(ahora)} ${horaLocal(ahora)}`;

/** Si la fecha es hoy, la hora actual (antes de ella no se puede programar); si no, undefined. */
export const horaMinima = (fecha: string, ahora = new Date()) =>
  fecha === fechaLocal(ahora) ? horaLocal(ahora) : undefined;

/** Primer horario libre desde ahora en el selector (cada 30 min, de 06:00 a 23:30). */
export function siguienteHorario(ahora = new Date(), pasoMin = 30, desde = 6, hasta = 23): { fecha: string; hora: string } {
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const siguiente = Math.max(desde * 60, Math.ceil((min + 1) / pasoMin) * pasoMin);
  if (siguiente <= hasta * 60 + (60 - pasoMin)) {
    return { fecha: fechaLocal(ahora), hora: `${dos(Math.floor(siguiente / 60))}:${dos(siguiente % 60)}` };
  }
  const manana = new Date(ahora);
  manana.setDate(manana.getDate() + 1);
  return { fecha: fechaLocal(manana), hora: `${dos(desde)}:00` };
}
