import { useEffect, useState } from 'react';
import { api, usaBaseDeDatos } from '../../data/api';
import { useDatos } from '../../data/DatosContext';
import { fechaHora } from '../../logic/formato';
import type { RegistroBitacora } from '../../types';

const TABLA: Record<RegistroBitacora['tabla'], string> = { visita: 'Visita', usuario: 'Personal', sucursal: 'Sucursal', municipio: 'Municipio', catalogo: 'Catálogo' };

const ETIQUETA: Record<RegistroBitacora['accion'], string> = {
  alta: 'Alta', cambio: 'Cambio', baja: 'Baja / cancelación', inicio: 'Inicio de trabajo', cierre: 'Cierre', reprogramacion: 'Reprogramación',
};

/** Bitácora de solo lectura. */
export function Bitacora({ version, onReiniciar, onRestaurar }: { version: number; onReiniciar: () => void; onRestaurar: () => void }) {
  const { usuarioDe } = useDatos();
  const [registros, setRegistros] = useState<RegistroBitacora[]>([]);
  useEffect(() => {
    api.listarBitacora().then(setRegistros);
    api.respaldoDisponible().then(setRespaldo);
  }, [version]);
  const [respaldo, setRespaldo] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  return (
    <>
      <h2 className="titulo-seccion">Bitácora de cambios</h2>
      <table className="stack">
        <thead><tr><th>Hora</th><th>Acción</th><th>Registro</th><th>Usuario</th><th>Detalle</th></tr></thead>
        <tbody>
          {registros.length === 0 && <tr><td colSpan={5} className="mute">Aún no hay movimientos.</td></tr>}
          {registros.map((r) => (
            <tr key={r.id}>
              <td data-l="Hora" className="n">{fechaHora(r.ocurrioEn)}</td>
              <td data-l="Acción">{ETIQUETA[r.accion]}</td>
              <td data-l="Registro">{TABLA[r.tabla]}{r.registroId ? ` #${r.registroId}` : ' (varias)'}</td>
              <td data-l="Usuario">{usuarioDe(r.usuarioId)?.nombre}</td>
              <td data-l="Detalle">{r.detalle}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {respaldo && (
        <section className="card">
          <h2>Recuperar datos</h2>
          <p className="mute">Hay una copia de los datos que tenías antes del último reinicio ({fechaHora(respaldo)}). Al recuperarla se cierra la sesión.</p>
          <div className="row acciones"><button className="pri" onClick={onRestaurar}>Recuperar datos anteriores</button></div>
        </section>
      )}
      {usaBaseDeDatos ? null : confirmar ? (
        <div className="err" role="alert">
          <p>Se borrarán las sucursales, el personal, las visitas y los catálogos que hayas capturado, y la app regresará a sus datos iniciales. Se guarda una copia para recuperarlos aquí mismo. ¿Continuar?</p>
          <div className="row acciones">
            <button className="pri" onClick={onReiniciar}>Sí, reiniciar</button>
            <button className="sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="row acciones">
          <button className="sec" onClick={() => setConfirmar(true)}>Reiniciar datos de prueba</button>
        </div>
      )}
    </>
  );
}
