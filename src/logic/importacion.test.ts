import { describe, expect, it } from 'vitest';
import { leerCsv, normalizarEstado, PLANTILLA, revisarImportacion } from './importacion';
import type { Sucursal } from '../types';

const existentes: Sucursal[] = [
  { id: 1, codigo: 'PP-001', nombre: 'Pollo Pepe Centro', marcaId: 1, estado: 'Ciudad de México', municipioId: 1, activo: true },
  { id: 2, codigo: 'PB-002', nombre: 'Pollo Bronco Toluca', marcaId: 2, estado: 'Estado de México', municipioId: 4, activo: true },
];

describe('leer CSV', () => {
  it('soporta BOM, comillas, comas dentro de comillas y punto y coma', () => {
    expect(leerCsv('﻿a,b\r\n"x, y",2\n')).toEqual([['a', 'b'], ['x, y', '2']]);
    expect(leerCsv('a;b\n1;"dos ""2"""')).toEqual([['a', 'b'], ['1', 'dos "2"']]);
  });
  it('la plantilla trae las columnas correctas', () => {
    expect(leerCsv(PLANTILLA)[0]).toEqual(['marca', 'codigo', 'sucursal', 'municipio', 'estado', 'activa', 'nota']);
  });
});

describe('revisar importación', () => {
  const csv = (filas: string) => leerCsv('marca,codigo,sucursal,municipio,estado,activa,nota\n' + filas);
  it('arma código y nombre con la sintaxis de la app', () => {
    const { resultados } = revisarImportacion(csv('Pollo Pepe,U3,  copernico ,zapopan,JALISCO,Sí,'), existentes, true);
    expect(resultados[0].accion).toBe('crear');
    expect(resultados[0].datos).toMatchObject({ codigo: 'PP-003', nombre: 'Pollo Pepe Copernico', estado: 'Jalisco', municipio: 'Zapopan', activo: true });
  });
  it('actualiza por código y libera el nombre anterior', () => {
    const { resultados } = revisarImportacion(csv('Pollo Pepe,PP-001,Chapalita,Zapopan,Jalisco,Sí,\nPollo Pepe,PP-043,Centro,Guadalajara,Jalisco,Sí,'), existentes, true);
    expect(resultados.map((r) => r.accion)).toEqual(['actualizar', 'crear']);
  });
  it('sin actualizar, omite los códigos que ya existen', () => {
    expect(revisarImportacion(csv('Pollo Pepe,PP-001,Chapalita,Zapopan,Jalisco,Sí,'), existentes, false).resultados[0].accion).toBe('omitir');
  });
  it('detecta errores: marca, prefijo, estado, repetidos', () => {
    const { resultados } = revisarImportacion(csv(
      'Pollo Loco,PP-010,Algo,,,Sí,\nPollo Pepe,PB-010,Algo,,,Sí,\nPollo Pepe,PP-011,Otro,Zapopan,Narnia,Sí,\nPollo Pepe,PP-012,Uno,,,Sí,\nPollo Pepe,PP-012,Dos,,,Sí,\nPollo Bronco,PB-020,Toluca,,,Sí,'),
      existentes, true);
    expect(resultados[0].errores[0]).toContain('Marca desconocida');
    expect(resultados[1].errores[0]).toContain('no corresponde');
    expect(resultados[2].errores).toContain('Estado no reconocido: "Narnia"');
    expect(resultados[4].errores[0]).toContain('Código repetido en el archivo (línea 5)');
    expect(resultados[5].errores[0]).toContain('Ya existe "Pollo Bronco Toluca"');
  });
  it('inactivas y sin ubicación se importan con aviso', () => {
    const r = revisarImportacion(csv('Pollo Pepe,PP-013,Felipe Angeles,,,No,Cerrada'), existentes, true).resultados[0];
    expect(r.accion).toBe('crear');
    expect(r.datos?.activo).toBe(false);
    expect(r.avisos).toContain('Se importa como inactiva');
  });
  it('avisa si faltan columnas', () => {
    expect(revisarImportacion(leerCsv('nombre,ciudad\nx,y'), existentes, true).errorGeneral).toContain('Faltan columnas');
  });
  it('reconoce estados escritos de otras formas', () => {
    expect(normalizarEstado('CDMX')).toBe('Ciudad de México');
    expect(normalizarEstado('Edo. de México')).toBe('Estado de México');
    expect(normalizarEstado('nuevo leon')).toBe('Nuevo León');
  });
});
