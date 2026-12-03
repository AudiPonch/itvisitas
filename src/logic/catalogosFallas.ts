// Catálogo de fallas en dos niveles: problema (Hardware, Software…) → opciones (Falla CPU, Router…).
// Aquí vive la conversión desde el formato anterior (equipos + categorías con "activo").
import type { CatalogosEditables, ChecklistItem, Falla, OpcionFalla, ProblemaFalla } from '../types';

interface ElementoViejo { id: number; nombre: string; activo?: boolean }
/** Catálogos tal como se guardaban hasta la versión 0.8 del código. */
export interface CatalogosViejos {
  checklist: (ChecklistItem & { activo?: boolean })[];
  equipos: ElementoViejo[];
  categorias: ElementoViejo[];
  causas: ElementoViejo[];
}
/** Falla tal como se guardaba hasta la versión 0.8. */
export interface FallaVieja { id: number; tipoEquipoId: number; categoriaFallaId: number; causaFallaId: number; solucion: string; tiempoMin: number }

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const vigente = (x: ElementoViejo) => x.activo !== false;
const ES_RED = /router|switch|red\b|internet|modem|wifi|cableado|access point/i;

export const esFormatoViejo = (c: unknown): c is CatalogosViejos =>
  !!c && typeof c === 'object' && Array.isArray((c as CatalogosViejos).equipos);

/**
 * Convierte el formato anterior. Las categorías pasan a ser problemas y los equipos, opciones:
 * los de red (router, switch…) quedan en "Red" y los demás en "Hardware". Lo desactivado se elimina.
 */
export function convertirCatalogos(v: CatalogosViejos): CatalogosEditables {
  const problemas: ProblemaFalla[] = v.categorias.filter(vigente).map(({ id, nombre }) => ({ id, nombre }));
  const idDe = (nombre: string) => {
    const hallado = problemas.find((p) => sinAcentos(p.nombre) === sinAcentos(nombre));
    if (hallado) return hallado.id;
    const nuevo = { id: Math.max(0, ...problemas.map((p) => p.id)) + 1, nombre };
    problemas.push(nuevo);
    return nuevo.id;
  };
  const opciones: OpcionFalla[] = v.equipos.filter(vigente).map(({ id, nombre }) => ({ id, nombre, problemaId: idDe(ES_RED.test(nombre) ? 'Red' : 'Hardware') }));
  const software = idDe('Software');
  if (!opciones.some((o) => o.problemaId === software)) {
    let sig = Math.max(0, ...opciones.map((o) => o.id)) + 1;
    for (const nombre of ['Instalación de sistema operativo', 'Instalación de videowall']) opciones.push({ id: sig++, nombre, problemaId: software });
  }
  return {
    checklist: v.checklist.filter((p) => p.activo !== false).map(({ activo: _a, ...p }) => p),
    problemas,
    opciones,
    causas: v.causas.filter(vigente).map(({ id, nombre }) => ({ id, nombre })),
  };
}

/** Falla de la versión 0.9 del código: una sola opción. */
export interface FallaUnaOpcion extends Omit<Falla, 'opcionIds' | 'opciones'> { opcionId: number; opcion: string }

/** v0.9 → v0.10: la falla pasa de una opción a una lista de opciones. */
export function aVariasOpciones(f: Falla | FallaUnaOpcion): Falla {
  if ('opcionIds' in f) return f;
  const { opcionId, opcion, ...resto } = f;
  return { ...resto, opcionIds: [opcionId], opciones: [opcion] };
}

/** Texto de una falla para listas y reportes: "Hardware › CPU, Monitor". */
export const textoFalla = (f: Falla) => `${f.problema} › ${f.opciones.join(', ')}`;

/** Pasa una falla vieja al formato nuevo, guardando los nombres para el historial. */
export function convertirFalla(f: FallaVieja | Falla, viejos: CatalogosViejos, nuevos: CatalogosEditables): Falla {
  if ('opcionIds' in f) return f;
  const nombre = (l: ElementoViejo[], id: number) => l.find((x) => x.id === id)?.nombre ?? '—';
  const opcion = nuevos.opciones.find((o) => o.id === f.tipoEquipoId);
  const problemaId = opcion?.problemaId ?? f.categoriaFallaId;
  return {
    id: f.id, opcionIds: [f.tipoEquipoId], problemaId, causaFallaId: f.causaFallaId,
    opciones: [nombre(viejos.equipos, f.tipoEquipoId)],
    problema: nuevos.problemas.find((p) => p.id === problemaId)?.nombre ?? nombre(viejos.categorias, f.categoriaFallaId),
    causa: nombre(viejos.causas, f.causaFallaId),
    solucion: f.solucion, tiempoMin: f.tiempoMin,
  };
}

/** Problemas que el ingeniero puede elegir: solo los que tienen al menos una opción. */
export const problemasConOpciones = (c: CatalogosEditables) => c.problemas.filter((p) => c.opciones.some((o) => o.problemaId === p.id));
export const opcionesDe = (c: CatalogosEditables, problemaId: number) => c.opciones.filter((o) => o.problemaId === problemaId);

/** Motivo por el que no se puede eliminar, o null si sí se puede. */
export function bloqueoEliminar(c: CatalogosEditables, lista: 'problemas' | 'opciones' | 'causas', id: number): string | null {
  if (lista === 'causas' && c.causas.length <= 1) return 'Debe quedar al menos una causa raíz';
  if (lista === 'problemas' && c.problemas.length <= 1) return 'Debe quedar al menos un problema';
  if (lista === 'opciones') {
    const o = c.opciones.find((x) => x.id === id);
    if (o && c.opciones.length <= 1) return 'Debe quedar al menos una opción';
  }
  if (lista === 'problemas' && problemasConOpciones({ ...c, problemas: c.problemas.filter((p) => p.id !== id) }).length === 0)
    return 'Debe quedar al menos un problema con opciones';
  return null;
}

/** Cada tipo de visita debe conservar al menos un paso, si no ninguna visita podría cerrarse. */
export const puedeEliminarPaso = (paso: ChecklistItem, checklist: ChecklistItem[]) =>
  checklist.some((p) => p.id !== paso.id && p.tipoVisitaId === paso.tipoVisitaId);

