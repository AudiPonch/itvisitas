import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  titulo: string;
  abierto: boolean;
  onCerrar: () => void;
  children: ReactNode;
}

/** Diálogo propio (no usa alert/confirm del navegador). */
export function Modal({ titulo, abierto, onCerrar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} onClose={onCerrar} aria-labelledby="modal-titulo">
      <h2 id="modal-titulo">{titulo}</h2>
      {abierto && children}
    </dialog>
  );
}
