import { useState } from 'react';
import { PREGUNTAS_ENCUESTA } from '../../data/catalogos';
import type { Encuesta } from '../../types';

/**
 * Encuesta de satisfacción. En producción el receptor la contesta desde una liga
 * que recibe después del cierre; aquí se simula en la misma pantalla.
 */
export function EncuestaForm({ onEnviar }: { onEnviar: (e: Encuesta) => void }) {
  const [calif, setCalif] = useState<number[]>(PREGUNTAS_ENCUESTA.map(() => 0));
  const [comentario, setComentario] = useState('');
  const [error, setError] = useState('');

  return (
    <section className="card">
      <h3>Encuesta del receptor</h3>
      <p className="mute">Simulación: en producción llega por liga después del cierre.</p>
      {PREGUNTAS_ENCUESTA.map((p, i) => (
        <fieldset key={p} className="escala">
          <legend>{p}</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className="sec"
              aria-pressed={calif[i] === n}
              onClick={() => setCalif(calif.map((c, j) => (j === i ? n : c)))}
            >
              {n}
            </button>
          ))}
        </fieldset>
      ))}
      <label htmlFor="enc-com">Comentario (opcional)</label>
      <textarea id="enc-com" rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      {error && <p className="err" role="alert">{error}</p>}
      <button
        className="pri full"
        onClick={() => {
          if (calif.includes(0)) return setError('Contesta las 5 preguntas.');
          onEnviar({ calificaciones: calif, comentario: comentario.trim() || undefined, contestadaEn: new Date().toISOString() });
        }}
      >
        Enviar encuesta
      </button>
    </section>
  );
}
