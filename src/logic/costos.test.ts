import { describe, expect, it } from 'vitest';
import { desgloseCostos, dinero, leerDinero, subtotalCostos, tieneCostos, totalCostos, validarProducto } from './costos';

describe('costos de la visita', () => {
  it('suma Uber, servicio y productos sin errores de redondeo', () => {
    const c = { uber: 120.1, servicio: 500, productos: [{ id: 1, nombre: 'Fuente', costo: 0.2 }, { id: 2, nombre: 'Cable', costo: 89.9 }] };
    expect(subtotalCostos(c)).toBe(710.2);
    expect(totalCostos(c)).toBe(724.62);   // 710.20 + IVA de productos (90.10 × 16 % = 14.42)
    expect(totalCostos(undefined)).toBe(0);
    expect(totalCostos({ uber: 0, servicio: 0, productos: [] })).toBe(0);
  });
  it('desglosa subtotal, IVA 16 % solo de productos y total', () => {
    expect(desgloseCostos({ uber: 134.65, servicio: 900, productos: [{ id: 1, nombre: 'DVR', costo: 1250 }] }))
      .toEqual({ subtotal: 2284.65, iva: 200, total: 2484.65 });   // IVA solo del DVR
    expect(desgloseCostos(undefined)).toEqual({ subtotal: 0, iva: 0, total: 0 });
  });
  it('lee lo que se escribe en pesos', () => {
    expect(leerDinero('')).toBe(0);
    expect(leerDinero('1,250.5')).toBe(1250.5);
    expect(leerDinero('$ 300')).toBe(300);
    expect(leerDinero('12.')).toBe(12);
    expect(leerDinero('-5')).toBeNull();
    expect(leerDinero('abc')).toBeNull();
    expect(leerDinero('1.234')).toBeNull();
  });
  it('formatea en pesos mexicanos', () => {
    expect(dinero(1250.5)).toBe('$1,250.50');
    expect(dinero(0)).toBe('$0.00');
  });
  it('valida productos y sabe si hay costos', () => {
    expect(validarProducto('', '100')).toMatch(/producto/);
    expect(validarProducto('Fuente de poder', 'x')).toMatch(/número/);
    expect(validarProducto('Fuente de poder', '850')).toBeNull();
    expect(tieneCostos({ uber: 0, servicio: 0, productos: [] })).toBe(false);
    expect(tieneCostos({ uber: 50, servicio: 0, productos: [] })).toBe(true);
  });
});

import { enlaceGoogleCalendar } from './calendario';
describe('Google Calendar', () => {
  it('arma el evento con fecha, hora de México y duración de 1 h', () => {
    const v = { id: 5, folio: 'F0000005', fechaProgramada: '2026-12-31', horaProgramada: '23:30', motivo: undefined } as never;
    const url = new URL(enlaceGoogleCalendar(v, { sucursal: 'Pollo Pepe Americas', codigo: 'PP-070', tipo: 'Correctivo', ingeniero: 'Iván', lugar: 'Pollo Pepe Americas, Guadalajara, Jalisco' }));
    expect(url.hostname).toBe('calendar.google.com');
    expect(url.searchParams.get('dates')).toBe('20261231T233000/20270101T003000');
    expect(url.searchParams.get('ctz')).toBe('America/Mexico_City');
    expect(url.searchParams.get('text')).toBe('Visita F0000005 · PP-070 Pollo Pepe Americas');
    expect(url.searchParams.get('location')).toBe('Pollo Pepe Americas, Guadalajara, Jalisco');
  });
});
