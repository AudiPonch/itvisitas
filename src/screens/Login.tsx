import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../data/api';
import { leerDelNavegador } from '../logic/credenciales';
import type { Usuario } from '../types';

/** Inicio de sesión con correo y contraseña. Los usuarios los da de alta el Administrador. */
export function Login({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [sacude, setSacude] = useState(false);
  const [pepe, setPepe] = useState<'' | 'mira' | 'tapa' | 'feliz'>('');
  const timer = useRef<number>();

  // Si el navegador tiene la contraseña guardada, llena el formulario.
  useEffect(() => {
    leerDelNavegador().then((c) => {
      if (c) { setCorreo(c.correo); setContrasena(c.contrasena); }
    });
  }, []);

  /** Pepe reacciona un momento a lo que pasa en el formulario. */
  const reacciona = (gesto: 'mira' | 'tapa' | 'feliz', ms = 450) => {
    setPepe(gesto);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPepe(''), ms);
  };

  const fallar = (msg: string) => {
    setError(msg);
    setSacude(true);
    window.setTimeout(() => setSacude(false), 500);
  };

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!correo.trim() || !contrasena) return fallar('Escribe tu correo y tu contraseña.');
    setOcupado(true);
    setError('');
    try {
      const u = await api.iniciarSesion(correo, contrasena);
      if (u) {
        reacciona('feliz', 2000);
        onEntrar(u);
      } else fallar('Correo o contraseña incorrectos, o el usuario está dado de baja.');
    } catch (err) {
      // Antes este caso no mostraba nada. Ejemplo: la página abierta con http:// en lugar de https://.
      const seguro = globalThis.isSecureContext !== false && !!globalThis.crypto?.subtle;
      fallar(seguro
        ? `No se pudo iniciar sesión: ${err instanceof Error ? err.message : String(err)}`
        : 'Abre la app con https:// (conexión segura); con http:// el navegador no permite revisar la contraseña.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <main className="login">
      <div className="login-col">
        <img className="login-logo" src="./logo-pollo-pepe.png" alt="Pollo Pepe" />
        <div className="tarjeta-pepe">
        {/* Pepe se asoma detrás de la tarjeta: mira al escribir el correo y se esconde con la contraseña */}
        <img className={`pepe-asoma ${pepe}`} src="./pepe-mascota.png" alt="" aria-hidden="true" />
        <form className={`card login-card${sacude ? ' sacudir' : ''}`} onSubmit={entrar} noValidate>
          <h1>Control de visitas a sucursal</h1>
          <p className="mute">Entra con el usuario que te asignó el administrador.</p>
          <label htmlFor="l-correo">Correo</label>
          <input id="l-correo" name="username" type="email" autoComplete="username" value={correo}
            onChange={(e) => { setCorreo(e.target.value); reacciona('mira'); }} />
          <label htmlFor="l-pass">Contraseña</label>
          <div className="con-boton">
            <input id="l-pass" name="password" type={ver ? 'text' : 'password'} autoComplete="current-password" value={contrasena}
              onFocus={() => !ver && reacciona('tapa', 900)}
              onChange={(e) => { setContrasena(e.target.value); if (!ver) reacciona('tapa', 900); }} />
            <button type="button" className="sec sm" onClick={() => setVer(!ver)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
              {ver ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          {error && <p className="err" role="alert">{error}</p>}
          <button type="submit" className="pri full btn-entrar" disabled={ocupado}>
            {ocupado ? <><span className="giro" aria-hidden="true" />Entrando…</> : 'Entrar'}
          </button>
        </form>
        </div>
      </div>
    </main>
  );
}
