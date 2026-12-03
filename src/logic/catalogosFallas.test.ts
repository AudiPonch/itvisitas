import { describe, expect, it } from 'vitest';
import { aVariasOpciones, bloqueoEliminar, convertirCatalogos, convertirFalla, textoFalla, problemasConOpciones, puedeEliminarPaso } from './catalogosFallas';
import type { CatalogosEditables, ChecklistItem } from '../types';

const viejos = {
  checklist: [
    { id: 1, tipoVisitaId: 1, orden: 1, descripcion: 'A', obligatorio: true, activo: true },
    { id: 2, tipoVisitaId: 1, orden: 2, descripcion: 'B', obligatorio: true, activo: false },
  ],
  equipos: [
    { id: 1, nombre: 'CPU / Monitor', activo: true }, { id: 3, nombre: 'Router', activo: true },
    { id: 4, nombre: 'Switch', activo: true }, { id: 7, nombre: 'CCTV', activo: true }, { id: 8, nombre: 'KDS', activo: false },
  ],
  categorias: [{ id: 1, nombre: 'Hardware', activo: true }, { id: 2, nombre: 'Red', activo: true }, { id: 3, nombre: 'Software', activo: true }],
  causas: [{ id: 1, nombre: 'Desgaste', activo: true }, { id: 2, nombre: 'Vieja', activo: false }],
};

describe('conversión del catálogo anterior', () => {
  const nuevos = convertirCatalogos(viejos);
  it('las categorías pasan a problemas y los equipos a opciones (red aparte)', () => {
    expect(nuevos.problemas.map((p) => p.nombre)).toEqual(['Hardware', 'Red', 'Software']);
    expect(nuevos.opciones.filter((o) => o.problemaId === 2).map((o) => o.nombre)).toEqual(['Router', 'Switch']);
    expect(nuevos.opciones.filter((o) => o.problemaId === 1).map((o) => o.nombre)).toEqual(['CPU / Monitor', 'CCTV']);
  });
  it('lo desactivado se elimina', () => {
    expect(nuevos.opciones.some((o) => o.nombre === 'KDS')).toBe(false);
    expect(nuevos.causas).toEqual([{ id: 1, nombre: 'Desgaste' }]);
    expect(nuevos.checklist.map((p) => p.descripcion)).toEqual(['A']);
  });
  it('Software sin opciones recibe las de instalación', () => {
    expect(nuevos.opciones.filter((o) => o.problemaId === 3).map((o) => o.nombre)).toEqual(['Instalación de sistema operativo', 'Instalación de videowall']);
  });
  it('las fallas viejas conservan los nombres', () => {
    const f = convertirFalla({ id: 1, tipoEquipoId: 3, categoriaFallaId: 1, causaFallaId: 2, solucion: 'Reinicio', tiempoMin: 10 }, viejos, nuevos);
    expect(f).toMatchObject({ opcionIds: [3], problemaId: 2, opciones: ['Router'], problema: 'Red', causa: 'Vieja' });
  });
});

describe('eliminar', () => {
  const c: CatalogosEditables = {
    checklist: [],
    problemas: [{ id: 1, nombre: 'Hardware' }, { id: 2, nombre: 'Energía' }],
    opciones: [{ id: 1, problemaId: 1, nombre: 'Falla CPU' }],
    causas: [{ id: 1, nombre: 'Desgaste' }],
  };
  it('no deja el catálogo vacío', () => {
    expect(bloqueoEliminar(c, 'causas', 1)).toMatch(/al menos una causa/);
    expect(bloqueoEliminar(c, 'opciones', 1)).toMatch(/al menos una opción/);
    expect(bloqueoEliminar(c, 'problemas', 1)).toMatch(/problema con opciones/);
    expect(bloqueoEliminar(c, 'problemas', 2)).toBeNull();
  });
  it('solo se eligen problemas con opciones', () => {
    expect(problemasConOpciones(c).map((p) => p.nombre)).toEqual(['Hardware']);
  });
  it('cada tipo de visita conserva al menos un paso', () => {
    const pasos: ChecklistItem[] = [
      { id: 1, tipoVisitaId: 1, orden: 1, descripcion: 'A', obligatorio: true },
      { id: 3, tipoVisitaId: 2, orden: 1, descripcion: 'C', obligatorio: true },
    ];
    expect(puedeEliminarPaso(pasos[0], pasos)).toBe(false);
    expect(puedeEliminarPaso(pasos[0], [...pasos, { ...pasos[0], id: 2 }])).toBe(true);
  });
});

describe('varias opciones por falla', () => {
  it('las fallas con una sola opción pasan a lista', () => {
    const f = aVariasOpciones({ id: 1, problemaId: 1, opcionId: 4, causaFallaId: 1, problema: 'Hardware', opcion: 'CPU', causa: 'Desgaste', solucion: 'x', tiempoMin: 5 });
    expect(f.opcionIds).toEqual([4]);
    expect(textoFalla({ ...f, opciones: ['CPU', 'Monitor'] })).toBe('Hardware › CPU, Monitor');
  });
});
