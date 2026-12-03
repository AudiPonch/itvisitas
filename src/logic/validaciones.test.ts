import { describe, expect, it } from 'vitest';
import {
  armarCodigo, armarNombreSucursal, generarSegura, generarTemporal, normalizarNombre, normalizarTexto,
  quedaAdministrador, restoNombreSucursal, siguienteCodigo, validarElemento, validarMunicipio, validarNuevaContrasena,
  validarSucursal, validarUsuario,
} from './validaciones';
import { hashContrasena } from './seguridad';
import type { Municipio, Sucursal, Usuario } from '../types';

const municipios: Municipio[] = [
  { id: 1, estado: 'Ciudad de México', nombre: 'Cuauhtémoc' },
  { id: 2, estado: 'Ciudad de México', nombre: 'Tlalpan' },
  { id: 3, estado: 'Puebla', nombre: 'Puebla' },
];

const sucursales: Sucursal[] = [
  { id: 1, codigo: 'PP-001', nombre: 'Pollo Pepe Centro', marcaId: 1, estado: 'Ciudad de México', municipioId: 1, activo: true },
  { id: 2, codigo: 'PP-004', nombre: 'Pollo Pepe Tlalpan', marcaId: 1, estado: 'Ciudad de México', municipioId: 2, activo: true },
  { id: 3, codigo: 'BRB-001', nombre: 'Barbacos Puebla', marcaId: 3, estado: 'Puebla', municipioId: 3, activo: true },
];

const usuarios: Usuario[] = [
  { id: 1, nombre: 'Admin TI', correo: 'admin@ejemplo.com', rol: 'Administrador', activo: true, debeCambiarContrasena: false },
  { id: 7, nombre: 'Luis Hernández', correo: 'luis@ejemplo.com', rol: 'Ingeniero', activo: true, debeCambiarContrasena: false },
];

describe('sucursales', () => {
  const nueva = { codigo: 'PP-005', nombre: 'Pollo Pepe Coyoacán', marcaId: 1, estado: 'Ciudad de México', municipioId: 1, activo: true };
  it('acepta una sucursal nueva correcta', () => {
    expect(validarSucursal(nueva, sucursales, municipios)).toEqual([]);
  });
  it('arma el código con el prefijo de la marca: PP, PB, BRB', () => {
    expect(armarCodigo(1, '5')).toBe('PP-005');
    expect(armarCodigo(2, 12)).toBe('PB-012');
    expect(armarCodigo(3, 'BRB001')).toBe('BRB-001');
  });
  it('rechaza código de otra marca o número 000', () => {
    expect(validarSucursal({ ...nueva, codigo: 'BRB-009' }, sucursales, municipios)).toContain('El código de esta marca debe iniciar con PP-');
    expect(validarSucursal({ ...nueva, codigo: 'PP-000' }, sucursales, municipios)).toContain('El número de sucursal debe ser 001 o mayor');
  });
  it('rechaza código o nombre repetidos, pero no se compara consigo misma', () => {
    const e = validarSucursal({ ...nueva, codigo: 'PP-001', nombre: 'pollo pepe tlalpan' }, sucursales, municipios);
    expect(e).toContain('Ya existe una sucursal con ese código');
    expect(e).toContain('Ya existe una sucursal con ese nombre');
    expect(validarSucursal({ ...sucursales[0], nombre: 'Pollo Pepe Centro Histórico' }, sucursales, municipios)).toEqual([]);
  });
  it('exige estado y un municipio de ese estado', () => {
    expect(validarSucursal({ ...nueva, municipioId: 0 }, sucursales, municipios)).toContain('Elige el municipio o alcaldía');
    expect(validarSucursal({ ...nueva, estado: 'Jalisco' }, sucursales, municipios)).toContain('El municipio no pertenece al estado elegido');
  });
  it('el nombre lleva la marca al inicio y algo después', () => {
    expect(armarNombreSucursal(3, '  minerva ')).toBe('Barbacos Minerva');
    expect(restoNombreSucursal(3, 'Barbacos Minerva')).toBe('Minerva');
    expect(validarSucursal({ ...nueva, nombre: 'Pollo Pepe' }, sucursales, municipios)).toContain('Completa el nombre después de "Pollo Pepe"');
  });
  it('propone el siguiente código libre de la marca', () => {
    expect(siguienteCodigo(1, sucursales)).toBe('PP-005');
    expect(siguienteCodigo(2, sucursales)).toBe('PB-001');
    expect(siguienteCodigo(3, sucursales)).toBe('BRB-002');
  });
});

describe('catálogos editables', () => {
  const equipos = [{ id: 1, nombre: 'Cámaras / DVR' }, { id: 2, nombre: 'Impresora de tickets' }];
  it('respeta siglas y limpia espacios', () => {
    expect(normalizarTexto('  revisión   de  KDS ')).toBe('Revisión de KDS');
  });
  it('no permite repetir aunque cambien acentos o mayúsculas, salvo el mismo elemento', () => {
    expect(validarElemento('camaras / dvr', equipos)).toContain('"Camaras / dvr" ya existe');
    expect(validarElemento('Cámaras / DVR', equipos, 1)).toEqual([]);
  });
  it('rechaza vacío y símbolos raros', () => {
    expect(validarElemento(' ', equipos)).toContain('Escribe el texto');
    expect(validarElemento('Router <script>', equipos)).toContain('Solo letras, números, espacios y . , / ( ) - + #');
  });
});

describe('municipios', () => {
  it('normaliza mayúsculas y espacios', () => {
    expect(normalizarNombre('  naucalpan   DE juárez ')).toBe('Naucalpan de Juárez');
  });
  it('no permite duplicados en el mismo estado aunque cambien los acentos', () => {
    expect(validarMunicipio('Ciudad de México', 'cuauhtemoc', municipios)).toContain('Cuauhtemoc ya existe en Ciudad de México');
    expect(validarMunicipio('Puebla', 'Tlalpan', municipios)).toEqual([]);
  });
  it('rechaza nombres con números o símbolos', () => {
    expect(validarMunicipio('Puebla', 'Puebla 2', municipios)).toContain('El nombre solo puede llevar letras, espacios, puntos y guiones');
  });
});

describe('personal', () => {
  const nuevo = { nombre: 'Rosa Díaz', correo: 'rosa@ejemplo.com', rol: 'Ingeniero' as const, activo: true, debeCambiarContrasena: true };
  it('acepta un ingeniero nuevo con contraseña válida', () => {
    expect(validarUsuario(nuevo, 'Visitas2026', usuarios)).toEqual([]);
  });
  it('al crear exige contraseña temporal de 8+ caracteres con letras y números', () => {
    expect(validarUsuario(nuevo, '', usuarios)).toContain('La contraseña temporal debe tener al menos 8 caracteres');
    expect(validarUsuario(nuevo, 'soloLetras', usuarios)).toContain('La contraseña temporal debe tener letras y números');
  });
  it('al editar, la contraseña vacía significa no cambiarla', () => {
    expect(validarUsuario({ ...usuarios[1], nombre: 'Luis Hernández Pérez' }, '', usuarios)).toEqual([]);
  });
  it('rechaza correo repetido sin importar mayúsculas', () => {
    expect(validarUsuario({ ...nuevo, correo: 'LUIS@ejemplo.com' }, 'Visitas2026', usuarios)).toContain('Ya existe un usuario con ese correo');
  });
  it('la contraseña temporal generada cumple las reglas', () => {
    for (let i = 0; i < 50; i++) {
      const t = generarTemporal();
      expect(t).toMatch(/^[A-Za-z]{4}-[2-9]{4}$/);
      expect(validarUsuario(nuevo, t, usuarios)).toEqual([]);
    }
  });
  it('la contraseña propia: reglas, distinta a la temporal y confirmada', () => {
    expect(validarNuevaContrasena('MiClave2026', 'MiClave2026', 'Abcd-2345')).toEqual([]);
    expect(validarNuevaContrasena('corta1', 'corta1', 'x')).toContain('La nueva contraseña debe tener al menos 8 caracteres');
    expect(validarNuevaContrasena('Abcd-2345', 'Abcd-2345', 'Abcd-2345')).toContain('La nueva contraseña debe ser distinta a la actual');
    expect(validarNuevaContrasena('MiClave2026', 'MiClave2027', 'x')).toContain('La confirmación no coincide');
  });
  it('no permite dejar el sistema sin administrador activo', () => {
    expect(quedaAdministrador({ ...usuarios[0], activo: false }, usuarios)).toBe(false);
    expect(quedaAdministrador({ ...usuarios[1], activo: false }, usuarios)).toBe(true);
  });
});

describe('contraseña segura', () => {
  it('tiene 16 caracteres con mayúsculas, minúsculas, números y símbolos', () => {
    for (let i = 0; i < 50; i++) {
      const c = generarSegura();
      expect(c).toHaveLength(16);
      expect(c).toMatch(/[A-Z]/); expect(c).toMatch(/[a-z]/); expect(c).toMatch(/\d/); expect(c).toMatch(/[!#$%&*+\-=?@]/);
      expect(validarNuevaContrasena(c, c, 'Abcd-2345')).toEqual([]);
    }
  });
});

describe('contraseñas', () => {
  it('el hash es estable y no contiene la contraseña', async () => {
    const h = await hashContrasena('demo', 'Demo1234');
    expect(h).toBe('1127fc8644f288b1fe780aaf0643ff2d303a5cb3183985ae0293d8b2d0f35d8d');
    expect(h).not.toContain('Demo1234');
  });
});
