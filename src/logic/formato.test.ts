import { describe, expect, it } from 'vitest';
import { formatoFolio, numero } from './formato';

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
