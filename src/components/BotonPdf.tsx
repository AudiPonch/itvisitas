import { useState } from 'react';
import { api } from '../data/api';
import type { Visita } from '../types';

/** Guarda un archivo en el equipo (descarga del navegador). */
export function guardarArchivo(datos: Blob, nombre: string) {
  const url = URL.createObjectURL(datos);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Botón "PDF": descarga el reporte de una visita cerrada. No aparece si no hay base de datos real. */
export function BotonPdf({ visita, texto = 'PDF', clase = 'sec sm' }: { visita: Visita; texto?: string; clase?: string }) {
  const [estado, setEstado] = useState<'' | 'cargando' | 'error'>('');
  const [error, setError] = useState('');
  if (visita.estado !== 'Cerrada' || !api.descargarReporte) return null;
  const descargar = async () => {
    setEstado('cargando');
    setError('');
    try {
      guardarArchivo(await api.descargarReporte!(visita.id), `Reporte_${visita.folio}.pdf`);
      setEstado('');
    } catch (e) {
      setEstado('error');
      setError(e instanceof Error ? e.message : 'No se pudo generar el PDF.');
    }
  };
  return (
    <span className="boton-pdf">
      <button className={clase} disabled={estado === 'cargando'} onClick={descargar} title={`Descargar el reporte ${visita.folio} en PDF`}>
        {estado === 'cargando' ? 'Generando…' : texto}
      </button>
      {estado === 'error' && <span className="err-txt" role="alert">{error}</span>}
    </span>
  );
}
