import { describe, expect, it } from 'vitest';
import { armarSemilla, leerSemilla } from './semilla';
import { CAUSAS_INICIAL, CHECKLIST_INICIAL, OPCIONES_INICIAL, PROBLEMAS_INICIAL } from '../data/catalogos';

const catalogos = { checklist: CHECKLIST_INICIAL, problemas: PROBLEMAS_INICIAL, opciones: OPCIONES_INICIAL, causas: CAUSAS_INICIAL };
const suc = { id: 2, codigo: 'PP-002', nombre: 'Pollo Pepe Minerva', marcaId: 1, estado: 'Jalisco', municipioId: 1, activo: true };
const mun = { id: 1, estado: 'Jalisco', nombre: 'Guadalajara' };

describe('semilla', () => {
  it('lo exportado se puede volver a leer', () => {
    const s = armarSemilla([suc], [mun], catalogos, new Date('2026-12-02T10:00:00Z'));
    const leido = leerSemilla(JSON.parse(JSON.stringify(s)));
    expect(leido?.sucursales[0].nombre).toBe('Pollo Pepe Minerva');
    expect(leido?.exportadoEn).toBe('2026-12-02T10:00:00.000Z');
  });
  it('convierte archivos exportados con el formato anterior (equipos y categorías)', () => {
    const viejo = { ...armarSemilla([suc], [mun], catalogos), catalogos: {
      checklist: [{ ...CHECKLIST_INICIAL[0], activo: true }],
      equipos: [{ id: 1, nombre: 'CPU / Monitor', activo: true }, { id: 2, nombre: 'Router', activo: true }],
      categorias: [{ id: 1, nombre: 'Hardware', activo: true }, { id: 2, nombre: 'Red', activo: true }],
      causas: [{ id: 1, nombre: 'Desgaste', activo: true }],
    } };
    const c = leerSemilla(viejo)!.catalogos;
    expect(c.opciones.find((o) => o.nombre === 'Router')?.problemaId).toBe(2);
    expect(c.problemas.map((p) => p.nombre)).toContain('Software');
  });
  it('rechaza archivos con otra forma', () => {
    expect(leerSemilla(undefined)).toBeNull();
    expect(leerSemilla({ tipo: 'otro' })).toBeNull();
    expect(leerSemilla({ ...armarSemilla([suc], [mun], catalogos), version: 99 })).toBeNull();
    expect(leerSemilla({ ...armarSemilla([suc], [mun], catalogos), sucursales: [{ id: 'x' }] })).toBeNull();
  });
});
