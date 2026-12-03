import { useEffect, useRef, useState } from 'react';

/** Abre/cierra un panel flotante; se cierra con clic afuera o con Escape. */
export function usePopover() {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); // evita que también se cierre el diálogo de atrás
        e.stopPropagation();
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', tecla, true);
    };
  }, [abierto]);

  return { abierto, setAbierto, ref };
}
