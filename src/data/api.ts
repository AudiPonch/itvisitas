// Contrato entre las pantallas y los datos. Lo cumplen tres versiones:
//   SupabaseApi → Supabase (base de datos, inicio de sesión y fotos en la nube). Producción.
//   HttpApi     → API en Python + SQL Server (versión anterior).
//   MockApi     → datos de prueba guardados en el navegador.
import type {
  AccionBitacora, CatalogosEditables, ChecklistItem, ElementoCatalogo, ListaFalla, Municipio, OpcionFalla, RegistroBitacora, Sucursal, Usuario, Visita,
} from '../types';
import { MockApi } from './mockApi';
import { HttpApi } from './httpApi';
import { SupabaseApi } from './supabaseApi';
import type { FilaImportable } from '../logic/importacion';

export type NuevaVisita = Pick<
  Visita,
  'sucursalId' | 'ingenieroId' | 'coordinadorId' | 'tipoVisitaId' | 'fechaProgramada' | 'horaProgramada'
>;

import type { ArchivoSemilla, UsuarioSemilla } from '../logic/semilla';

export interface Api {
  // --- Acceso ---
  /** Devuelve el usuario si el correo y la contraseña son correctos y está activo. */
  iniciarSesion(correo: string, contrasena: string): Promise<Usuario | null>;
  /** Cierra la sesión en el servidor (si aplica). */
  cerrarSesion?(): Promise<void>;
  /** El usuario cambia su propia contraseña. Devuelve false si la actual no es correcta. */
  cambiarContrasena(usuarioId: number, actual: string, nueva: string): Promise<boolean>;

  // --- Personal (solo Administrador) ---
  listarUsuarios(): Promise<Usuario[]>;
  /** contrasenaTemporal: el usuario deberá cambiarla en su primer acceso. */
  crearUsuario(datos: Omit<Usuario, 'id' | 'debeCambiarContrasena'>, contrasenaTemporal: string, actorId: number): Promise<Usuario>;
  /** contrasena vacía = no se cambia; con valor = nueva temporal y se pide cambiarla. */
  guardarUsuario(usuario: Usuario, contrasena: string, actorId: number): Promise<Usuario>;

  // --- Sucursales (solo Administrador) ---
  listarSucursales(): Promise<Sucursal[]>;
  crearSucursal(datos: Omit<Sucursal, 'id'>, actorId: number): Promise<Sucursal>;
  guardarSucursal(sucursal: Sucursal, actorId: number): Promise<Sucursal>;
  /** Importa filas ya revisadas: crea municipios que falten, crea o actualiza (por código) sucursales. */
  importarSucursales(filas: FilaImportable[], actorId: number): Promise<{ creadas: number; actualizadas: number; municipiosNuevos: number }>;
  /** Borra definitivamente sucursales INACTIVAS sin visitas. Las que tienen historial se conservan. */
  eliminarSucursales(ids: number[], actorId: number): Promise<{ eliminadas: number; conservadas: number }>;

  // --- Municipios / alcaldías (catálogo que crece desde Sucursales) ---
  listarMunicipios(): Promise<Municipio[]>;
  crearMunicipio(estado: string, nombre: string, actorId: number): Promise<Municipio>;

  // --- Catálogos editables (solo Administrador) ---
  listarCatalogos(): Promise<CatalogosEditables>;
  crearPaso(tipoVisitaId: number, descripcion: string, actorId: number): Promise<ChecklistItem>;
  guardarPaso(paso: ChecklistItem, actorId: number): Promise<ChecklistItem>;
  /** Sube (-1) o baja (+1) un paso dentro de su tipo de visita. */
  moverPaso(pasoId: number, direccion: -1 | 1, actorId: number): Promise<void>;
  /** Borra el paso definitivamente. */
  eliminarPaso(pasoId: number, actorId: number): Promise<void>;
  crearElemento(lista: 'problemas' | 'causas', nombre: string, actorId: number): Promise<ElementoCatalogo>;
  crearOpcion(problemaId: number, nombre: string, actorId: number): Promise<OpcionFalla>;
  renombrarElemento(lista: ListaFalla, id: number, nombre: string, actorId: number): Promise<ElementoCatalogo>;
  /** Borra definitivamente. Un problema se lleva sus opciones; las fallas registradas conservan el nombre. */
  eliminarElemento(lista: ListaFalla, id: number, actorId: number): Promise<void>;

  // --- Visitas ---
  listarVisitas(): Promise<Visita[]>;
  obtenerVisita(id: number): Promise<Visita | undefined>;
  crearVisita(datos: NuevaVisita, usuarioId: number): Promise<Visita>;
  /** Guarda avances sin registrar en bitácora (checklist, fotos, firmas en curso). */
  guardarBorrador(visita: Visita): Promise<void>;
  /** Guarda la visita y deja el movimiento en la bitácora. */
  guardarVisita(visita: Visita, usuarioId: number, accion: AccionBitacora, detalle: string): Promise<Visita>;

  /** Reporte en PDF de una visita cerrada. Solo con la base de datos real (lo genera la API en Python). */
  descargarReporte?(visitaId: number): Promise<Blob>;
  /** Solo Administrador: borra definitivamente visitas (de prueba) y libera su folio si son las últimas. */
  eliminarVisitas?(ids: number[], actorId: number): Promise<ResultadoEliminarVisitas>;

  listarBitacora(): Promise<RegistroBitacora[]>;
  /** Hora del servidor. En producción la devuelve la API; aquí es el reloj local. */
  horaServidor(): Promise<Date>;
  /** Regresa a los datos iniciales. Antes guarda una copia de lo que había. */
  reiniciar(): Promise<void>;
  /** Personal con contraseña cifrada, para incluirlo en datos/semilla.json. */
  usuariosParaRespaldo(): Promise<UsuarioSemilla[]>;
  /** Carga un semilla.json exportado: reemplaza sucursales, municipios y catálogos; agrega el personal que falte. */
  cargarRespaldo(archivo: ArchivoSemilla, actorId: number): Promise<{ sucursales: number; municipios: number; personas: number }>;
  /** Fecha (ISO) de la copia guardada en el último reinicio, o null si no hay. */
  respaldoDisponible(): Promise<string | null>;
  /** Regresa los datos que había antes del último reinicio. */
  restaurarRespaldo(): Promise<boolean>;
}

// Con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY la app usa Supabase.
// Con VITE_API_URL, la API en Python (SQL Server). Sin ninguna, los datos de prueba del navegador.
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/$/, '');
const SUPABASE_LLAVE = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
const URL_API = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/$/, '');

export const origenDatos: 'Supabase' | 'SQL Server' | null =
  SUPABASE_URL && SUPABASE_LLAVE ? 'Supabase' : URL_API ? 'SQL Server' : null;

export const api: Api =
  origenDatos === 'Supabase' ? new SupabaseApi(SUPABASE_URL!, SUPABASE_LLAVE!)
    : origenDatos === 'SQL Server' ? new HttpApi(URL_API!)
      : new MockApi();
export const usaBaseDeDatos = origenDatos !== null;

export interface ResultadoEliminarVisitas {
  eliminadas: number;
  folios: string[];
  /** false si el servidor no permitió regresar el contador (los folios borrados no se reutilizan). */
  folioLiberado: boolean;
  siguienteFolio: string | null;
}
