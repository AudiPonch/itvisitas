import { useEffect, useState } from 'react';

const FRASES = [
  'Calentando el asador…',
  'Contando las sucursales…',
  'Afinando los routers…',
  'Revisando el checklist…',
  'Pepe ya casi está listo…',
  'Sirviendo los datos…',
];

interface Props {
  titulo?: string;
  /** Versión pequeña para dentro de una tarjeta. */
  compacto?: boolean;
}

/** Pantalla de carga con Pepe saltando y frases que cambian. Respeta "reducir movimiento". */
export function Cargando({ titulo, compacto }: Props) {
  const [i, setI] = useState(() => Math.floor(Math.random() * FRASES.length));
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % FRASES.length), 1300);
    return () => clearInterval(t);
  }, []);

  return (
    <div className={`cargando${compacto ? ' compacto' : ''}`} role="status" aria-live="polite">
      <div className="pepe-escena" aria-hidden="true">
        <img className="pepe-salta" src="./pepe-mascota.png" alt="" />
        <span className="pepe-sombra" />
      </div>
      {titulo && <h2 className="cargando-titulo">{titulo}</h2>}
      <p className="cargando-frase" key={i}>{FRASES[i]}</p>
      <div className="puntos" aria-hidden="true"><span /><span /><span /></div>
    </div>
  );
}
