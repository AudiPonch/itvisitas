// Implementación de prueba: guarda todo en localStorage del navegador.
// NO usar en producción. Solo sirve para validar la interfaz.
import type {
  AccionBitacora, CatalogosEditables, ChecklistItem, ElementoCatalogo, Falla, ListaFalla, Municipio, OpcionFalla, RegistroBitacora, Sucursal, TablaBitacora, Usuario, Visita,
} from '../types';
import { CAUSAS_INICIAL, CHECKLIST_INICIAL, OPCIONES_INICIAL, PROBLEMAS_INICIAL } from './catalogos';
import { aVariasOpciones, convertirCatalogos, convertirFalla, esFormatoViejo, type FallaUnaOpcion, type FallaVieja } from '../logic/catalogosFallas';
import { normalizarNombre, normalizarTexto } from '../logic/validaciones';
import { buscarMunicipio, type FilaImportable } from '../logic/importacion';
import { hashContrasena, nuevaSal } from '../logic/seguridad';
import type { Api, NuevaVisita } from './api';
import { semillaArchivo } from './semillaArchivo';
import { formatoFolio } from '../logic/formato';
import type { ArchivoSemilla } from '../logic/semilla';

const CLAVE = 'visitas-app-v0.2';
/** Copia de todo lo que había antes del último reinicio, para poder recuperarlo. */
const CLAVE_RESPALDO = 'visitas-app-respaldo';

/** Usuario tal como se guarda: con sal y hash, nunca con la contraseña. */
interface UsuarioGuardado extends Usuario {
  sal: string;
  hash: string;
}

const VERSION_DATOS = 7;

interface Estado {
  version?: number;
  sig: { visita: number; bitacora: number; usuario: number; sucursal: number; municipio: number };
  visitas: Visita[];
  usuarios: UsuarioGuardado[];
  sucursales: Sucursal[];
  municipios: Municipio[];
  catalogos: CatalogosEditables;
  bitacora: RegistroBitacora[];
  /** exportadoEn del datos/semilla.json ya aplicado (para aplicar uno nuevo una sola vez). */
  semilla?: string;
}

const catalogosIniciales = (): CatalogosEditables => structuredClone({
  checklist: CHECKLIST_INICIAL, problemas: PROBLEMAS_INICIAL, opciones: OPCIONES_INICIAL, causas: CAUSAS_INICIAL,
});

const NOMBRE_LISTA: Record<ListaFalla, string> = { problemas: 'Problema', opciones: 'Opción de falla', causas: 'Causa raíz' };

const hoyMas = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const nueva = (id: number, datos: NuevaVisita): Visita => ({
  id, folio: formatoFolio(id), ...datos, estado: 'Programada', revisarHora: false, bloqueada: false,
  checklist: {}, fallas: [], evidencias: [], firmas: {},
});

// Contraseña de todos los usuarios de ejemplo: Demo1234 (hash con sal "demo")
const HASH_DEMO = '1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d';

const MUNICIPIOS_EJEMPLO: Municipio[] = [
  { id: 1, estado: 'Ciudad de México', nombre: 'Cuauhtémoc' },
  { id: 2, estado: 'Ciudad de México', nombre: 'Tlalpan' },
  { id: 3, estado: 'Estado de México', nombre: 'Naucalpan de Juárez' },
  { id: 4, estado: 'Estado de México', nombre: 'Toluca' },
  { id: 5, estado: 'Puebla', nombre: 'Puebla' },
  { id: 6, estado: 'Querétaro', nombre: 'Querétaro' },
];

/**
 * Actualiza datos guardados por versiones anteriores del prototipo sin perder
 * el personal ni las visitas que ya capturaste: región → estado, BB- → BRB-.
 */
function migrar(e: Estado): Estado {
  if ((e.version ?? 2) >= VERSION_DATOS) return e;
  if ((e.version ?? 2) >= 4) return migrarV5(e); // v4 y v5 pasan por aquí
  // v3 → v4: catálogos editables
  if ((e.version ?? 2) >= 3) return migrarV5(e);
  const REGION_A_ESTADO: Record<string, string> = { CDMX: 'Ciudad de México', Edomex: 'Estado de México', Puebla: 'Puebla', 'Bajío': 'Querétaro' };
  const MUNICIPIO_POR_CODIGO: Record<string, number> = { 'PP-001': 1, 'PP-002': 2, 'PB-001': 3, 'PB-002': 4, 'BB-001': 5, 'BB-002': 6 };
  e.municipios = structuredClone(MUNICIPIOS_EJEMPLO);
  e.sig = { ...e.sig, municipio: MUNICIPIOS_EJEMPLO.length + 1 };
  e.sucursales = e.sucursales.map((s) => {
    const vieja = s as Sucursal & { region?: string };
    const { region: _r, ...resto } = vieja;
    return {
      ...resto,
      codigo: s.codigo.replace(/^BB-/, 'BRB-'),
      estado: s.estado ?? REGION_A_ESTADO[vieja.region ?? ''] ?? '',
      municipioId: s.municipioId ?? MUNICIPIO_POR_CODIGO[s.codigo] ?? 0,
    };
  });
  return migrarV5(e);
}

/** v4 → v5: fallas en dos niveles (problema → opción) y eliminación definitiva en catálogos. */
function migrarV5(e: Estado): Estado {
  if (!e.catalogos) e.catalogos = catalogosIniciales();
  const c: unknown = e.catalogos;
  if (esFormatoViejo(c)) {
    const nuevos = convertirCatalogos(c);
    e.visitas = e.visitas.map((v) => ({ ...v, fallas: v.fallas.map((f) => convertirFalla(f as unknown as FallaVieja, c, nuevos)) }));
    e.catalogos = nuevos;
  }
  // v5 → v6: una falla puede tener varias opciones del mismo tipo.
  e.visitas = e.visitas.map((v) => ({ ...v, fallas: v.fallas.map((f) => aVariasOpciones(f as Falla | FallaUnaOpcion)) }));
  // v6 → v7: folio automático para las visitas que ya existían (en el orden en que se crearon).
  e.visitas = e.visitas.map((v) => ({ ...v, folio: v.folio ?? formatoFolio(v.id) }));
  e.version = VERSION_DATOS;
  return e;
}

function semilla(): Estado {
  const u = (id: number, nombre: string, correo: string, rol: Usuario['rol']): UsuarioGuardado =>
    ({ id, nombre, correo, rol, activo: true, debeCambiarContrasena: false, sal: 'demo', hash: HASH_DEMO });
  const s = (id: number, codigo: string, nombre: string, marcaId: number, estado: string, municipioId: number): Sucursal =>
    ({ id, codigo, nombre, marcaId, estado, municipioId, activo: true });
  const v = (id: number, sucursalId: number, ingenieroId: number, tipoVisitaId: number, dias: number, hora: string) =>
    nueva(id, { sucursalId, ingenieroId, coordinadorId: 2, tipoVisitaId, fechaProgramada: hoyMas(dias), horaProgramada: hora });
  // Con datos/semilla.json se arranca con tus sucursales, municipios y catálogos.
  const archivo = semillaArchivo;
  const sucursales: Sucursal[] = archivo ? structuredClone(archivo.sucursales) : [
    s(1, 'PP-001', 'Pollo Pepe Centro', 1, 'Ciudad de México', 1),
    s(2, 'PP-002', 'Pollo Pepe Tlalpan', 1, 'Ciudad de México', 2),
    s(3, 'PB-001', 'Pollo Bronco Satélite', 2, 'Estado de México', 3),
    s(4, 'PB-002', 'Pollo Bronco Toluca', 2, 'Estado de México', 4),
    s(5, 'BRB-001', 'Barbacos Puebla Centro', 3, 'Puebla', 5),
    s(6, 'BRB-002', 'Barbacos Querétaro', 3, 'Querétaro', 6),
  ];
  const municipios = archivo ? structuredClone(archivo.municipios) : structuredClone(MUNICIPIOS_EJEMPLO);
  // Visitas de ejemplo sobre las primeras sucursales activas que existan.
  const activas = sucursales.filter((x) => x.activo).sort((a, b) => a.id - b.id).map((x) => x.id);
  const suc = (n: number) => activas[n % Math.max(1, activas.length)];
  const plan: [number, number, number, number, string][] = [[0, 7, 1, 0, '09:00'], [2, 7, 2, 0, '13:00'], [1, 8, 1, 0, '10:30'], [4, 7, 3, 1, '09:30'], [5, 9, 2, 2, '11:00']];
  const visitas = activas.length ? plan.map(([n, ing, tipo, dias, hora], i) => v(i + 1, suc(n), ing, tipo, dias, hora)) : [];
  const maxId = (xs: { id: number }[]) => xs.reduce((m, x) => Math.max(m, x.id), 0);
  const usuarios = agregarUsuarios([
      u(1, 'Administrador TI', 'admin@ejemplo.com', 'Administrador'),
      u(2, 'Coordinación TI', 'coordinacion@ejemplo.com', 'Coordinador'),
      u(7, 'Luis Hernández', 'luis.hernandez@ejemplo.com', 'Ingeniero'),
      u(8, 'Ana Martínez', 'ana.martinez@ejemplo.com', 'Ingeniero'),
      u(9, 'Jorge Ramírez', 'jorge.ramirez@ejemplo.com', 'Ingeniero'),
    ], archivo?.usuarios);
  return {
    version: VERSION_DATOS,
    sig: { visita: visitas.length + 1, bitacora: 1, usuario: maxId(usuarios) + 1, sucursal: maxId(sucursales) + 1, municipio: maxId(municipios) + 1 },
    municipios,
    catalogos: archivo ? structuredClone(archivo.catalogos) : catalogosIniciales(),
    semilla: archivo?.exportadoEn,
    usuarios,
    sucursales,
    visitas,
    bitacora: [],
  };
}

/** Agrega del archivo al personal que no exista (por correo). Los de la app no se tocan. */
function agregarUsuarios(actuales: UsuarioGuardado[], delArchivo?: UsuarioGuardado[]): UsuarioGuardado[] {
  const lista = [...actuales];
  const correos = new Set(lista.map((x) => x.correo.toLowerCase()));
  let sig = lista.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  for (const x of delArchivo ?? []) {
    // Ya existe: mismo correo, o la misma persona (id y nombre) con el correo corregido en la app.
    if (correos.has(x.correo.toLowerCase()) || lista.some((y) => y.id === x.id && y.nombre === x.nombre)) continue;
    const id = lista.some((y) => y.id === x.id) ? sig++ : x.id;
    sig = Math.max(sig, id + 1);
    lista.push({ ...structuredClone(x), id, correo: x.correo.toLowerCase() });
    correos.add(x.correo.toLowerCase());
  }
  return lista;
}

const espera = () => new Promise((r) => setTimeout(r, 120)); // simula la red
// También limpia campos de versiones anteriores (numEmpleado) guardados en el navegador.
const publico = ({ sal: _s, hash: _h, ...u }: UsuarioGuardado): Usuario => {
  const { numEmpleado: _n, ...limpio } = u as Usuario & { numEmpleado?: string };
  return { ...limpio, debeCambiarContrasena: !!limpio.debeCambiarContrasena };
};

export class MockApi implements Api {
  private estado: Estado;

  constructor() {
    let cargado: Estado | null = null;
    try {
      const texto = globalThis.localStorage?.getItem(CLAVE);
      cargado = texto ? (JSON.parse(texto) as Estado) : null;
    } catch {
      cargado = null;
    }
    this.estado = cargado ? migrar(cargado) : semilla();
    this.aplicarSemillaNueva();
    this.guardar();
  }

  /**
   * Si en datos/ hay un semilla.json que todavía no se aplicó, toma de ahí sucursales,
   * municipios y catálogos. Conserva personal y bitácora; antes guarda una copia.
   */
  private aplicarSemillaNueva() {
    const archivo = semillaArchivo;
    if (!archivo || this.estado.semilla === archivo.exportadoEn) return;
    this.cargarArchivo(archivo);
  }

  /** Toma sucursales, municipios y catálogos del archivo; agrega el personal que falte. Antes guarda una copia. */
  private cargarArchivo(archivo: ArchivoSemilla) {
    this.respaldar();
    const ids = new Set(archivo.sucursales.map((x) => x.id));
    const maxId = (xs: { id: number }[]) => xs.reduce((m, x) => Math.max(m, x.id), 0);
    this.estado.sucursales = structuredClone(archivo.sucursales);
    this.estado.municipios = structuredClone(archivo.municipios);
    this.estado.catalogos = structuredClone(archivo.catalogos);
    this.estado.visitas = this.estado.visitas.filter((v) => ids.has(v.sucursalId));
    this.estado.sig = { ...this.estado.sig, sucursal: maxId(archivo.sucursales) + 1, municipio: maxId(archivo.municipios) + 1 };
    this.estado.usuarios = agregarUsuarios(this.estado.usuarios, archivo.usuarios);
    this.estado.sig.usuario = Math.max(this.estado.sig.usuario, this.estado.usuarios.reduce((m, x) => Math.max(m, x.id), 0) + 1);
    this.estado.semilla = archivo.exportadoEn;
  }

  async cargarRespaldo(archivo: ArchivoSemilla, actorId: number) {
    await espera();
    const personasAntes = this.estado.usuarios.length;
    this.cargarArchivo(archivo);
    const r = { sucursales: archivo.sucursales.length, municipios: archivo.municipios.length, personas: this.estado.usuarios.length - personasAntes };
    this.registrar('sucursal', 0, actorId, 'cambio',
      `Respaldo cargado (${archivo.exportadoEn.slice(0, 10)}): ${r.sucursales} sucursales, ${r.municipios} municipios, ${r.personas} personas nuevas`);
    this.guardar();
    return r;
  }

  async usuariosParaRespaldo() {
    return this.estado.usuarios.map((x) => ({ ...publico(x), sal: x.sal, hash: x.hash }));
  }

  private respaldar() {
    try {
      globalThis.localStorage?.setItem(CLAVE_RESPALDO, JSON.stringify({ guardadoEn: new Date().toISOString(), estado: this.estado }));
    } catch {
      // Sin espacio: se continúa de todos modos.
    }
  }

  private guardar() {
    try {
      globalThis.localStorage?.setItem(CLAVE, JSON.stringify(this.estado));
    } catch {
      // Sin espacio o sin localStorage: los datos quedan solo en memoria.
    }
  }

  private registrar(tabla: TablaBitacora, registroId: number, usuarioId: number, accion: AccionBitacora, detalle: string) {
    this.estado.bitacora.unshift({
      id: this.estado.sig.bitacora++, tabla, registroId, accion, usuarioId, detalle,
      ocurrioEn: new Date().toISOString(),
    });
  }

  // --- Acceso ---
  async iniciarSesion(correo: string, contrasena: string) {
    await espera();
    const u = this.estado.usuarios.find((x) => x.correo.toLowerCase() === correo.trim().toLowerCase());
    if (!u || !u.activo) return null;
    return (await hashContrasena(u.sal, contrasena)) === u.hash ? publico(u) : null;
  }

  async cambiarContrasena(usuarioId: number, actual: string, nueva: string) {
    await espera();
    const u = this.estado.usuarios.find((x) => x.id === usuarioId);
    if (!u || (await hashContrasena(u.sal, actual)) !== u.hash) return false;
    u.sal = nuevaSal();
    u.hash = await hashContrasena(u.sal, nueva);
    u.debeCambiarContrasena = false;
    this.registrar('usuario', u.id, u.id, 'cambio', `${u.nombre} cambió su contraseña`);
    this.guardar();
    return true;
  }

  // --- Personal ---
  async listarUsuarios() {
    await espera();
    return this.estado.usuarios.map(publico);
  }

  async crearUsuario(datos: Omit<Usuario, 'id' | 'debeCambiarContrasena'>, contrasenaTemporal: string, actorId: number) {
    await espera();
    const sal = nuevaSal();
    const u: UsuarioGuardado = { ...datos, correo: datos.correo.trim().toLowerCase(), id: this.estado.sig.usuario++, debeCambiarContrasena: true, sal, hash: await hashContrasena(sal, contrasenaTemporal) };
    this.estado.usuarios.push(u);
    this.registrar('usuario', u.id, actorId, 'alta', `${u.nombre} · ${u.rol} · contraseña temporal`);
    this.guardar();
    return publico(u);
  }

  async guardarUsuario(usuario: Usuario, contrasena: string, actorId: number) {
    await espera();
    const i = this.estado.usuarios.findIndex((x) => x.id === usuario.id);
    if (i < 0) throw new Error('Usuario no encontrado');
    const antes = this.estado.usuarios[i];
    const nuevo: UsuarioGuardado = { ...antes, ...usuario, correo: usuario.correo.trim().toLowerCase() };
    if (contrasena) {
      nuevo.sal = nuevaSal();
      nuevo.hash = await hashContrasena(nuevo.sal, contrasena);
      nuevo.debeCambiarContrasena = true; // es temporal
    }
    this.estado.usuarios[i] = nuevo;
    const accion: AccionBitacora = antes.activo && !nuevo.activo ? 'baja' : 'cambio';
    const detalle = accion === 'baja' ? `Dado de baja: ${nuevo.nombre}` : `${nuevo.nombre}${contrasena ? ' · contraseña temporal asignada' : ''}${!antes.activo && nuevo.activo ? ' · reactivado' : ''}`;
    this.registrar('usuario', nuevo.id, actorId, accion, detalle);
    this.guardar();
    return publico(nuevo);
  }

  // --- Sucursales ---
  async listarSucursales() {
    await espera();
    return structuredClone(this.estado.sucursales);
  }

  async crearSucursal(datos: Omit<Sucursal, 'id'>, actorId: number) {
    await espera();
    const s: Sucursal = { ...datos, codigo: datos.codigo.trim().toUpperCase(), nombre: datos.nombre.trim(), id: this.estado.sig.sucursal++ };
    this.estado.sucursales.push(s);
    this.registrar('sucursal', s.id, actorId, 'alta', `${s.codigo} · ${s.nombre}`);
    this.guardar();
    return structuredClone(s);
  }

  async guardarSucursal(sucursal: Sucursal, actorId: number) {
    await espera();
    const i = this.estado.sucursales.findIndex((x) => x.id === sucursal.id);
    if (i < 0) throw new Error('Sucursal no encontrada');
    const antes = this.estado.sucursales[i];
    const nueva = { ...sucursal, codigo: sucursal.codigo.trim().toUpperCase(), nombre: sucursal.nombre.trim() };
    this.estado.sucursales[i] = nueva;
    const accion: AccionBitacora = antes.activo && !nueva.activo ? 'baja' : 'cambio';
    const detalle = antes.nombre !== nueva.nombre ? `${antes.nombre} → ${nueva.nombre}` : `${nueva.codigo} · ${nueva.nombre}${accion === 'baja' ? ' · desactivada' : ''}`;
    this.registrar('sucursal', nueva.id, actorId, accion, detalle);
    this.guardar();
    return structuredClone(nueva);
  }

  async importarSucursales(filas: FilaImportable[], actorId: number) {
    await espera();
    let creadas = 0, actualizadas = 0, municipiosNuevos = 0;
    for (const f of filas) {
      let municipioId = 0;
      if (f.estado && f.municipio) {
        let m = buscarMunicipio(f.estado, f.municipio, this.estado.municipios);
        if (!m) {
          m = { id: this.estado.sig.municipio++, estado: f.estado, nombre: normalizarNombre(f.municipio) };
          this.estado.municipios.push(m);
          municipiosNuevos++;
        }
        municipioId = m.id;
      }
      const datos = { codigo: f.codigo, nombre: f.nombre, marcaId: f.marcaId, estado: f.estado, municipioId, activo: f.activo };
      const i = this.estado.sucursales.findIndex((s) => s.codigo.toUpperCase() === f.codigo);
      if (i >= 0) { this.estado.sucursales[i] = { ...this.estado.sucursales[i], ...datos }; actualizadas++; }
      else { this.estado.sucursales.push({ id: this.estado.sig.sucursal++, ...datos }); creadas++; }
    }
    this.registrar('sucursal', 0, actorId, 'alta', `Importación CSV: ${creadas} nuevas, ${actualizadas} actualizadas, ${municipiosNuevos} municipios nuevos`);
    this.guardar();
    return { creadas, actualizadas, municipiosNuevos };
  }

  async eliminarSucursales(ids: number[], actorId: number) {
    await espera();
    const conVisita = new Set(this.estado.visitas.map((v) => v.sucursalId));
    const borrar = this.estado.sucursales.filter((s) => ids.includes(s.id) && !s.activo && !conVisita.has(s.id));
    const quitar = new Set(borrar.map((s) => s.id));
    this.estado.sucursales = this.estado.sucursales.filter((s) => !quitar.has(s.id));
    const conservadas = ids.length - borrar.length;
    if (borrar.length) {
      this.registrar('sucursal', borrar.length === 1 ? borrar[0].id : 0, actorId, 'baja',
        `Eliminadas ${borrar.length} sucursales inactivas: ${borrar.map((s) => s.codigo).join(', ')}`);
    }
    this.guardar();
    return { eliminadas: borrar.length, conservadas };
  }

  // --- Municipios ---
  async listarMunicipios() {
    await espera();
    return structuredClone(this.estado.municipios);
  }

  async crearMunicipio(estado: string, nombre: string, actorId: number) {
    await espera();
    const m: Municipio = { id: this.estado.sig.municipio++, estado, nombre: normalizarNombre(nombre) };
    this.estado.municipios.push(m);
    this.registrar('municipio', m.id, actorId, 'alta', `${m.nombre}, ${m.estado}`);
    this.guardar();
    return structuredClone(m);
  }

  // --- Catálogos editables ---
  async listarCatalogos() {
    await espera();
    return structuredClone(this.estado.catalogos);
  }

  async crearPaso(tipoVisitaId: number, descripcion: string, actorId: number) {
    await espera();
    const c = this.estado.catalogos.checklist;
    const del = c.filter((p) => p.tipoVisitaId === tipoVisitaId);
    const paso: ChecklistItem = {
      id: Math.max(0, ...c.map((p) => p.id)) + 1, tipoVisitaId, orden: Math.max(0, ...del.map((p) => p.orden)) + 1,
      descripcion: normalizarTexto(descripcion), obligatorio: true,
    };
    c.push(paso);
    this.registrar('catalogo', paso.id, actorId, 'alta', `Checklist: ${paso.descripcion}`);
    this.guardar();
    return structuredClone(paso);
  }

  async guardarPaso(paso: ChecklistItem, actorId: number) {
    await espera();
    const c = this.estado.catalogos.checklist;
    const i = c.findIndex((p) => p.id === paso.id);
    if (i < 0) throw new Error('Paso no encontrado');
    const antes = c[i];
    c[i] = { ...paso, descripcion: normalizarTexto(paso.descripcion) };
    this.registrar('catalogo', paso.id, actorId, 'cambio', `Checklist: ${antes.descripcion} → ${c[i].descripcion}`);
    this.guardar();
    return structuredClone(c[i]);
  }

  async eliminarPaso(pasoId: number, actorId: number) {
    await espera();
    const c = this.estado.catalogos;
    const paso = c.checklist.find((p) => p.id === pasoId);
    if (!paso) return;
    c.checklist = c.checklist.filter((p) => p.id !== pasoId);
    // Reacomoda el orden para que no queden huecos.
    c.checklist.filter((p) => p.tipoVisitaId === paso.tipoVisitaId).sort((a, b) => a.orden - b.orden).forEach((p, i) => { p.orden = i + 1; });
    this.registrar('catalogo', paso.id, actorId, 'baja', `Checklist eliminado: ${paso.descripcion}`);
    this.guardar();
  }

  async moverPaso(pasoId: number, direccion: -1 | 1, actorId: number) {
    await espera();
    const c = this.estado.catalogos.checklist;
    const paso = c.find((p) => p.id === pasoId);
    if (!paso) return;
    const orden = c.filter((p) => p.tipoVisitaId === paso.tipoVisitaId).sort((a, b) => a.orden - b.orden);
    const i = orden.findIndex((p) => p.id === pasoId);
    const otro = orden[i + direccion];
    if (!otro) return;
    [paso.orden, otro.orden] = [otro.orden, paso.orden];
    this.registrar('catalogo', paso.id, actorId, 'cambio', `Checklist: ${paso.descripcion} ${direccion < 0 ? 'sube' : 'baja'} de posición`);
    this.guardar();
  }

  async crearElemento(lista: 'problemas' | 'causas', nombre: string, actorId: number) {
    await espera();
    const l = this.estado.catalogos[lista];
    const e: ElementoCatalogo = { id: Math.max(0, ...l.map((x) => x.id)) + 1, nombre: normalizarTexto(nombre) };
    l.push(e);
    this.registrar('catalogo', e.id, actorId, 'alta', `${NOMBRE_LISTA[lista]}: ${e.nombre}`);
    this.guardar();
    return structuredClone(e);
  }

  async crearOpcion(problemaId: number, nombre: string, actorId: number) {
    await espera();
    const l = this.estado.catalogos.opciones;
    const o: OpcionFalla = { id: Math.max(0, ...l.map((x) => x.id)) + 1, problemaId, nombre: normalizarTexto(nombre) };
    l.push(o);
    const problema = this.estado.catalogos.problemas.find((p) => p.id === problemaId)?.nombre ?? '';
    this.registrar('catalogo', o.id, actorId, 'alta', `${NOMBRE_LISTA.opciones}: ${problema} → ${o.nombre}`);
    this.guardar();
    return structuredClone(o);
  }

  /** Renombra. El nuevo nombre también se corrige en las fallas ya registradas. */
  async renombrarElemento(lista: ListaFalla, id: number, nombre: string, actorId: number) {
    await espera();
    const l: ElementoCatalogo[] = this.estado.catalogos[lista];
    const e = l.find((x) => x.id === id);
    if (!e) throw new Error('Elemento no encontrado');
    const antes = e.nombre;
    e.nombre = normalizarTexto(nombre);
    for (const v of this.estado.visitas) for (const f of v.fallas) {
      if (lista === 'problemas' && f.problemaId === id) f.problema = e.nombre;
      if (lista === 'opciones') f.opcionIds.forEach((oid, i) => { if (oid === id) f.opciones[i] = e.nombre; });
      if (lista === 'causas' && f.causaFallaId === id) f.causa = e.nombre;
    }
    this.registrar('catalogo', id, actorId, 'cambio', `${NOMBRE_LISTA[lista]}: ${antes} → ${e.nombre}`);
    this.guardar();
    return structuredClone(e);
  }

  /** Elimina definitivamente. Un problema se lleva sus opciones. Las fallas ya registradas conservan el nombre. */
  async eliminarElemento(lista: ListaFalla, id: number, actorId: number) {
    await espera();
    const c = this.estado.catalogos;
    const e = (c[lista] as ElementoCatalogo[]).find((x) => x.id === id);
    if (!e) return;
    let detalle = `${NOMBRE_LISTA[lista]} eliminado: ${e.nombre}`;
    if (lista === 'problemas') {
      const suyas = c.opciones.filter((o) => o.problemaId === id);
      c.problemas = c.problemas.filter((x) => x.id !== id);
      c.opciones = c.opciones.filter((o) => o.problemaId !== id);
      if (suyas.length) detalle += ` (con ${suyas.length} opciones: ${suyas.map((o) => o.nombre).join(', ')})`;
    } else if (lista === 'opciones') c.opciones = c.opciones.filter((x) => x.id !== id);
    else c.causas = c.causas.filter((x) => x.id !== id);
    this.registrar('catalogo', id, actorId, 'baja', detalle);
    this.guardar();
  }

  // --- Visitas ---
  async listarVisitas() {
    await espera();
    return structuredClone(this.estado.visitas);
  }

  async obtenerVisita(id: number) {
    await espera();
    const v = this.estado.visitas.find((x) => x.id === id);
    return v ? structuredClone(v) : undefined;
  }

  async eliminarVisitas(ids: number[], actorId: number) {
    await espera();
    const quitar = new Set(ids);
    const borrar = this.estado.visitas.filter((v) => quitar.has(v.id));
    if (!borrar.length) throw new Error('Esas visitas ya no existen.');
    this.estado.visitas = this.estado.visitas.filter((v) => !quitar.has(v.id));
    this.estado.bitacora = this.estado.bitacora.filter((b) => !(b.tabla === 'visita' && quitar.has(b.registroId)));
    const maximo = this.estado.visitas.reduce((m, v) => Math.max(m, v.id), 0);
    this.estado.sig.visita = maximo + 1;
    const folios = borrar.map((v) => v.folio);
    const siguienteFolio = formatoFolio(maximo + 1);
    this.registrar('visita', 0, actorId, 'baja', `Eliminadas ${folios.length} visitas: ${folios.join(', ')} · siguiente folio ${siguienteFolio}`);
    this.guardar();
    return { eliminadas: folios.length, folios, folioLiberado: true, siguienteFolio };
  }

  async crearVisita(datos: NuevaVisita, usuarioId: number) {
    await espera();
    const v = nueva(this.estado.sig.visita++, datos);
    this.estado.visitas.push(v);
    this.registrar('visita', v.id, usuarioId, 'alta', `${v.folio} · programada ${v.fechaProgramada} ${v.horaProgramada}`);
    this.guardar();
    return structuredClone(v);
  }

  async guardarBorrador(visita: Visita) {
    const i = this.estado.visitas.findIndex((x) => x.id === visita.id);
    if (i < 0 || this.estado.visitas[i].bloqueada) return;
    this.estado.visitas[i] = structuredClone(visita);
    this.guardar();
  }

  async guardarVisita(visita: Visita, usuarioId: number, accion: AccionBitacora, detalle: string) {
    await espera();
    const i = this.estado.visitas.findIndex((x) => x.id === visita.id);
    if (i < 0) throw new Error('Visita no encontrada');
    if (this.estado.visitas[i].bloqueada && accion !== 'cambio') throw new Error('La visita está cerrada y bloqueada');
    this.estado.visitas[i] = structuredClone(visita);
    this.registrar('visita', visita.id, usuarioId, accion, detalle);
    this.guardar();
    return structuredClone(visita);
  }

  async listarBitacora() {
    await espera();
    return structuredClone(this.estado.bitacora);
  }

  async horaServidor() {
    return new Date();
  }

  async reiniciar() {
    this.respaldar();
    this.estado = semilla();
    this.guardar();
  }

  private leerRespaldo(): { guardadoEn: string; estado: Estado } | null {
    try {
      const texto = globalThis.localStorage?.getItem(CLAVE_RESPALDO);
      const r = texto ? JSON.parse(texto) : null;
      return r?.estado?.sucursales ? r : null;
    } catch {
      return null;
    }
  }

  async respaldoDisponible() {
    return this.leerRespaldo()?.guardadoEn ?? null;
  }

  async restaurarRespaldo() {
    const r = this.leerRespaldo();
    if (!r) return false;
    // El reinicio de hoy también queda respaldado, por si se restaura por error.
    const actual = this.estado;
    this.estado = migrar(r.estado);
    // Lo recuperado manda: no se vuelve a aplicar encima el semilla.json actual.
    this.estado.semilla = semillaArchivo?.exportadoEn;
    this.guardar();
    try {
      globalThis.localStorage?.setItem(CLAVE_RESPALDO, JSON.stringify({ guardadoEn: new Date().toISOString(), estado: actual }));
    } catch { /* sin espacio */ }
    return true;
  }
}
