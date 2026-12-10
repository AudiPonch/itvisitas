import { BotonPdf } from '../../components/BotonPdf';
import { CostosResumen } from '../../components/Costos';
import { numero } from '../../logic/formato';
import { duracionMin, promedio } from '../../logic/reglas';
import { textoFalla } from '../../logic/catalogosFallas';
import type { Visita } from '../../types';

/** Resumen de la visita cerrada, con su reporte en PDF para descargar. */
export function Reporte({ visita }: { visita: Visita }) {
  const { ingeniero, receptor } = visita.firmas;
  const prom = visita.encuesta ? promedio(visita.encuesta.calificaciones) : null;
  return (
    <>
      <p className="okb">Visita cerrada y bloqueada. Duración: <strong>{duracionMin(visita)} min</strong>.</p>
      <section className="card">
        <div className="row">
          <h3 className="grow">Reporte · {visita.folio}</h3>
          <BotonPdf visita={visita} texto="Descargar PDF" />
        </div>
        <p className="mute">
          Checklist completo · {visita.fallas.length} falla(s) · {visita.evidencias.length} foto(s)
        </p>
        {visita.fallas.map((f) => (
          <p key={f.id} className="linea">{textoFalla(f)}: {f.solucion}{f.tiempoMin ? ` (${f.tiempoMin} min)` : ''}</p>
        ))}
        {visita.observaciones && <p className="linea">Observaciones: {visita.observaciones}</p>}
        <h4 className="sub">Costos</h4>
        <CostosResumen costos={visita.costos} />
        <div className="row firmas-rep">
          {ingeniero && (
            <figure>
              <img src={ingeniero.imagen} alt="Firma del ingeniero" />
              <figcaption className="mute">{ingeniero.nombre}</figcaption>
            </figure>
          )}
          {receptor && (
            <figure>
              <img src={receptor.imagen} alt="Firma de quien recibe" />
              <figcaption className="mute">{receptor.nombre} · {receptor.puesto}</figcaption>
            </figure>
          )}
        </div>
        {prom !== null && (
          <p>Encuesta: <strong>{numero(prom)}</strong> de 5{visita.encuesta?.comentario ? ` · “${visita.encuesta.comentario}”` : ''}</p>
        )}
      </section>
    </>
  );
}
