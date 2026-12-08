import { describe, expect, it } from 'vitest';
import { formatoFolio, numero, horaMinima, siguienteHorario, yaPaso } from './formato';

describe('numero', () => {
  it('enteros sin decimal, flotantes con uno', () => {
    expect(numero(5)).toBe('5');
    expect(numero(4.96)).toBe('5');
    expect(numero(4.25)).toBe('4.3');
    expect(numero(2.5)).toBe('2.5');
    expect(numero(null)).toBe('—');
  });
});

describe('folio', () => {
  it('F + 7 dígitos', () => {
    expect(formatoFolio(1)).toBe('F0000001');
    expect(formatoFolio(19328)).toBe('F0019328');
  });
});

describe('horarios que ya pasaron', () => {
  const ahora = new Date(2026, 11, 8, 16, 21); // 8 dic 2026, 16:21 (hora local)
  it('sabe qué ya pasó', () => {
    expect(yaPaso('2026-12-08', '16:00', ahora)).toBe(true);
    expect(yaPaso('2026-12-08', '16:30', ahora)).toBe(false);
    expect(yaPaso('2026-12-07', '23:30', ahora)).toBe(true);
    expect(yaPaso('2026-12-09', '06:00', ahora)).toBe(false);
  });
  it('solo limita la hora cuando la fecha es hoy', () => {
    expect(horaMinima('2026-12-08', ahora)).toBe('16:21');
    expect(horaMinima('2026-12-09', ahora)).toBeUndefined();
  });
  it('propone el siguiente horario libre', () => {
    expect(siguienteHorario(ahora)).toEqual({ fecha: '2026-12-08', hora: '16:30' });
    expect(siguienteHorario(new Date(2026, 11, 8, 16, 30))).toEqual({ fecha: '2026-12-08', hora: '17:00' });
    expect(siguienteHorario(new Date(2026, 11, 8, 5, 10))).toEqual({ fecha: '2026-12-08', hora: '06:00' });
    expect(siguienteHorario(new Date(2026, 11, 8, 23, 40))).toEqual({ fecha: '2026-12-09', hora: '06:00' });
    expect(siguienteHorario(new Date(2026, 11, 31, 23, 50))).toEqual({ fecha: '2027-01-01', hora: '06:00' });
  });
});
