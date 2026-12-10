// Pruebas automáticas = casos de la corrida de escritorio (A–H).
// Se ejecutan con: npm test
import { describe, expect, it } from 'vitest';
import { cerrarVisita, duracionMin, faltantesCierre, iniciarTrabajo, reprogramar } from './reglas';
import type { ChecklistItem, Visita } from '../types';

const pasos: ChecklistItem[] = [1, 2, 3, 4, 5, 6].map((id) => ({
  id, tipoVisitaId: 1, orden: id, descripcion: `Paso ${id}`, obligatorio: true,
}));
const marcar = (n: number) => Object.fromEntries(pasos.slice(0, n).map((p) => [p.id, true]));

// Horas locales de México (UTC-6) del 2026-12-03
const h = (hhmm: string) => new Date(`2026-12-03T${hhmm}:00-06:00`);

const base = (cambios: Partial<Visita> = {}): Visita => ({
  id: 1, folio: 'F0000001', sucursalId: 1, ingenieroId: 7, coordinadorId: 1, tipoVisitaId: 1,
  fechaProgramada: '2026-12-03', horaProgramada: '09:00', estado: 'Programada',
  revisarHora: false, bloqueada: false, checklist: {}, fallas: [], evidencias: [], firmas: {},
  ...cambios,
});

const firma = { nombre: 'María López', puesto: 'Gerente', imagen: 'x', firmadaEn: '' };
const lista = (cambios: Partial<Visita> = {}) => base({
  estado: 'En curso',
  horaInicio: h('09:15').toISOString(),
  checklist: marcar(5),
  evidencias: [
    { id: 1, momento: 'antes', imagen: 'a', tomadaEn: '' }, { id: 2, momento: 'antes', imagen: 'a', tomadaEn: '' },
    { id: 3, momento: 'despues', imagen: 'b', tomadaEn: '' }, { id: 4, momento: 'despues', imagen: 'b', tomadaEn: '' },
  ],
  firmas: { ingeniero: { ...firma, nombre: 'Luis Hernández' }, receptor: firma },
  ...cambios,
});

describe('iniciar_trabajo', () => {
  it('A: en línea, inicio 09:15', () => {
    const r = iniciarTrabajo(base(), 7, h('09:15'), h('09:15'));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.valor.estado).toBe('En curso'); expect(r.valor.revisarHora).toBe(false); }
  });
  it('B: sin señal, sincroniza a las 11:40 y es válido', () => {
    const r = iniciarTrabajo(base(), 7, h('09:15'), h('11:40'));
    expect(r.ok && r.valor.revisarHora).toBe(false);
  });
  it('C: reloj del celular adelantado se marca para revisar', () => {
    const r = iniciarTrabajo(base(), 7, h('14:00'), h('11:40'));
    expect(r.ok && r.valor.revisarHora).toBe(true);
  });
  it('C2: unos minutos de diferencia entre relojes no se marcan', () => {
    const r = iniciarTrabajo(base(), 7, new Date(h('09:15').getTime() + 90_000), h('09:15'));
    expect(r.ok && r.valor.revisarHora).toBe(false);
  });
  it('D: otro usuario se rechaza en el paso 2', () => {
    const r = iniciarTrabajo(base(), 12, h('09:15'), h('09:15'));
    expect(r).toEqual({ ok: false, error: 'La visita no está asignada a este usuario' });
  });
  it('E: visita cerrada se rechaza en el paso 1', () => {
    const r = iniciarTrabajo(base({ estado: 'Cerrada' }), 7, h('09:15'), h('09:15'));
    expect(r).toEqual({ ok: false, error: 'La visita no está programada' });
  });
  it('Una visita reprogramada sí se puede iniciar', () => {
    expect(iniciarTrabajo(base({ estado: 'Reprogramada' }), 7, h('09:15'), h('09:15')).ok).toBe(true);
  });
});

describe('cerrar_visita', () => {
  it('F: todo completo, 09:15 → 11:05 = 110 min', () => {
    const r = cerrarVisita(lista(), pasos, h('11:05'), h('11:05'));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.valor.estado).toBe('Cerrada'); expect(r.valor.bloqueada).toBe(true); expect(duracionMin(r.valor)).toBe(110); }
  });
  it('G: faltan fotos después y firma del receptor', () => {
    const v = lista({ evidencias: [{ id: 1, momento: 'antes', imagen: 'a', tomadaEn: '' }], firmas: { ingeniero: firma } });
    expect(faltantesCierre(v, pasos)).toEqual(['fotos antes/después', 'firma receptor']);
    const r = cerrarVisita(v, pasos, h('11:05'), h('11:05'));
    expect(r.ok).toBe(false);
  });
  it('H: visita sin iniciar, falta todo', () => {
    expect(faltantesCierre(base(), pasos)).toEqual(['hora de inicio', 'checklist (mínimo 1)', 'fotos antes/después', 'firma ingeniero', 'firma receptor']);
  });
});

describe('checklist', () => {
  it('sin pasos marcados no se puede cerrar', () => {
    expect(faltantesCierre(lista({ checklist: {} }), pasos)).toEqual(['checklist (mínimo 1)']);
  });
  it('con 1 paso marcado sí se puede cerrar', () => {
    expect(faltantesCierre(lista({ checklist: marcar(1) }), pasos)).toEqual([]);
  });
});

describe('datos del receptor', () => {
  it('pide nombre y puesto de quien recibe', () => {
    const v = lista({ firmas: { ingeniero: firma, receptor: { ...firma, puesto: ' ' } } });
    expect(faltantesCierre(v, pasos)).toEqual(['datos del receptor']);
  });
});

describe('reprogramar', () => {
  it('exige motivo', () => {
    expect(reprogramar(base(), '2026-12-05', '10:00', '  ').ok).toBe(false);
  });
  it('no permite una fecha y hora que ya pasaron', () => {
    const ahora = new Date(2026, 11, 8, 16, 21);
    const r = reprogramar(base(), '2026-12-08', '16:00', 'Cliente cerrado', ahora);
    expect(r.ok).toBe(false);
    expect(reprogramar(base(), '2026-12-08', '16:30', 'Cliente cerrado', ahora).ok).toBe(true);
  });
});
