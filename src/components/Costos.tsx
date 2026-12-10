import { useEffect, useState } from 'react';
import { COSTOS_VACIOS, dinero, leerDinero, totalCostos, validarProducto } from '../logic/costos';
import type { Costos } from '../types';

/** Campo de pesos: se escribe libre ("1,250.5") y se guarda como número al salir del campo. */
function CampoDinero({ id, etiqueta, valor, onCambio }: { id: string; etiqueta: string; valor: number; onCambio: (n: number) => void }) {
  const [texto, setTexto] = useState(valor ? String(valor) : '');
  const [error, setError] = useState(false);
  useEffect(() => { setTexto(valor ? String(valor) : ''); }, [valor]);
  const confirmar = () => {
    const n = leerDinero(texto);
    setError(n === null);
    if (n !== null && n !== valor) onCambio(n);
  };
  return (
    <div>
      <label htmlFor={id}>{etiqueta}</label>
      <div className={`dinero${error ? ' invalido' : ''}`}>
        <span aria-hidden="true">$</span>
        <input id={id} type="text" inputMode="decimal" placeholder="0.00" value={texto}
          onChange={(e) => { setTexto(e.target.value); setError(false); }}
          onBlur={confirmar} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      </div>
      {error && <small className="err-txt">Escribe solo números (ej. 250 o 1,250.50)</small>}
    </div>
  );
}

/** Captura de costos de la visita: Uber, servicio y productos cambiados. El total se suma solo. */
export function CostosForm({ costos, onCambio }: { costos?: Costos; onCambio: (c: Costos) => void }) {
  const c = costos ?? COSTOS_VACIOS;
  const [nombre, setNombre] = useState('');
  const [costo, setCosto] = useState('');
  const [error, setError] = useState('');

  const agregar = () => {
    const e = validarProducto(nombre, costo);
    if (e) return setError(e);
    onCambio({ ...c, productos: [...c.productos, { id: Date.now(), nombre: nombre.trim(), costo: leerDinero(costo) ?? 0 }] });
    setNombre('');
    setCosto('');
    setError('');
  };

  return (
    <>
      <div className="form costos-form">
        <CampoDinero id="c-uber" etiqueta="Costo Uber" valor={c.uber} onCambio={(n) => onCambio({ ...c, uber: n })} />
        <CampoDinero id="c-serv" etiqueta="Costo del servicio" valor={c.servicio} onCambio={(n) => onCambio({ ...c, servicio: n })} />
      </div>

      <h4 className="sub">Productos cambiados</h4>
      {c.productos.length === 0 && <p className="mute">Sin productos.</p>}
      <ul className="lista-productos">
        {c.productos.map((p) => (
          <li key={p.id}>
            <span className="grow">{p.nombre}</span>
            <strong className="n">{dinero(p.costo)}</strong>
            <button className="sec sm" onClick={() => onCambio({ ...c, productos: c.productos.filter((x) => x.id !== p.id) })}>Quitar</button>
          </li>
        ))}
      </ul>
      <div className="row agregar-producto">
        <input className="grow" aria-label="Producto" placeholder="Producto (ej. Fuente de poder)" value={nombre}
          onChange={(e) => { setNombre(e.target.value); setError(''); }} />
        <div className="dinero corto">
          <span aria-hidden="true">$</span>
          <input aria-label="Costo del producto" type="text" inputMode="decimal" placeholder="0.00" value={costo}
            onChange={(e) => { setCosto(e.target.value); setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') agregar(); }} />
        </div>
        <button className="sec" onClick={agregar}>Agregar</button>
      </div>
      {error && <div className="err" role="alert">{error}</div>}

      <div className="total-costos"><span>Total</span><strong>{dinero(totalCostos(c))}</strong></div>
    </>
  );
}

/** Desglose de solo lectura (reporte, visitas cerradas). */
export function CostosResumen({ costos }: { costos?: Costos }) {
  const c = costos ?? COSTOS_VACIOS;
  return (
    <table className="tabla-costos">
      <tbody>
        <tr><td>Uber</td><td className="n">{dinero(c.uber)}</td></tr>
        <tr><td>Servicio</td><td className="n">{dinero(c.servicio)}</td></tr>
        {c.productos.map((p) => <tr key={p.id}><td>{p.nombre}</td><td className="n">{dinero(p.costo)}</td></tr>)}
        <tr className="total"><td>Total</td><td className="n">{dinero(totalCostos(c))}</td></tr>
      </tbody>
    </table>
  );
}
