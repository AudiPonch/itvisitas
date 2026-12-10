import { useCallback, useEffect, useState } from 'react';
import { Cargando } from './components/Cargando';
import { Modal } from './components/Modal';
import { api, origenDatos } from './data/api';
import { DatosProvider } from './data/DatosContext';
import { Catalogos } from './screens/admin/Catalogos';
import { Personal } from './screens/admin/Personal';
import { Sucursales } from './screens/admin/Sucursales';
import { Bitacora } from './screens/coordinador/Bitacora';
import { Calendario } from './screens/coordinador/Calendario';
import { DetalleVisita } from './screens/ingeniero/DetalleVisita';
import { MisVisitas } from './screens/ingeniero/MisVisitas';
import { Historial } from './screens/Historial';
import { CambiarContrasena } from './screens/CambiarContrasena';
import { Login } from './screens/Login';
import type { CatalogosEditables, Municipio, Rol, Sucursal, Usuario, Visita } from './types';

type Pestana = 'visitas' | 'historial' | 'calendario' | 'personal' | 'sucursales' | 'catalogos' | 'bitacora';

/** Qué pestañas ve cada rol. */
const PESTANAS: Record<Rol, [Pestana, string][]> = {
  Administrador: [['calendario', 'Calendario'], ['historial', 'Historial'], ['personal', 'Personal'], ['sucursales', 'Sucursales'], ['catalogos', 'Catálogos'], ['bitacora', 'Bitácora']],
  Coordinador: [['calendario', 'Calendario'], ['historial', 'Historial'], ['personal', 'Ingenieros'], ['bitacora', 'Bitácora']],
  Ingeniero: [['visitas', 'Mis visitas'], ['historial', 'Historial']],
  'Gerente de sucursal': [],
  Lectura: [['calendario', 'Calendario'], ['historial', 'Historial']],
};

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [pestana, setPestana] = useState<Pestana>('visitas');
  const [abierta, setAbierta] = useState<number | null>(null);
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [municipios, setMunicipios] = useState<Municipio[]>([]);
  const [catalogos, setCatalogos] = useState<CatalogosEditables>({ checklist: [], problemas: [], opciones: [], causas: [] });
  const [cargado, setCargado] = useState(false);
  const [version, setVersion] = useState(0);
  const [miContrasena, setMiContrasena] = useState(false);
  const [avisoGlobal, setAvisoGlobal] = useState('');
  const [splashListo, setSplashListo] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [asignarA, setAsignarA] = useState<number | null>(null); // ingeniero elegido desde Personal

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!usuario) return;
    Promise.all([api.listarVisitas(), api.listarUsuarios(), api.listarSucursales(), api.listarMunicipios(), api.listarCatalogos()]).then(([v, u, s, m, c]) => {
      setVisitas(v);
      setUsuarios(u);
      setSucursales(s);
      setMunicipios(m);
      setCatalogos(c);
      setErrorCarga('');
      setCargado(true);
    }).catch((e: unknown) => setErrorCarga(e instanceof Error ? e.message : 'No se pudieron cargar los datos.'));
  }, [version, usuario]);

  // Bienvenida: Pepe se queda al menos 1.6 s aunque los datos carguen antes.
  const usuarioId = usuario?.id;
  useEffect(() => {
    if (usuarioId === undefined) return;
    setSplashListo(false);
    const t = window.setTimeout(() => setSplashListo(true), 1600);
    return () => window.clearTimeout(t);
  }, [usuarioId]);

  if (!usuario) {
    return (
      <Login
        onEntrar={(u) => {
          setUsuario(u);
          setPestana(PESTANAS[u.rol][0]?.[0] ?? 'visitas');
        }}
      />
    );
  }

  const salir = () => { void api.cerrarSesion?.(); setUsuario(null); setAbierta(null); setCargado(false); setAvisoGlobal(''); };

  // Primer acceso con contraseña temporal: no entra a la app hasta crear la suya.
  if (usuario.debeCambiarContrasena) {
    return (
      <main className="login">
        <div className="card login-card">
          <img className="login-logo" src="./logo-pollo-pepe.png" alt="Pollo Pepe" />
          <CambiarContrasena
            usuario={usuario}
            obligatorio
            onListo={(msg) => { setUsuario({ ...usuario, debeCambiarContrasena: false }); setAvisoGlobal(msg); }}
            onCancelar={salir}
          />
        </div>
      </main>
    );
  }

  if (errorCarga && !cargado) {
    return (
      <main className="login">
        <div className="card login-card">
          <h2>No se pudieron cargar los datos</h2>
          <p className="err" role="alert">{errorCarga}</p>
          <div className="row acciones">
            <button className="pri" onClick={() => { setErrorCarga(''); recargar(); }}>Reintentar</button>
            <button className="sec" onClick={() => { setErrorCarga(''); salir(); }}>Salir</button>
          </div>
        </div>
      </main>
    );
  }

  if (!cargado || !splashListo) {
    return (
      <main className="splash">
        <Cargando titulo={`¡Hola, ${usuario.nombre.split(' ')[0]}!`} />
      </main>
    );
  }

  const pestanas = PESTANAS[usuario.rol];

  return (
    <DatosProvider valor={{ usuario, usuarios, sucursales, municipios, catalogos, recargar }}>
      <header className="barra">
        <div className="marca">
          <img className="logo" src="./logo-pollo-pepe.png" alt="Pollo Pepe" />
          <div>
            <h1>Visitas a sucursal</h1>
            <p className="mute">{usuario.nombre} · {usuario.rol}</p>
          </div>
        </div>
        <nav role="tablist">
          {pestanas.map(([id, texto]) => (
            <button key={id} role="tab" aria-selected={pestana === id} onClick={() => { setPestana(id); setAbierta(null); setAsignarA(null); }}>
              {texto}
            </button>
          ))}
          <button className="salir" onClick={() => setMiContrasena(true)}>Mi contraseña</button>
          <button className="salir" onClick={salir}>Salir</button>
        </nav>
      </header>
      <main>
        {avisoGlobal && <p className="okb" role="status">{avisoGlobal}</p>}
        {!cargado ? <Cargando compacto /> : (
          <>
            {pestana === 'visitas' && (abierta === null ? (
              <div className="phone"><MisVisitas usuario={usuario} visitas={visitas} onAbrir={setAbierta} onCambio={recargar} /></div>
            ) : (
              <DetalleVisita key={abierta} visitaId={abierta} usuario={usuario} onVolver={() => { setAbierta(null); recargar(); }} onCambio={recargar} />
            ))}
            {pestana === 'historial' && (
              <Historial visitas={visitas} onAbrir={usuario.rol === 'Ingeniero' ? (id) => { setAbierta(id); setPestana('visitas'); } : undefined} />
            )}
            {pestana === 'calendario' && <Calendario key={asignarA ?? 0} usuario={usuario} visitas={visitas} onCambio={recargar} ingenieroInicial={asignarA} />}
            {pestana === 'personal' && <Personal visitas={visitas} soloLectura={usuario.rol !== 'Administrador'} onAsignar={(id) => { setAsignarA(id); setPestana('calendario'); }} />}
            {pestana === 'sucursales' && <Sucursales />}
            {pestana === 'catalogos' && <Catalogos />}
            {pestana === 'bitacora' && (
              <Bitacora version={version} onReiniciar={async () => { await api.reiniciar(); salir(); }} onRestaurar={async () => { await api.restaurarRespaldo(); salir(); }} />
            )}
          </>
        )}
      </main>
      <Modal titulo="Cambiar mi contraseña" abierto={miContrasena} onCerrar={() => setMiContrasena(false)}>
        <CambiarContrasena
          usuario={usuario}
          obligatorio={false}
          onListo={(msg) => { setMiContrasena(false); setAvisoGlobal(msg); }}
          onCancelar={() => setMiContrasena(false)}
        />
      </Modal>
      <footer className="pie">Versión 1.0 · {origenDatos ? `datos guardados en ${origenDatos}` : `${import.meta.env.MODE === 'publico' ? 'demostración en línea: ' : ''}datos de prueba guardados solo en este navegador`}</footer>
    </DatosProvider>
  );
}
