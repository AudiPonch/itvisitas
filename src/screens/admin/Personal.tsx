import { Fragment, useState } from 'react';
import { Chip } from '../../components/Chip';
import { api } from '../../data/api';
import { nombreDe, ROLES, TIPOS_VISITA } from '../../data/catalogos';
import { fechaCorta, numero } from '../../logic/formato';
import { duracionMin, promedio } from '../../logic/reglas';
import { useDatos } from '../../data/DatosContext';
import { generarTemporal, MIN_CONTRASENA, quedaAdministrador, validarUsuario } from '../../logic/validaciones';
import type { Rol, Usuario, Visita } from '../../types';

const vacio = { nombre: '', correo: '', rol: 'Ingeniero' as Rol, activo: true };

/** Datos que el administrador debe compartir con la persona después de un alta o un restablecimiento. */
interface Entrega { nombre: string; correo: string; temporal: string }

interface Props {
  visitas: Visita[];
  /** Lleva a Calendario con este ingeniero ya elegido. */
  onAsignar: (ingenieroId: number) => void;
  /** Coordinación: solo ve a los ingenieros y sus casos (sin altas ni ediciones). */
  soloLectura?: boolean;
}

const PENDIENTE = (v: Visita) => v.estado === 'Programada' || v.estado === 'Reprogramada' || v.estado === 'En curso';

/** Casos y estadísticas de un ingeniero (se despliega bajo su renglón). */
function CasosIngeniero({ casos, onAsignar }: { casos: Visita[]; onAsignar: () => void }) {
  const { sucursalDe } = useDatos();
  const cerradas = casos.filter((v) => v.estado === 'Cerrada');
  const durs = cerradas.map(duracionMin).filter((d): d is number => d !== null);
  const encs = cerradas.flatMap((v) => (v.encuesta ? [promedio(v.encuesta.calificaciones)!] : []));
  // Pendientes primero (los más próximos arriba), luego el historial más reciente.
  const orden = [...casos].sort((a, b) => {
    if (PENDIENTE(a) !== PENDIENTE(b)) return PENDIENTE(a) ? -1 : 1;
    const fa = a.fechaProgramada + a.horaProgramada, fb = b.fechaProgramada + b.horaProgramada;
    return PENDIENTE(a) ? fa.localeCompare(fb) : fb.localeCompare(fa);
  });
  const MAX = 10;
  return (
    <div className="casos-ing">
      <div className="kpis kpis-mini">
        <div><strong>{casos.filter((v) => v.estado === 'Programada' || v.estado === 'Reprogramada').length}</strong><small>Por realizar</small></div>
        <div><strong>{casos.filter((v) => v.estado === 'En curso').length}</strong><small>En curso</small></div>
        <div><strong>{cerradas.length}</strong><small>Cerrados</small></div>
        <div><strong>{numero(promedio(durs))}</strong><small>Duración prom. (min)</small></div>
        <div><strong>{numero(promedio(encs))}</strong><small>Satisfacción (1–5)</small></div>
      </div>
      {casos.length === 0 ? <p className="mute">Aún no tiene casos asignados.</p> : (
        <ul className="lista-casos">
          {orden.slice(0, MAX).map((v) => {
            const s = sucursalDe(v.sucursalId);
            return (
              <li key={v.id}>
                <span className="folio">{v.folio}</span>
                <span>{fechaCorta(v.fechaProgramada)} {v.horaProgramada}</span>
                <span className="grow">{s.codigo} · {s.nombre} · {nombreDe(TIPOS_VISITA, v.tipoVisitaId)}</span>
                <Chip estado={v.estado} />
              </li>
            );
          })}
          {orden.length > MAX && <li className="mute">…y {orden.length - MAX} casos anteriores (búscalos por folio en Calendario).</li>}
        </ul>
      )}
      <div className="row acciones"><button className="pri sm" onClick={onAsignar}>Asignar caso</button></div>
    </div>
  );
}

/** CRUD del personal: alta con contraseña temporal, edición, restablecer contraseña y baja (lógica).
 *  Para cada ingeniero muestra sus estadísticas y casos, y permite asignarle uno. */
export function Personal({ visitas, onAsignar, soloLectura = false }: Props) {
  const { usuario: yo, usuarios, recargar } = useDatos();
  const [abierto, setAbierto] = useState<number | null>(null);
  const [form, setForm] = useState(vacio);
  const [temporal, setTemporal] = useState(generarTemporal);
  const [cambiarTemporal, setCambiarTemporal] = useState(false); // al editar
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const [entrega, setEntrega] = useState<Entrega | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [filtroRol, setFiltroRol] = useState<Rol | ''>(soloLectura ? 'Ingeniero' : '');
  const [verBajas, setVerBajas] = useState(false);
  const [busca, setBusca] = useState('');
  const [resaltado, setResaltado] = useState<string | null>(null); // correo de la fila recién guardada
  const [ocupado, setOcupado] = useState(false);

  const limpiar = () => {
    setForm(vacio); setTemporal(generarTemporal()); setCambiarTemporal(false); setEditando(null); setErrores([]);
  };

  /** Muestra a la persona recién guardada aunque haya filtros puestos. */
  const mostrar = (correo: string, rol: Rol) => {
    setFiltroRol((f) => (f && f !== rol ? rol : f));
    setBusca('');
    setResaltado(correo);
  };

  const guardar = async () => {
    const datos = { ...form, nombre: form.nombre.trim().replace(/\s+/g, ' '), correo: form.correo.trim().toLowerCase() };
    const pass = editando && !cambiarTemporal ? '' : temporal.trim();
    const errs = validarUsuario(editando ? { ...datos, id: editando.id, debeCambiarContrasena: editando.debeCambiarContrasena } : { ...datos, debeCambiarContrasena: true }, pass, usuarios);
    if (editando && !quedaAdministrador({ ...editando, ...datos }, usuarios)) errs.push('Debe quedar al menos un Administrador activo');
    if (errs.length) return setErrores(errs);
    setOcupado(true);
    try {
      if (editando) {
        await api.guardarUsuario({ ...editando, ...datos }, pass, yo.id);
        setAviso(`Se guardaron los cambios de ${datos.nombre}.`);
        setEntrega(pass ? { nombre: datos.nombre, correo: datos.correo, temporal: pass } : null);
      } else {
        await api.crearUsuario(datos, pass, yo.id);
        setAviso('');
        setEntrega({ nombre: datos.nombre, correo: datos.correo, temporal: pass });
      }
      setCopiado(false);
      mostrar(datos.correo, datos.rol);
      limpiar();
      recargar();
    } catch (e) {
      setErrores([`No se pudo guardar: ${(e as Error).message}`]);
    } finally {
      setOcupado(false);
    }
  };

  const cambiarActivo = async (u: Usuario) => {
    const cambio = { ...u, activo: !u.activo };
    if (u.id === yo.id) return setAviso('No puedes darte de baja a ti mismo.');
    if (!quedaAdministrador(cambio, usuarios)) return setAviso('Debe quedar al menos un Administrador activo.');
    await api.guardarUsuario(cambio, '', yo.id);
    setEntrega(null);
    setAviso(cambio.activo ? `${u.nombre} fue reactivado.` : `${u.nombre} fue dado de baja; ya no puede entrar ni recibir visitas.`);
    recargar();
  };

  const copiar = async () => {
    if (!entrega) return;
    const texto = `Acceso a Visitas a sucursal\nUsuario: ${entrega.correo}\nContraseña temporal: ${entrega.temporal}\nAl entrar se te pedirá crear tu propia contraseña.`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  const q = busca.trim().toLowerCase();
  const lista = usuarios
    .filter((u) => (verBajas ? true : u.activo))
    .filter((u) => !filtroRol || u.rol === filtroRol)
    .filter((u) => !q || `${u.nombre} ${u.correo}`.toLowerCase().includes(q))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const pideTemporal = !editando || cambiarTemporal;

  return (
    <>
      {!soloLectura && (
        <>
      <section className="card">
        <h2>{editando ? `Editar a ${editando.nombre}` : 'Dar de alta personal'}</h2>
        <div className="form">
          <div>
            <label htmlFor="p-nom">Nombre completo</label>
            <input id="p-nom" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          </div>
          <div>
            <label htmlFor="p-cor">Correo (usuario de acceso)</label>
            <input id="p-cor" type="email" value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} />
          </div>
          <div>
            <label htmlFor="p-rol">Rol</label>
            <select id="p-rol" value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div>
            {editando && (
              <label className="ck inline">
                <input type="checkbox" checked={cambiarTemporal} onChange={(e) => setCambiarTemporal(e.target.checked)} />
                Asignar nueva contraseña temporal
              </label>
            )}
            {pideTemporal && (
              <>
                {!editando && <label htmlFor="p-pas">Contraseña temporal</label>}
                <div className="con-boton">
                  <input id="p-pas" aria-label="Contraseña temporal" autoComplete="off" spellCheck={false} placeholder={`Mín. ${MIN_CONTRASENA}, letras y números`} value={temporal} onChange={(e) => setTemporal(e.target.value)} />
                  <button type="button" className="sec sm" onClick={() => setTemporal(generarTemporal())}>Generar</button>
                </div>
              </>
            )}
          </div>
        </div>
        {pideTemporal && <p className="mute">La persona entrará con esta contraseña y la app le pedirá crear la suya.</p>}
        {errores.length > 0 && (
          <div className="err" role="alert"><ul className="errores">{errores.map((e) => <li key={e}>{e}</li>)}</ul></div>
        )}
        <div className="row acciones">
          <button className="pri" onClick={guardar} disabled={ocupado}>{editando ? 'Guardar cambios' : 'Dar de alta'}</button>
          {editando && <button className="sec" onClick={limpiar}>Cancelar edición</button>}
        </div>
      </section>

      {entrega && (
        <div className="okb entrega" role="status">
          <p><strong>{entrega.nombre}</strong> ya puede entrar. Compártele estos datos:</p>
          <p className="credenciales">Usuario: <code>{entrega.correo}</code><br />Contraseña temporal: <code>{entrega.temporal}</code></p>
          <p className="mute">Al entrar se le pedirá crear su propia contraseña. Esta contraseña no se volverá a mostrar.</p>
          <div className="row">
            <button className="sec sm" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar datos'}</button>
            <button className="sec sm" onClick={() => setEntrega(null)}>Listo</button>
          </div>
        </div>
      )}
        </>
      )}
      {aviso && <p className="okb" role="status">{aviso}</p>}

      <div className="row filtros">
        <h2 className="grow">{soloLectura ? 'Ingenieros' : 'Personal'} · {lista.length}</h2>
        <input className="buscar" aria-label="Buscar personal" placeholder="Buscar nombre o correo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {!soloLectura && (
          <select aria-label="Filtrar por rol" value={filtroRol} onChange={(e) => setFiltroRol(e.target.value as Rol | '')}>
            <option value="">Todos los roles</option>
            {ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
        )}
        <label className="ck inline"><input type="checkbox" checked={verBajas} onChange={(e) => setVerBajas(e.target.checked)} />Ver bajas</label>
      </div>

      <table className="stack">
        <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Casos</th><th>Acciones</th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={6} className="mute">Sin personal con estos filtros.</td></tr>}
          {lista.map((u) => {
            const casos = visitas.filter((v) => v.ingenieroId === u.id);
            const pendientes = casos.filter(PENDIENTE).length;
            const esIng = u.rol === 'Ingeniero';
            return (
            <Fragment key={u.id}>
            <tr className={`${u.activo ? '' : 'inactivo'}${u.correo === resaltado ? ' nuevo' : ''}`}>
              <td data-l="Nombre"><strong>{u.nombre}</strong>{u.id === yo.id && <span className="mute"> (tú)</span>}</td>
              <td data-l="Correo">{u.correo}</td>
              <td data-l="Rol">{u.rol}</td>
              <td data-l="Estado">
                <span className={`chip ${u.activo ? 'chip-cerrada' : 'chip-cancelada'}`}>{u.activo ? 'Activo' : 'Baja'}</span>
                {u.activo && u.debeCambiarContrasena && <><br /><span className="aviso-txt">Contraseña temporal</span></>}
              </td>
              <td data-l="Casos">
                {esIng ? (
                  <button className="sec sm" aria-expanded={abierto === u.id} onClick={() => setAbierto(abierto === u.id ? null : u.id)}>
                    {pendientes} pendiente{pendientes === 1 ? '' : 's'} · {casos.length} total {abierto === u.id ? '▴' : '▾'}
                  </button>
                ) : <span className="mute">—</span>}
              </td>
              <td data-l="Acciones">
                <div className="row">
                  {esIng && u.activo && <button className="pri sm" onClick={() => onAsignar(u.id)}>Asignar caso</button>}
                  {!soloLectura && <button className="sec sm" onClick={() => {
                    setEditando(u);
                    setForm({ nombre: u.nombre, correo: u.correo, rol: u.rol, activo: u.activo });
                    setCambiarTemporal(false); setTemporal(generarTemporal()); setErrores([]); setAviso(''); setEntrega(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}>Editar</button>}
                  {!soloLectura && <button className="sec sm" onClick={() => cambiarActivo(u)}>{u.activo ? 'Dar de baja' : 'Reactivar'}</button>}
                </div>
              </td>
            </tr>
            {abierto === u.id && (
              <tr className="detalle-casos">
                <td colSpan={6}><CasosIngeniero casos={casos} onAsignar={() => onAsignar(u.id)} /></td>
              </tr>
            )}
            </Fragment>
            );
          })}
        </tbody>
      </table>
      {!soloLectura && <p className="nota">Dar de baja no borra a la persona: conserva su historial de visitas, ya no puede entrar y no aparece al asignar casos.</p>}
    </>
  );
}
