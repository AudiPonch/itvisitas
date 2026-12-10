import { describe, expect, it } from 'vitest';
import type { Visita } from '../types';
import { filtrarHistorial, historialCsv, rangoPeriodo, resumenHistorial } from './historial';

const ahora = new Date(2026, 11, 9, 15, 0); // 9 dic 2026
const base = (p: Partial<Visita>): Visita => ({
  id: 1, folio: 'F0000001', sucursalId: 1, ingenieroId: 7, coordinadorId: 2, tipoVisitaId: 1, fechaProgramada: '2026-12-02',
  horaProgramada: '09:00', estado: 'Cerrada', revisarHora: false, bloqueada: true, checklist: {}, fallas: [], evidencias: [], firmas: {}, ...p,
});
const visitas: Visita[] = [
  base({ id: 1, folio: 'F0000001', costos: { uber: 120.5, servicio: 500, productos: [{ id: 1, nombre: 'Fuente', costo: 650 }] }, horaInicio: '2026-12-02T15:00:00Z', horaFin: '2026-12-02T15:40:00Z', encuesta: { calificaciones: [5, 4, 5, 5, 5], contestadaEn: '' },
    fallas: [{ id: 1, problemaId: 1, opcionIds: [1], causaFallaId: 1, problema: 'Hardware', opciones: ['CPU'], causa: 'Polvo', solucion: 'Limpieza, "a fondo"' }] }),
  base({ id: 2, folio: 'F0000002', fechaProgramada: '2026-11-20', ingenieroId: 8, sucursalId: 2, horaInicio: '2026-11-20T15:00:00Z', horaFin: '2026-11-20T16:00:00Z' }),
  base({ id: 3, folio: 'F0000003', fechaProgramada: '2026-12-10', estado: 'Programada', bloqueada: false }),
  base({ id: 4, folio: 'F0000004', fechaProgramada: '2026-12-05', estado: 'Cancelada', motivo: 'Sucursal cerrada' }),
];
const suc = (id: number) => (id === 1 ? { codigo: 'PP-014', nombre: 'Pollo Pepe Chapalita' } : { codigo: 'PB-002', nombre: 'Pollo Bronco Toluca' });
const todos = { ingenieroId: 0, periodo: 'todo' as const, estado: 'todas' as const, texto: '' };

describe('historial', () => {
  it('calcula los períodos', () => {
    expect(rangoPeriodo('mes', ahora)).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('mesAnterior', ahora)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoPeriodo('tresMeses', ahora)).toEqual({ desde: '2026-10-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('mesAnterior', new Date(2027, 0, 15))).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('todo', ahora)).toEqual({ desde: null, hasta: null });
  });

  it('filtra por ingeniero, período, estado y texto, de lo más reciente a lo más antiguo', () => {
    expect(filtrarHistorial(visitas, todos, suc, ahora).map((v) => v.id)).toEqual([3, 4, 1, 2]);
    expect(filtrarHistorial(visitas, { ...todos, ingenieroId: 8 }, suc, ahora).map((v) => v.id)).toEqual([2]);
    expect(filtrarHistorial(visitas, { ...todos, periodo: 'mesAnterior' }, suc, ahora).map((v) => v.id)).toEqual([2]);
    expect(filtrarHistorial(visitas, { ...todos, estado: 'cerradas' }, suc, ahora).map((v) => v.id)).toEqual([1, 2]);
    expect(filtrarHistorial(visitas, { ...todos, estado: 'pendientes' }, suc, ahora).map((v) => v.id)).toEqual([3]);
    expect(filtrarHistorial(visitas, { ...todos, texto: 'toluca' }, suc, ahora).map((v) => v.id)).toEqual([2]);
    expect(filtrarHistorial(visitas, { ...todos, texto: 'f0000004' }, suc, ahora).map((v) => v.id)).toEqual([4]);
  });

  it('resume duración, satisfacción y fallas de las cerradas', () => {
    expect(resumenHistorial(visitas)).toEqual({ total: 4, cerradas: 2, canceladas: 1, fallas: 1, duracionProm: 50, satisfaccionProm: 4.8, costoTotal: 1374.5 });
  });

  it('exporta a CSV con BOM y comillas donde hace falta', () => {
    const csv = historialCsv([visitas[0]], suc, () => 'Ariel García', () => 'Preventivo');
    const [enc, fila] = csv.replace('﻿', '').trim().split('\r\n');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(enc.split(',')[0]).toBe('Folio');
    expect(fila).toBe('F0000001,2026-12-02,09:00,PP-014,Pollo Pepe Chapalita,Ariel García,Preventivo,Cerrada,40,1,"Hardware (CPU): Limpieza, ""a fondo""",4.8,,,120.5,500,Fuente ($650),650,1270.5,104,1374.5');
  });
});
