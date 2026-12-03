import { useState } from 'react';
import type { Evidencia, Momento } from '../types';
import { reducirImagen } from '../logic/formato';

interface Props {
  momento: Momento;
  fotos: Evidencia[];
  onAgregar: (imagenes: string[]) => void;
  onQuitar: (id: number) => void;
}

/**
 * Captura de fotos. capture="environment" abre la cámara trasera en el celular.
 * En producción se bloqueará la galería y se subirá a Google Cloud Storage.
 */
export function PhotoInput({ momento, fotos, onAgregar, onQuitar }: Props) {
  const [cargando, setCargando] = useState(false);
  const id = `foto-${momento}`;
  const texto = momento === 'antes' ? 'Fotos antes' : 'Fotos después';

  return (
    <div className="fotos">
      <label htmlFor={id}>{texto} ({fotos.length})</label>
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        disabled={cargando}
        onChange={async (e) => {
          const archivos = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!archivos.length) return;
          setCargando(true);
          try {
            onAgregar(await Promise.all(archivos.map((a) => reducirImagen(a))));
          } finally {
            setCargando(false);
          }
        }}
      />
      {cargando && <p className="mute">Procesando fotos…</p>}
      <div className="thumbs">
        {fotos.map((f) => (
          <figure key={f.id}>
            <img src={f.imagen} alt={`${texto} ${f.id}`} />
            <button type="button" className="quitar" aria-label="Quitar foto" onClick={() => onQuitar(f.id)}>×</button>
          </figure>
        ))}
      </div>
    </div>
  );
}
