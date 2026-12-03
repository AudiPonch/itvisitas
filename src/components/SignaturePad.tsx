import { useEffect, useRef, type PointerEvent } from 'react';

interface Props {
  etiqueta: string;
  valor?: string; // dataURL de la firma guardada
  onCambio: (imagen: string | null) => void;
  deshabilitado?: boolean;
}

/** Recuadro de firma con dedo o lápiz (pointer events). */
export function SignaturePad({ etiqueta, valor, onCambio, deshabilitado }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);

  useEffect(() => {
    const c = ref.current!;
    const r = window.devicePixelRatio || 1;
    c.width = c.clientWidth * r;
    c.height = c.clientHeight * r;
    const ctx = c.getContext('2d')!;
    ctx.scale(r, r);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = getComputedStyle(c).color;
    if (valor) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, c.clientWidth, c.clientHeight);
      img.src = valor;
    }
    // Solo al montar: el dibujo vive en el canvas.
  }, []);

  const punto = (e: PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };

  const limpiar = () => {
    const c = ref.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    onCambio(null);
  };

  return (
    <div className="firma">
      <span className="lbl">{etiqueta}</span>
      <canvas
        ref={ref}
        className="sig"
        aria-label={etiqueta}
        onPointerDown={(e) => {
          if (deshabilitado) return;
          dibujando.current = true;
          ref.current!.setPointerCapture(e.pointerId);
          const ctx = ref.current!.getContext('2d')!;
          ctx.beginPath();
          ctx.moveTo(...punto(e));
        }}
        onPointerMove={(e) => {
          if (!dibujando.current) return;
          const ctx = ref.current!.getContext('2d')!;
          ctx.lineTo(...punto(e));
          ctx.stroke();
        }}
        onPointerUp={() => {
          if (!dibujando.current) return;
          dibujando.current = false;
          onCambio(ref.current!.toDataURL('image/png'));
        }}
      />
      {!deshabilitado && (
        <button type="button" className="sec sm" onClick={limpiar}>Borrar firma</button>
      )}
    </div>
  );
}
