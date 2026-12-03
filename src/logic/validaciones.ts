// Validaciones de personal, sucursales y municipios. Funciones puras con pruebas en validaciones.test.ts.
import { ESTADOS_MX, MARCAS, prefijoDe } from '../data/catalogos';
import type { Municipio, Sucursal, Usuario } from '../types';

export const MIN_CONTRASENA = 8;

/** Arma el código a partir del número que escribe el usuario: (Barbacos, "7") → "BRB-007". */
export function armarCodigo(marcaId: number, numero: string | number): string {
  const n = String(numero).replace(/\D/g, '').slice(-3);
  return `${prefijoDe(marcaId)}-${n.padStart(3, '0')}`;
}

/** Parte numérica de un código: "BRB-007" → "007". */
export const numeroDeCodigo = (codigo: string) => codigo.split('-')[1] ?? '';

/** Revisa una sucursal antes de guardarla. Devuelve la lista de errores (vacía = válida). */
export function validarSucursal(
  s: Omit<Sucursal, 'id'> & { id?: number },
  existentes: Sucursal[],
  municipios: Municipio[],
): string[] {
  const errores: string[] = [];
  const codigo = s.codigo.trim().toUpperCase();
  const pre = prefijoDe(s.marcaId);
  if (!/^[A-Z]{2,3}-\d{3}$/.test(codigo)) errores.push(`El código debe tener el formato ${pre}-001`);
  else if (!codigo.startsWith(pre + '-')) errores.push(`El código de esta marca debe iniciar con ${pre}-`);
  else if (codigo.endsWith('-000')) errores.push('El número de sucursal debe ser 001 o mayor');
  if (existentes.some((x) => x.id !== s.id && x.codigo.toUpperCase() === codigo)) errores.push('Ya existe una sucursal con ese código');
  const marca = MARCAS.find((m) => m.id === s.marcaId)?.nombre ?? '';
  const resto = s.nombre.trim().slice(marca.length).trim();
  if (!s.nombre.trim().startsWith(marca) || resto.length < 2) errores.push(`Completa el nombre después de "${marca}"`);
  if (existentes.some((x) => x.id !== s.id && x.nombre.trim().toLowerCase() === s.nombre.trim().toLowerCase())) {
    errores.push('Ya existe una sucursal con ese nombre');
  }
  if (!ESTADOS_MX.includes(s.estado)) errores.push('Elige el estado');
  const m = municipios.find((x) => x.id === s.municipioId);
  if (!m) errores.push('Elige el municipio o alcaldía');
  else if (m.estado !== s.estado) errores.push('El municipio no pertenece al estado elegido');
  return errores;
}

/** Siguiente código libre para una marca: PP-007, BRB-003… */
export function siguienteCodigo(marcaId: number, existentes: Sucursal[]): string {
  const pre = prefijoDe(marcaId);
  const usados = existentes
    .filter((s) => s.codigo.startsWith(pre + '-'))
    .map((s) => Number(numeroDeCodigo(s.codigo)))
    .filter(Number.isFinite);
  return armarCodigo(marcaId, (usados.length ? Math.max(...usados) : 0) + 1);
}

const CONECTORES = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "  naucalpan   DE juárez " → "Naucalpan de Juárez" */
export function normalizarNombre(nombre: string): string {
  return nombre
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((p, i) => {
      const min = p.toLocaleLowerCase('es-MX');
      return i > 0 && CONECTORES.has(min) ? min : min.charAt(0).toLocaleUpperCase('es-MX') + min.slice(1);
    })
    .join(' ');
}

/** "Barbacos" + "  minerva " → "Barbacos Minerva" (la marca la pone la app). */
export function armarNombreSucursal(marcaId: number, resto: string): string {
  const marca = MARCAS.find((m) => m.id === marcaId)?.nombre ?? '';
  const r = resto.trim().replace(/\s+/g, ' ');
  return r ? `${marca} ${r.charAt(0).toLocaleUpperCase('es-MX')}${r.slice(1)}` : marca;
}

/** Parte del nombre después de la marca: "Barbacos Minerva" → "Minerva". */
export function restoNombreSucursal(marcaId: number, nombre: string): string {
  const marca = MARCAS.find((m) => m.id === marcaId)?.nombre ?? '';
  return nombre.startsWith(marca) ? nombre.slice(marca.length).trim() : nombre;
}

/** Revisa un municipio nuevo: nombre válido y que no exista ya en ese estado (sin importar acentos). */
export function validarMunicipio(estado: string, nombre: string, existentes: Municipio[]): string[] {
  const n = normalizarNombre(nombre);
  const errores: string[] = [];
  if (!ESTADOS_MX.includes(estado)) errores.push('Elige primero el estado');
  if (n.length < 3) errores.push('Escribe el nombre del municipio');
  else if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ .'-]+$/.test(n)) errores.push('El nombre solo puede llevar letras, espacios, puntos y guiones');
  if (existentes.some((m) => m.estado === estado && sinAcentos(m.nombre) === sinAcentos(n))) errores.push(`${n} ya existe en ${estado}`);
  return errores;
}

/**
 * Revisa un usuario antes de guardarlo.
 * contrasena: obligatoria al crear; al editar, vacía = no se cambia.
 */
export function validarUsuario(
  u: Omit<Usuario, 'id'> & { id?: number },
  contrasena: string,
  existentes: Usuario[],
): string[] {
  const errores: string[] = [];
  const correo = u.correo.trim().toLowerCase();
  if (u.nombre.trim().split(/\s+/).length < 2) errores.push('Escribe nombre y apellido');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) errores.push('El correo no es válido');
  if (existentes.some((x) => x.id !== u.id && x.correo.toLowerCase() === correo)) errores.push('Ya existe un usuario con ese correo');
  const creando = u.id === undefined;
  if (creando || contrasena) errores.push(...reglasContrasena(contrasena, 'La contraseña temporal'));
  return errores;
}

function reglasContrasena(c: string, sujeto: string): string[] {
  if (c.length < MIN_CONTRASENA) return [`${sujeto} debe tener al menos ${MIN_CONTRASENA} caracteres`];
  if (!/[A-Za-z]/.test(c) || !/\d/.test(c)) return [`${sujeto} debe tener letras y números`];
  return [];
}

/** Revisa la contraseña propia que elige el usuario. */
export function validarNuevaContrasena(nueva: string, confirmacion: string, actual: string): string[] {
  const errores = reglasContrasena(nueva, 'La nueva contraseña');
  if (nueva && nueva === actual) errores.push('La nueva contraseña debe ser distinta a la actual');
  if (nueva !== confirmacion) errores.push('La confirmación no coincide');
  return errores;
}

/** Número aleatorio [0, 1) con el generador criptográfico del navegador. */
const azar = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** Contraseña temporal fácil de dictar: sin letras ni números que se confundan (0/O, 1/l/I). */
export function generarTemporal(aleatorio: () => number = azar): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const numeros = '23456789';
  const toma = (fuente: string, n: number) => Array.from({ length: n }, () => fuente[Math.floor(aleatorio() * fuente.length)]).join('');
  return `${toma(letras, 4)}-${toma(numeros, 4)}`;
}

/** Evita que el sistema se quede sin administradores activos. */
export function quedaAdministrador(cambio: Usuario, existentes: Usuario[]): boolean {
  return existentes
    .map((x) => (x.id === cambio.id ? cambio : x))
    .some((x) => x.activo && x.rol === 'Administrador');
}

/**
 * Contraseña segura para uso personal: 16 caracteres con mayúsculas, minúsculas, números y símbolos.
 * Pensada para guardarse en el administrador de contraseñas del navegador.
 */
export function generarSegura(largo = 16, aleatorio: () => number = azar): string {
  const grupos = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!#$%&*+-=?@'];
  const todos = grupos.join('');
  const elige = (f: string) => f[Math.floor(aleatorio() * f.length)];
  const chars = [...grupos.flatMap((g) => [elige(g), elige(g)]), ...Array.from({ length: largo - 8 }, () => elige(todos))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Texto de catálogo: espacios limpios y primera letra en mayúscula; respeta siglas (DVR, POS). */
export function normalizarTexto(t: string): string {
  const limpio = t.trim().replace(/\s+/g, ' ');
  return limpio.charAt(0).toLocaleUpperCase('es-MX') + limpio.slice(1);
}

/** Revisa un paso de checklist o un elemento de catálogo antes de guardarlo. */
export function validarElemento(texto: string, existentes: { id: number; nombre: string }[], idPropio?: number): string[] {
  const t = normalizarTexto(texto);
  const errores: string[] = [];
  if (t.length < 2) errores.push('Escribe el texto');
  else if (t.length > 80) errores.push('Máximo 80 caracteres');
  else if (!/^[\p{L}\p{N} .,/()+#-]+$/u.test(t)) errores.push('Solo letras, números, espacios y . , / ( ) - + #');
  if (existentes.some((x) => x.id !== idPropio && sinAcentos(x.nombre) === sinAcentos(t))) errores.push(`"${t}" ya existe`);
  return errores;
}

