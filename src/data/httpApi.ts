// Implementación real del contrato Api: habla con la API en Python (carpeta api/), que guarda en SQL Server.
// Se activa cuando la app se compila con VITE_API_URL (ver api.ts).
import type {
  AccionBitacora, CatalogosEditables, ChecklistItem, ElementoCatalogo, ListaFalla, Municipio, OpcionFalla, RegistroBitacora, Sucursal, Usuario, Visita,
} from '../types';
import type { Api, NuevaVisita, ResultadoEliminarVisitas } from './api';
import type { FilaImportable } from '../logic/importacion';
import type { ArchivoSemilla, UsuarioSemilla } from '../logic/semilla';

const CLAVE_TOKEN = 'itvisitas-sesion';

export class HttpApi implements Api {
  private token: string | null = null;

  constructor(private readonly base: string) {
    try { this.token = sessionStorage.getItem(CLAVE_TOKEN); } catch { /* sin sessionStorage */ }
  }

  private async pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
    let resp: Response;
    try {
      resp = await fetch(`${this.base}${ruta}`, {
        method: metodo,
        headers: {
          ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      });
    } catch {
      throw new Error('No hay conexión con el servidor de la app. Revisa tu internet o avisa a TI.');
    }
    if (!resp.ok) {
      let detalle = `Error ${resp.status}`;
      try { const j = await resp.json(); if (typeof j.detail === 'string') detalle = j.detail; } catch { /* sin cuerpo */ }
      throw new Error(detalle);
    }
    return resp.json() as Promise<T>;
  }

  private guardarToken(t: string | null) {
    this.token = t;
    try { if (t) sessionStorage.setItem(CLAVE_TOKEN, t); else sessionStorage.removeItem(CLAVE_TOKEN); } catch { /* sin sessionStorage */ }
  }

  // --- Acceso ---
  async iniciarSesion(correo: string, contrasena: string) {
    try {
      const r = await this.pedir<{ token: string; usuario: Usuario }>('POST', '/api/sesion', { correo, contrasena });
      this.guardarToken(r.token);
      return r.usuario;
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Correo o contraseña')) return null;
      throw e;
    }
  }
  async cambiarContrasena(_usuarioId: number, actual: string, nueva: string) {
    return (await this.pedir<{ ok: boolean }>('POST', '/api/contrasena', { actual, nueva })).ok;
  }

  // --- Personal ---
  listarUsuarios() { return this.pedir<Usuario[]>('GET', '/api/usuarios'); }
  crearUsuario(datos: Omit<Usuario, 'id' | 'debeCambiarContrasena'>, contrasena: string) {
    return this.pedir<Usuario>('POST', '/api/usuarios', { datos, contrasena });
  }
  guardarUsuario(usuario: Usuario, contrasena: string) {
    return this.pedir<Usuario>('PUT', `/api/usuarios/${usuario.id}`, { usuario, contrasena });
  }

  // --- Sucursales ---
  listarSucursales() { return this.pedir<Sucursal[]>('GET', '/api/sucursales'); }
  crearSucursal(datos: Omit<Sucursal, 'id'>) { return this.pedir<Sucursal>('POST', '/api/sucursales', datos); }
  guardarSucursal(s: Sucursal) { return this.pedir<Sucursal>('PUT', `/api/sucursales/${s.id}`, s); }
  importarSucursales(filas: FilaImportable[]) {
    return this.pedir<{ creadas: number; actualizadas: number; municipiosNuevos: number }>('POST', '/api/sucursales/importar', filas);
  }
  eliminarSucursales(ids: number[]) {
    return this.pedir<{ eliminadas: number; conservadas: number }>('POST', '/api/sucursales/eliminar', ids);
  }
  listarMunicipios() { return this.pedir<Municipio[]>('GET', '/api/municipios'); }
  crearMunicipio(estado: string, nombre: string) { return this.pedir<Municipio>('POST', '/api/municipios', { estado, nombre }); }

  // --- Catálogos ---
  listarCatalogos() { return this.pedir<CatalogosEditables>('GET', '/api/catalogos'); }
  crearPaso(tipoVisitaId: number, descripcion: string) {
    return this.pedir<ChecklistItem>('POST', '/api/catalogos/pasos', { tipoVisitaId, descripcion });
  }
  guardarPaso(paso: ChecklistItem) { return this.pedir<ChecklistItem>('PUT', `/api/catalogos/pasos/${paso.id}`, paso); }
  async moverPaso(pasoId: number, direccion: -1 | 1) { await this.pedir('POST', `/api/catalogos/pasos/${pasoId}/mover`, { direccion }); }
  async eliminarPaso(pasoId: number) { await this.pedir('DELETE', `/api/catalogos/pasos/${pasoId}`); }
  crearElemento(lista: 'problemas' | 'causas', nombre: string) {
    return this.pedir<ElementoCatalogo>('POST', `/api/catalogos/${lista}`, { nombre });
  }
  crearOpcion(problemaId: number, nombre: string) {
    return this.pedir<OpcionFalla>('POST', '/api/catalogos/opciones', { nombre, problemaId });
  }
  renombrarElemento(lista: ListaFalla, id: number, nombre: string) {
    return this.pedir<ElementoCatalogo>('PUT', `/api/catalogos/${lista}/${id}`, { nombre });
  }
  async eliminarElemento(lista: ListaFalla, id: number) { await this.pedir('DELETE', `/api/catalogos/${lista}/${id}`); }

  // --- Visitas ---
  listarVisitas() { return this.pedir<Visita[]>('GET', '/api/visitas'); }
  async obtenerVisita(id: number) {
    try { return await this.pedir<Visita>('GET', `/api/visitas/${id}`); } catch { return undefined; }
  }
  crearVisita(datos: NuevaVisita) { return this.pedir<Visita>('POST', '/api/visitas', datos); }
  async guardarBorrador(visita: Visita) { await this.pedir('PUT', `/api/visitas/${visita.id}/borrador`, visita); }
  guardarVisita(visita: Visita, _usuarioId: number, accion: AccionBitacora, detalle: string) {
    return this.pedir<Visita>('PUT', `/api/visitas/${visita.id}`, { visita, accion, detalle });
  }

  eliminarVisitas(ids: number[]) {
    return this.pedir<ResultadoEliminarVisitas>('POST', '/api/visitas/eliminar', ids);
  }
  async descargarReporte(visitaId: number): Promise<Blob> {
    let resp: Response;
    try {
      resp = await fetch(`${this.base}/api/visitas/${visitaId}/reporte.pdf`, {
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
      });
    } catch {
      throw new Error('No hay conexión con el servidor de la app. Revisa tu internet o avisa a TI.');
    }
    if (!resp.ok) {
      let detalle = `Error ${resp.status}`;
      try { const j = await resp.json(); if (typeof j.detail === 'string') detalle = j.detail; } catch { /* sin cuerpo */ }
      throw new Error(detalle);
    }
    return resp.blob();
  }

  listarBitacora() { return this.pedir<RegistroBitacora[]>('GET', '/api/bitacora'); }
  async horaServidor() { return new Date((await this.pedir<{ hora: string }>('GET', '/api/hora')).hora); }

  // --- Respaldo ---
  usuariosParaRespaldo() { return this.pedir<UsuarioSemilla[]>('GET', '/api/respaldo/usuarios'); }
  async cargarRespaldo(archivo: ArchivoSemilla) {
    const r = await this.pedir<{ sucursales: number; municipios: number; personas: number }>('POST', '/api/respaldo', archivo);
    return { sucursales: r.sucursales, municipios: r.municipios, personas: r.personas };
  }
  // En la base de datos no hay "reiniciar datos de prueba" (los respaldos los hace el proveedor).
  async reiniciar() { throw new Error('Con la base de datos real no se pueden reiniciar los datos.'); }
  async respaldoDisponible() { return null; }
  async restaurarRespaldo() { return false; }
}
