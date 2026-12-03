import { useState, type FormEvent } from 'react';
import { api } from '../data/api';
import { guardarEnNavegador } from '../logic/credenciales';
import { generarSegura, MIN_CONTRASENA, validarNuevaContrasena } from '../logic/validaciones';
import type { Usuario } from '../types';

interface Props {
  usuario: Usuario;
  /** true = primer acceso con contraseña temporal (no se puede omitir) */
  obligatorio: boolean;
  onListo: (mensaje: string) => void;
  onCancelar?: () => void;
}

/** El usuario crea su propia contraseña. Se usa en el primer acceso y desde "Mi contraseña". */
export function CambiarContrasena({ usuario, obligatorio, onListo, onCancelar }: Props) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirma, setConfirma] = useState('');
  const [ver, setVer] = useState(false);
  const [generada, setGenerada] = useState(false);
  const [copiada, setCopiada] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);

  const generar = () => {
    const c = generarSegura();
    setNueva(c);
    setConfirma(c);
    setVer(true);
    setGenerada(true);
    setCopiada(false);
    setErrores([]);
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(nueva);
      setCopiada(true);
    } catch {
      setCopiada(false);
    }
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validarNuevaContrasena(nueva, confirma, actual);
    if (!actual) errs.unshift(obligatorio ? 'Escribe la contraseña temporal' : 'Escribe tu contraseña actual');
    if (errs.length) return setErrores(errs);
    setOcupado(true);
    try {
      if (!(await api.cambiarContrasena(usuario.id, actual, nueva))) {
        return setErrores([obligatorio ? 'La contraseña temporal no es correcta' : 'La contraseña actual no es correcta']);
      }
      const guardada = await guardarEnNavegador(usuario.correo, nueva, usuario.nombre);
      onListo(
        guardada
          ? 'Tu contraseña quedó guardada en este navegador; la próxima vez se llenará sola al entrar.'
          : 'Tu contraseña quedó guardada. Si tu navegador te ofrece recordarla, acepta para que se llene sola al entrar.',
      );
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form className="cambio-pass" onSubmit={guardar} noValidate autoComplete="on">
      {obligatorio && (
        <>
          <h1>Crea tu contraseña</h1>
          <p className="mute">Hola {usuario.nombre.split(' ')[0]}. Entraste con una contraseña temporal; antes de continuar elige una propia.</p>
        </>
      )}
      {/* Campo oculto para que el administrador de contraseñas sepa a qué usuario pertenece */}
      <input type="text" name="username" autoComplete="username" value={usuario.correo} readOnly hidden />
      <label htmlFor="c-act">{obligatorio ? 'Contraseña temporal' : 'Contraseña actual'}</label>
      <input id="c-act" name="current-password" type={ver && !generada ? 'text' : 'password'} autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />

      <div className="row between etiqueta-con-accion">
        <label htmlFor="c-new">Nueva contraseña</label>
        <button type="button" className="sec sm" onClick={generar}>Generar contraseña segura</button>
      </div>
      <input id="c-new" name="new-password" type={ver ? 'text' : 'password'} autoComplete="new-password" spellCheck={false}
        value={nueva} onChange={(e) => { setNueva(e.target.value); setGenerada(false); }} />
      {generada && (
        <div className="generada">
          <p>Se generó una contraseña de 16 caracteres. Al guardar, tu navegador la recordará para que se llene sola en cada acceso.</p>
          <button type="button" className="sec sm" onClick={copiar}>{copiada ? 'Copiada' : 'Copiar'}</button>
        </div>
      )}
      <label htmlFor="c-con">Confirma la nueva contraseña</label>
      <input id="c-con" name="confirm-password" type={ver ? 'text' : 'password'} autoComplete="new-password" spellCheck={false}
        value={confirma} onChange={(e) => setConfirma(e.target.value)} />
      <label className="ck inline"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} />Mostrar contraseñas</label>
      <p className="mute">Mínimo {MIN_CONTRASENA} caracteres, con letras y números.</p>
      {errores.length > 0 && (
        <div className="err" role="alert"><ul className="errores">{errores.map((x) => <li key={x}>{x}</li>)}</ul></div>
      )}
      <div className="row acciones end">
        {onCancelar && <button type="button" className="sec" onClick={onCancelar}>{obligatorio ? 'Salir' : 'Volver'}</button>}
        <button type="submit" className="pri" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar contraseña'}</button>
      </div>
    </form>
  );
}
