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
