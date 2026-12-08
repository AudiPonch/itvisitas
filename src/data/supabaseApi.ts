// Datos en Supabase: base de datos (PostgreSQL), inicio de sesión y fotos (Storage).
// Las reglas de quién ve y cambia qué viven en la base (supabase/itvisitas_supabase_v1.sql).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AccionBitacora, CatalogosEditables, ChecklistItem, ElementoCatalogo, Evidencia, ListaFalla, Municipio, OpcionFalla,
  RegistroBitacora, Sucursal, TablaBitacora, Usuario, Visita,
} from '../types';
import type { Api, NuevaVisita } from './api';
import type { FilaImportable } from '../logic/importacion';
import type { ArchivoSemilla, UsuarioSemilla } from '../logic/semilla';
import { normalizarNombre, normalizarTexto } from '../logic/validaciones';

type Fila = Record<string, unknown>;

const SIN_CONEXION = 'No hay conexión con el servidor de la app. Revisa tu internet o avisa a TI.';
const PREFIJOS: Record<number, string> = { 1: 'PP', 2: 'PB', 3: 'BRB' };
const TABLA_LISTA: Record<ListaFalla, string> = { problemas: 'problemas', opciones: 'opciones_falla', causas: 'causas' };
const NOMBRE_LISTA: Record<ListaFalla, string> = { problemas: 'Problema', opciones: 'Opción de falla', causas: 'Causa raíz' };

/** Ruta de la foto en Storage: MARCA/CODIGO/AAAA/MM/AAAA-MM-DD_FOLIO/antes_01.jpg */
export function rutaEvidencia(marcaId: number, codigo: string, fecha: string, folio: string, momento: string, num: number, copia = 1): string {
  const limpio = (t: string) => t.replace(/[^A-Za-z0-9_-]/g, '');
  const base = `${limpio(momento)}_${String(num).padStart(2, '0')}${copia > 1 ? `-${copia}` : ''}`;
  return `${PREFIJOS[marcaId] ?? 'XX'}/${limpio(codigo)}/${fecha.slice(0, 4)}/${fecha.slice(5, 7)}/${fecha}_${folio}/${base}.jpg`;
}

/** Mensaje claro para el usuario a partir de un error de Supabase o de la red. */
export function mensajeError(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) return SIN_CONEXION;
  if (/jwt expired|invalid jwt|refresh token/i.test(m)) return 'Tu sesión terminó. Vuelve a iniciar sesión.';
  if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para esta acción.';
  if (/duplicate key.*codigo/i.test(m)) return 'Ya existe una sucursal con ese código.';
  if (/duplicate key/i.test(m)) return 'Ese registro ya existe.';
  return m;
}

const opc = <T>(x: T | null | undefined): T | undefined => (x === null ? undefined : x);

const aUsuario = (f: Fila): Usuario => ({
  id: Number(f.id), nombre: String(f.nombre), correo: String(f.correo), rol: f.rol as Usuario['rol'],
  activo: Boolean(f.activo), debeCambiarContrasena: Boolean(f.debe_cambiar ?? f.debeCambiarContrasena),
});

const aSucursal = (f: Fila): Sucursal => ({
  id: Number(f.id), codigo: String(f.codigo), nombre: String(f.nombre), marcaId: Number(f.marca_id),
  estado: String(f.estado ?? ''), municipioId: Number(f.municipio_id ?? 0), activo: Boolean(f.activo),
});

const aPaso = (f: Fila): ChecklistItem => ({
  id: Number(f.id), tipoVisitaId: Number(f.tipo_visita_id), orden: Number(f.orden), descripcion: String(f.descripcion), obligatorio: Boolean(f.obligatorio),
});

type EvidenciaGuardada = { id: number; momento: Evidencia['momento']; ruta: string; tomadaEn: string };

export const aVisita = (f: Fila): Visita => ({
  id: Number(f.id),
  folio: String(f.folio),
  sucursalId: Number(f.sucursal_id),
  ingenieroId: Number(f.ingeniero_id),
  coordinadorId: Number(f.coordinador_id ?? 0),
  tipoVisitaId: Number(f.tipo_visita_id),
  fechaProgramada: String(f.fecha_programada),
  horaProgramada: String(f.hora_programada),
  estado: f.estado as Visita['estado'],
  motivo: opc(f.motivo as string | null),
  horaInicio: opc(f.hora_inicio as string | null),
  horaFin: opc(f.hora_fin as string | null),
  horaServidorInicio: opc(f.hora_servidor_inicio as string | null),
  horaServidorFin: opc(f.hora_servidor_fin as string | null),
  revisarHora: Boolean(f.revisar_hora),
  bloqueada: Boolean(f.bloqueada),
  observaciones: opc(f.observaciones as string | null),
  checklist: (f.checklist ?? {}) as Visita['checklist'],
  fallas: (f.fallas ?? []) as Visita['fallas'],
  // La foto se pide aparte (obtenerVisita); aquí solo va su ruta.
  evidencias: ((f.evidencias ?? []) as EvidenciaGuardada[]).map((e) => ({ id: e.id, momento: e.momento, imagen: '', tomadaEn: e.tomadaEn, ruta: e.ruta })),
  firmas: (f.firmas ?? {}) as Visita['firmas'],
  encuesta: opc(f.encuesta as Visita['encuesta'] | null),
});

const aBitacora = (f: Fila): RegistroBitacora => ({
  id: Number(f.id), tabla: f.tabla as TablaBitacora, registroId: Number(f.registro_id), accion: f.accion as AccionBitacora,
  usuarioId: Number(f.usuario_id ?? 0), detalle: String(f.detalle), ocurrioEn: String(f.ocurrio_en),
});

export class SupabaseApi implements Api {
  private readonly db: SupabaseClient;
  /** Fotos que se están subiendo, para no subir dos veces la misma si se guarda seguido. */
  private readonly subidas = new Map<string, Promise<string>>();

  constructor(url: string, llave: string) {
    // La sesión dura lo que la pestaña abierta (igual que antes): sessionStorage.
    const almacen = typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
    this.db = createClient(url, llave, { auth: { storage: almacen, persistSession: true, autoRefreshToken: true } });
  }

  /** Ejecuta una consulta y lanza un error claro si falla. */
  private async q<T = unknown>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
    let r: { data: unknown; error: unknown };
    try {
      r = await p;
    } catch (e) {
      throw new Error(mensajeError(e));
    }
    if (r.error) throw new Error(mensajeError(r.error));
    return r.data as T;
  }

  private rpc<T>(fn: string, args?: Record<string, unknown>) {
    return this.q<T>(this.db.rpc(fn, args));
  }

  private async registrar(tabla: TablaBitacora, registroId: number, accion: AccionBitacora, detalle: string) {
    await this.rpc('iv_registrar', { p_tabla: tabla, p_registro: registroId, p_accion: accion, p_detalle: detalle });
  }

  // --- Acceso ---
  async iniciarSesion(correo: string, contrasena: string) {
    let r;
    try {
      r = await this.db.auth.signInWithPassword({ email: correo.trim().toLowerCase(), password: contrasena });
    } catch (e) {
      throw new Error(mensajeError(e));
    }
    if (r.error) {
      if (/invalid login credentials|invalid_credentials/i.test(r.error.message) || r.error.status === 400) return null;
      throw new Error(mensajeError(r.error));
    }
    const yo = await this.rpc<Fila | null>('mi_usuario');
    if (!yo) { // dado de baja o sin ficha de personal
      await this.db.auth.signOut();
      return null;
    }
    return aUsuario(yo);
  }

  async cerrarSesion() {
    try { await this.db.auth.signOut(); } catch { /* sin conexión: la sesión se pierde al cerrar la pestaña */ }
  }

  async cambiarContrasena(_usuarioId: number, actual: string, nueva: string) {
    return Boolean(await this.rpc<boolean>('cambiar_mi_contrasena', { p_actual: actual, p_nueva: nueva }));
  }

  // --- Personal ---
  async listarUsuarios() {
    return (await this.q<Fila[]>(this.db.from('usuarios').select('id, nombre, correo, rol, activo, debe_cambiar').order('id'))).map(aUsuario);
  }

  async crearUsuario(datos: Omit<Usuario, 'id' | 'debeCambiarContrasena'>, contrasenaTemporal: string) {
    return aUsuario(await this.rpc<Fila>('admin_crear_usuario', {
      p_nombre: datos.nombre, p_correo: datos.correo, p_rol: datos.rol, p_activo: datos.activo, p_contrasena: contrasenaTemporal,
    }));
  }

  async guardarUsuario(u: Usuario, contrasena: string) {
    return aUsuario(await this.rpc<Fila>('admin_guardar_usuario', {
      p_id: u.id, p_nombre: u.nombre, p_correo: u.correo, p_rol: u.rol, p_activo: u.activo, p_contrasena: contrasena,
    }));
  }

  // --- Sucursales ---
  async listarSucursales() {
    return (await this.q<Fila[]>(this.db.from('sucursales').select('*').order('id'))).map(aSucursal);
  }

  private filaSucursal(s: Omit<Sucursal, 'id'>) {
    return {
      codigo: s.codigo.trim().toUpperCase(), nombre: s.nombre.trim(), marca_id: s.marcaId, estado: s.estado,
      municipio_id: s.municipioId || null, activo: s.activo,
    };
  }

  async crearSucursal(datos: Omit<Sucursal, 'id'>) {
    const s = aSucursal(await this.q<Fila>(this.db.from('sucursales').insert(this.filaSucursal(datos)).select().single()));
    await this.registrar('sucursal', s.id, 'alta', `${s.codigo} · ${s.nombre}`);
    return s;
  }

  async guardarSucursal(sucursal: Sucursal) {
    const antes = aSucursal(await this.q<Fila>(this.db.from('sucursales').select('*').eq('id', sucursal.id).single()));
    const s = aSucursal(await this.q<Fila>(this.db.from('sucursales').update(this.filaSucursal(sucursal)).eq('id', sucursal.id).select().single()));
    const accion: AccionBitacora = antes.activo && !s.activo ? 'baja' : 'cambio';
    const detalle = antes.nombre !== s.nombre ? `${antes.nombre} → ${s.nombre}` : `${s.codigo} · ${s.nombre}${accion === 'baja' ? ' · desactivada' : ''}`;
    await this.registrar('sucursal', s.id, accion, detalle);
    return s;
  }

  importarSucursales(filas: FilaImportable[]) {
    return this.rpc<{ creadas: number; actualizadas: number; municipiosNuevos: number }>('admin_importar_sucursales', { filas });
  }

  eliminarSucursales(ids: number[]) {
    return this.rpc<{ eliminadas: number; conservadas: number }>('admin_eliminar_sucursales', { ids });
  }

  // --- Municipios ---
  async listarMunicipios() {
    return (await this.q<Fila[]>(this.db.from('municipios').select('*').order('id')))
      .map((f) => ({ id: Number(f.id), estado: String(f.estado), nombre: String(f.nombre) }));
  }

  async crearMunicipio(estado: string, nombre: string) {
    const f = await this.q<Fila>(this.db.from('municipios').insert({ estado, nombre: normalizarNombre(nombre) }).select().single());
    const m: Municipio = { id: Number(f.id), estado: String(f.estado), nombre: String(f.nombre) };
    await this.registrar('municipio', m.id, 'alta', `${m.nombre}, ${m.estado}`);
    return m;
  }

  // --- Catálogos ---
  async listarCatalogos(): Promise<CatalogosEditables> {
    const [pasos, problemas, opciones, causas] = await Promise.all([
      this.q<Fila[]>(this.db.from('pasos_checklist').select('*').order('tipo_visita_id').order('orden')),
      this.q<Fila[]>(this.db.from('problemas').select('*').order('id')),
      this.q<Fila[]>(this.db.from('opciones_falla').select('*').order('id')),
      this.q<Fila[]>(this.db.from('causas').select('*').order('id')),
    ]);
    return {
      checklist: pasos.map(aPaso),
      problemas: problemas.map((f) => ({ id: Number(f.id), nombre: String(f.nombre) })),
      opciones: opciones.map((f) => ({ id: Number(f.id), problemaId: Number(f.problema_id), nombre: String(f.nombre) })),
      causas: causas.map((f) => ({ id: Number(f.id), nombre: String(f.nombre) })),
    };
  }

  private async pasosDelTipo(tipoVisitaId: number) {
    return (await this.q<Fila[]>(this.db.from('pasos_checklist').select('*').eq('tipo_visita_id', tipoVisitaId).order('orden'))).map(aPaso);
  }

  async crearPaso(tipoVisitaId: number, descripcion: string) {
    const orden = Math.max(0, ...(await this.pasosDelTipo(tipoVisitaId)).map((p) => p.orden)) + 1;
    const paso = aPaso(await this.q<Fila>(this.db.from('pasos_checklist')
      .insert({ tipo_visita_id: tipoVisitaId, orden, descripcion: normalizarTexto(descripcion), obligatorio: true }).select().single()));
    await this.registrar('catalogo', paso.id, 'alta', `Checklist: ${paso.descripcion}`);
    return paso;
  }

  async guardarPaso(paso: ChecklistItem) {
    const antes = aPaso(await this.q<Fila>(this.db.from('pasos_checklist').select('*').eq('id', paso.id).single()));
    const nuevo = aPaso(await this.q<Fila>(this.db.from('pasos_checklist')
      .update({ descripcion: normalizarTexto(paso.descripcion), obligatorio: paso.obligatorio }).eq('id', paso.id).select().single()));
    await this.registrar('catalogo', paso.id, 'cambio', `Checklist: ${antes.descripcion} → ${nuevo.descripcion}`);
    return nuevo;
  }

  async moverPaso(pasoId: number, direccion: -1 | 1) {
    const paso = aPaso(await this.q<Fila>(this.db.from('pasos_checklist').select('*').eq('id', pasoId).single()));
    const orden = await this.pasosDelTipo(paso.tipoVisitaId);
    const i = orden.findIndex((p) => p.id === pasoId);
    const otro = orden[i + direccion];
    if (!otro) return;
    await this.q(this.db.from('pasos_checklist').update({ orden: otro.orden }).eq('id', paso.id));
    await this.q(this.db.from('pasos_checklist').update({ orden: paso.orden }).eq('id', otro.id));
    await this.registrar('catalogo', paso.id, 'cambio', `Checklist: ${paso.descripcion} ${direccion < 0 ? 'sube' : 'baja'} de posición`);
  }

  async eliminarPaso(pasoId: number) {
    const f = await this.q<Fila | null>(this.db.from('pasos_checklist').select('*').eq('id', pasoId).maybeSingle());
    if (!f) return;
    const paso = aPaso(f);
    await this.q(this.db.from('pasos_checklist').delete().eq('id', pasoId));
    // Reacomoda el orden para que no queden huecos.
    const resto = await this.pasosDelTipo(paso.tipoVisitaId);
    await Promise.all(resto.map((p, i) => (p.orden === i + 1 ? null : this.q(this.db.from('pasos_checklist').update({ orden: i + 1 }).eq('id', p.id)))));
    await this.registrar('catalogo', paso.id, 'baja', `Checklist eliminado: ${paso.descripcion}`);
  }

  async crearElemento(lista: 'problemas' | 'causas', nombre: string) {
    const f = await this.q<Fila>(this.db.from(TABLA_LISTA[lista]).insert({ nombre: normalizarTexto(nombre) }).select().single());
    const e: ElementoCatalogo = { id: Number(f.id), nombre: String(f.nombre) };
    await this.registrar('catalogo', e.id, 'alta', `${NOMBRE_LISTA[lista]}: ${e.nombre}`);
    return e;
  }

  async crearOpcion(problemaId: number, nombre: string) {
    const f = await this.q<Fila>(this.db.from('opciones_falla').insert({ problema_id: problemaId, nombre: normalizarTexto(nombre) }).select().single());
    const o: OpcionFalla = { id: Number(f.id), problemaId: Number(f.problema_id), nombre: String(f.nombre) };
    const p = await this.q<Fila | null>(this.db.from('problemas').select('nombre').eq('id', problemaId).maybeSingle());
    await this.registrar('catalogo', o.id, 'alta', `${NOMBRE_LISTA.opciones}: ${p?.nombre ?? ''} → ${o.nombre}`);
    return o;
  }

  async renombrarElemento(lista: ListaFalla, id: number, nombre: string) {
    const antes = await this.q<Fila>(this.db.from(TABLA_LISTA[lista]).select('nombre').eq('id', id).single());
    const f = await this.q<Fila>(this.db.from(TABLA_LISTA[lista]).update({ nombre: normalizarTexto(nombre) }).eq('id', id).select().single());
    await this.registrar('catalogo', id, 'cambio', `${NOMBRE_LISTA[lista]}: ${antes.nombre} → ${f.nombre}`);
    return { id: Number(f.id), nombre: String(f.nombre) };
  }

  async eliminarElemento(lista: ListaFalla, id: number) {
    const e = await this.q<Fila | null>(this.db.from(TABLA_LISTA[lista]).select('nombre').eq('id', id).maybeSingle());
    if (!e) return;
    let detalle = `${NOMBRE_LISTA[lista]} eliminado: ${e.nombre}`;
    if (lista === 'problemas') {
      const suyas = await this.q<Fila[]>(this.db.from('opciones_falla').select('nombre').eq('problema_id', id));
      if (suyas.length) detalle += ` (con ${suyas.length} opciones: ${suyas.map((o) => o.nombre).join(', ')})`;
    }
    await this.q(this.db.from(TABLA_LISTA[lista]).delete().eq('id', id)); // un problema se lleva sus opciones
    await this.registrar('catalogo', id, 'baja', detalle);
  }

  // --- Visitas ---
  async listarVisitas() {
    return (await this.q<Fila[]>(this.db.from('visitas').select('*').order('id'))).map(aVisita);
  }

  async obtenerVisita(id: number) {
    const f = await this.q<Fila | null>(this.db.from('visitas').select('*').eq('id', id).maybeSingle());
    if (!f) return undefined;
    const v = aVisita(f);
    const rutas = v.evidencias.map((e) => (e as Evidencia & { ruta?: string }).ruta).filter((r): r is string => Boolean(r));
    if (rutas.length) {
      // Enlaces temporales (1 hora) para ver las fotos privadas.
      const firmadas = await this.q<{ path: string | null; signedUrl: string }[]>(this.db.storage.from('evidencias').createSignedUrls(rutas, 3600));
      const url = new Map(firmadas.map((x) => [x.path ?? '', x.signedUrl]));
      v.evidencias = v.evidencias.map((e) => ({ ...e, imagen: url.get((e as Evidencia & { ruta?: string }).ruta ?? '') ?? '' }));
    }
    return v;
  }

  async crearVisita(datos: NuevaVisita) {
    const id = await this.rpc<number>('crear_visita', { p: datos });
    const v = await this.obtenerVisita(Number(id));
    if (!v) throw new Error('La visita se creó, pero no se pudo leer. Recarga la página.');
    return v;
  }

  /** Sube las fotos nuevas a Storage y deja en la visita solo sus rutas. */
  private async conFotosSubidas(v: Visita): Promise<Fila> {
    const pendientes = v.evidencias.filter((e) => !(e as Evidencia & { ruta?: string }).ruta && e.imagen.startsWith('data:'));
    let rutasGuardadas = new Map<number, string>();
    let suc: Fila | null = null;
    if (pendientes.length) {
      const actual = await this.q<Fila>(this.db.from('visitas').select('evidencias, folio, sucursales(codigo, marca_id)').eq('id', v.id).single());
      rutasGuardadas = new Map(((actual.evidencias ?? []) as EvidenciaGuardada[]).map((e) => [e.id, e.ruta]));
      suc = { ...(actual.sucursales as Fila), folio: actual.folio };
    }
    const cuenta: Record<string, number> = {};
    const evidencias: EvidenciaGuardada[] = [];
    for (const e of v.evidencias) {
      cuenta[e.momento] = (cuenta[e.momento] ?? 0) + 1;
      let ruta = (e as Evidencia & { ruta?: string }).ruta ?? rutasGuardadas.get(e.id);
      if (!ruta && e.imagen.startsWith('data:') && suc) {
        const clave = `${v.id}:${e.id}`;
        if (!this.subidas.has(clave)) {
          this.subidas.set(clave, this.subirFoto(Number(suc.marca_id), String(suc.codigo), v.fechaProgramada, String(suc.folio), e.momento, cuenta[e.momento], e.imagen));
        }
        try {
          ruta = await this.subidas.get(clave)!;
        } catch (err) {
          this.subidas.delete(clave); // se reintenta en el siguiente guardado
          throw err;
        }
      }
      if (ruta) evidencias.push({ id: e.id, momento: e.momento, ruta, tomadaEn: e.tomadaEn });
    }
    const { evidencias: _e, ...resto } = v;
    return { ...resto, evidencias };
  }

  private async subirFoto(marcaId: number, codigo: string, fecha: string, folio: string, momento: string, num: number, dataUrl: string) {
    const archivo = await (await fetch(dataUrl)).blob();
    for (let copia = 1; copia <= 20; copia++) {
      const ruta = rutaEvidencia(marcaId, codigo, fecha, folio, momento, num, copia);
      const { error } = await this.db.storage.from('evidencias').upload(ruta, archivo, { contentType: 'image/jpeg', upsert: false });
      if (!error) return ruta;
      if (!/exists|duplicate|409/i.test(error.message)) throw new Error(`No se pudo subir la foto: ${mensajeError(error)}`);
      // Ya hay una foto con ese nombre: nunca se sobrescribe, se usa antes_01-2.jpg, -3…
    }
    throw new Error('No se pudo subir la foto: demasiadas fotos con el mismo nombre.');
  }

  async guardarBorrador(visita: Visita) {
    await this.rpc('guardar_visita', { p: await this.conFotosSubidas(visita), p_accion: 'cambio', p_detalle: '', p_borrador: true });
  }

  async guardarVisita(visita: Visita, _usuarioId: number, accion: AccionBitacora, detalle: string) {
    await this.rpc('guardar_visita', { p: await this.conFotosSubidas(visita), p_accion: accion, p_detalle: detalle, p_borrador: false });
    const v = await this.obtenerVisita(visita.id);
    if (!v) throw new Error('Visita no encontrada');
    return v;
  }

  async listarBitacora() {
    return (await this.q<Fila[]>(this.db.from('bitacora').select('*').order('id', { ascending: false }).limit(500))).map(aBitacora);
  }

  async horaServidor() {
    return new Date(await this.rpc<string>('hora_servidor'));
  }

  // --- Respaldo ---
  async usuariosParaRespaldo(): Promise<UsuarioSemilla[]> {
    // Las contraseñas viven en Supabase y no se exportan.
    return (await this.listarUsuarios()).map((u) => ({ ...u, sal: '', hash: '' }));
  }

  cargarRespaldo(archivo: ArchivoSemilla) {
    return this.rpc<{ sucursales: number; municipios: number; personas: number }>('admin_cargar_respaldo', { archivo });
  }

  // Con la base real no hay "reiniciar datos de prueba".
  async reiniciar() { throw new Error('Con la base de datos real no se pueden reiniciar los datos.'); }
  async respaldoDisponible() { return null; }
  async restaurarRespaldo() { return false; }
}
