// Archivo de datos iniciales (datos/semilla.json).
// Se genera con "Exportar datos" en Sucursales y la app lo usa al arrancar
// en un navegador nuevo o al reiniciar, para no capturar todo otra vez.
import type { CatalogosEditables, Municipio, Sucursal, Usuario } from '../types';
import { convertirCatalogos, esFormatoViejo } from './catalogosFallas';

export const TIPO_SEMILLA = 'visitas-semilla';
export const VERSION_SEMILLA = 1;

/** Personal con su contraseña cifrada (sal + hash). Nunca la contraseña en texto. */
export interface UsuarioSemilla extends Usuario {
  sal: string;
  hash: string;
}

export interface ArchivoSemilla {
  tipo: typeof TIPO_SEMILLA;
  version: number;
  exportadoEn: string;
  sucursales: Sucursal[];
  municipios: Municipio[];
  catalogos: CatalogosEditables;
  /** Opcional: personal. Se agrega a la app el que no exista (se compara por correo). */
  usuarios?: UsuarioSemilla[];
}

export function armarSemilla(sucursales: Sucursal[], municipios: Municipio[], catalogos: CatalogosEditables, ahora = new Date(), usuarios?: UsuarioSemilla[]): ArchivoSemilla {
  return {
    tipo: TIPO_SEMILLA,
    version: VERSION_SEMILLA,
    exportadoEn: ahora.toISOString(),
    sucursales: [...sucursales].sort((a, b) => a.id - b.id),
    municipios: [...municipios].sort((a, b) => a.id - b.id),
    catalogos,
    ...(usuarios ? { usuarios: [...usuarios].sort((a, b) => a.id - b.id) } : {}),
  };
}

const esLista = (x: unknown): x is unknown[] => Array.isArray(x);

/** Devuelve el archivo si tiene la forma esperada; si no, null (la app usa los datos de ejemplo). */
export function leerSemilla(x: unknown): ArchivoSemilla | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Partial<ArchivoSemilla>;
  if (s.tipo !== TIPO_SEMILLA || typeof s.version !== 'number' || s.version > VERSION_SEMILLA) return null;
  if (!esLista(s.sucursales) || !esLista(s.municipios) || !s.catalogos) return null;
  // Archivos exportados antes de la v0.9 traen equipos + categorías: se convierten.
  if (esFormatoViejo(s.catalogos)) {
    const v = s.catalogos;
    if (![v.checklist, v.equipos, v.categorias, v.causas].every(esLista)) return null;
    s.catalogos = convertirCatalogos(v);
  }
  const c = s.catalogos;
  if (![c.checklist, c.problemas, c.opciones, c.causas].every(esLista)) return null;
  const sucOk = s.sucursales.every((v) => typeof v?.id === 'number' && typeof v.codigo === 'string' && typeof v.nombre === 'string' && typeof v.marcaId === 'number');
  const munOk = s.municipios.every((m) => typeof m?.id === 'number' && typeof m.estado === 'string' && typeof m.nombre === 'string');
  const usuOk = s.usuarios === undefined || (esLista(s.usuarios) && s.usuarios.every((u) =>
    typeof u?.correo === 'string' && typeof u.nombre === 'string' && typeof u.sal === 'string' && typeof u.hash === 'string' && typeof u.rol === 'string'));
  return sucOk && munOk && usuOk ? (s as ArchivoSemilla) : null;
}

/** Nombre del archivo a descargar. Se guarda en AppMovilTI\datos\ como semilla.json. */
export const NOMBRE_ARCHIVO_SEMILLA = 'semilla.json';
