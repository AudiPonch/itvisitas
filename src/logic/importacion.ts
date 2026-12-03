// Importación de sucursales desde CSV. Funciones puras con pruebas en importacion.test.ts.
// Columnas: marca, codigo, sucursal, municipio, estado, activa, nota (las tres primeras obligatorias).
import { ESTADOS_MX, MARCAS } from '../data/catalogos';
import type { Municipio, Sucursal } from '../types';
import { armarCodigo, armarNombreSucursal, normalizarNombre } from './validaciones';

export const COLUMNAS = ['marca', 'codigo', 'sucursal', 'municipio', 'estado', 'activa', 'nota'] as const;
export const PLANTILLA = '﻿marca,codigo,sucursal,municipio,estado,activa,nota\nPollo Pepe,PP-001,Chapalita,Zapopan,Jalisco,Sí,\nBarbacos,BRB-001,Minerva,Guadalajara,Jalisco,Sí,\n';

const sin = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Lee un CSV (coma o punto y coma, comillas, saltos de línea dentro de comillas, BOM de Excel). */
export function leerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ';' : ',';
  const filas: string[][] = [];
  let fila: string[] = [], campo = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.some((x) => x.trim() !== ''));
}

const ALIAS_ESTADO: Record<string, string> = {
  cdmx: 'Ciudad de México', 'd.f.': 'Ciudad de México', df: 'Ciudad de México', 'distrito federal': 'Ciudad de México',
  mexico: 'Estado de México', 'edo. de mexico': 'Estado de México', 'edo mex': 'Estado de México', edomex: 'Estado de México',
};
export function normalizarEstado(t: string): string {
  const k = sin(t);
  if (!k) return '';
  return ESTADOS_MX.find((e) => sin(e) === k) ?? ALIAS_ESTADO[k] ?? '';
}

export function marcaDesdeTexto(t: string): number {
  const k = sin(t);
  return MARCAS.find((m) => sin(m.nombre) === k || sin(m.prefijo) === k)?.id ?? 0;
}

export interface FilaImportable {
  marcaId: number;
  codigo: string;
  nombre: string;
  estado: string;
  municipio: string; // nombre normalizado ('' = sin capturar)
  activo: boolean;
}

export type Accion = 'crear' | 'actualizar' | 'omitir' | 'error';

export interface ResultadoFila {
  linea: number; // línea del archivo (1 = encabezados)
  accion: Accion;
  datos?: FilaImportable;
  errores: string[];
  avisos: string[];
  nota?: string;
}

/**
 * Revisa todas las filas: arma código y nombre con la sintaxis de la app, normaliza estado y municipio,
 * y decide si cada una se crea, se actualiza (mismo código) o tiene errores.
 */
export function revisarImportacion(tabla: string[][], existentes: Sucursal[], actualizar: boolean): { resultados: ResultadoFila[]; errorGeneral?: string } {
  if (!tabla.length) return { resultados: [], errorGeneral: 'El archivo está vacío' };
  const enc = tabla[0].map(sin);
  const idx = (c: string) => enc.indexOf(c);
  const faltan = ['marca', 'codigo', 'sucursal'].filter((c) => idx(c) < 0);
  if (faltan.length) return { resultados: [], errorGeneral: `Faltan columnas: ${faltan.join(', ')}. Usa la plantilla.` };

  // Códigos que el archivo va a actualizar: sus nombres actuales quedan libres.
  const codigosArchivo = new Set(tabla.slice(1).map((f) => {
    const m = marcaDesdeTexto(f[idx('marca')] ?? ''); const d = (f[idx('codigo')] ?? '').replace(/\D/g, '');
    return m && d ? armarCodigo(m, d) : '';
  }));
  const vistosCodigo = new Map<string, number>();
  const vistosNombre = new Map<string, number>();
  const porCodigo = new Map(existentes.map((s) => [s.codigo.toUpperCase(), s]));

  const resultados = tabla.slice(1).map((f, i): ResultadoFila => {
    const linea = i + 2;
    const v = (c: string) => (idx(c) >= 0 ? (f[idx(c)] ?? '').replace(/\s+/g, ' ').trim() : '');
    const errores: string[] = [], avisos: string[] = [];
    const marcaId = marcaDesdeTexto(v('marca'));
    if (!marcaId) errores.push(`Marca desconocida: "${v('marca')}"`);
    const pre = MARCAS.find((m) => m.id === marcaId)?.prefijo ?? '';
    const codTxt = v('codigo').toUpperCase().replace(/\s/g, '');
    const digitos = codTxt.replace(/\D/g, '');
    let codigo = '';
    if (!digitos || Number(digitos) === 0) errores.push('Código sin número de sucursal');
    else if (marcaId) {
      const letras = codTxt.replace(/[^A-Z]/g, '');
      if (letras && letras !== pre && letras !== 'U') errores.push(`El código ${codTxt} no corresponde a ${v('marca')} (${pre}-)`);
      codigo = armarCodigo(marcaId, digitos);
      if (digitos.length > 3) errores.push('El número de sucursal tiene más de 3 dígitos');
    }
    const resto = v('sucursal').replace(new RegExp(`^${MARCAS.find((m) => m.id === marcaId)?.nombre ?? '#'}\\s*`, 'i'), '');
    if (resto.length < 2) errores.push('Falta el nombre de la sucursal');
    const nombre = marcaId ? armarNombreSucursal(marcaId, resto) : resto;
    const estadoTxt = v('estado');
    const estado = normalizarEstado(estadoTxt);
    if (estadoTxt && !estado) errores.push(`Estado no reconocido: "${estadoTxt}"`);
    const municipio = v('municipio') ? normalizarNombre(v('municipio')) : '';
    if (municipio && !estado) errores.push('El municipio necesita su estado');
    if (!estado || !municipio) avisos.push('Sin estado o municipio: quedará como "Falta capturar"');
    const act = sin(v('activa'));
    const activo = !['no', '0', 'false', 'inactiva', 'cerrada'].includes(act);
    if (!activo) avisos.push('Se importa como inactiva');

    if (codigo) {
      const prev = vistosCodigo.get(codigo);
      if (prev) errores.push(`Código repetido en el archivo (línea ${prev})`);
      else vistosCodigo.set(codigo, linea);
    }
    const kNombre = sin(nombre);
    const prevN = vistosNombre.get(kNombre);
    if (prevN) errores.push(`Nombre repetido en el archivo (línea ${prevN})`);
    else vistosNombre.set(kNombre, linea);
    const choca = existentes.find((s) => sin(s.nombre) === kNombre && s.codigo.toUpperCase() !== codigo && !(actualizar && codigosArchivo.has(s.codigo.toUpperCase())));
    if (choca) errores.push(`Ya existe "${choca.nombre}" con el código ${choca.codigo}`);

    const nota = v('nota') || undefined;
    if (errores.length) return { linea, accion: 'error', errores, avisos, nota };
    const datos: FilaImportable = { marcaId, codigo, nombre, estado, municipio, activo };
    const existe = porCodigo.get(codigo);
    if (existe) {
      if (!actualizar) return { linea, accion: 'omitir', datos, errores, avisos: [`${codigo} ya existe; se deja igual`], nota };
      return { linea, accion: 'actualizar', datos, errores, avisos: [`Reemplaza "${existe.nombre}"`, ...avisos], nota };
    }
    return { linea, accion: 'crear', datos, errores, avisos, nota };
  });
  return { resultados };
}

/** Busca un municipio sin importar acentos ni mayúsculas. */
export const buscarMunicipio = (estado: string, nombre: string, lista: Municipio[]) =>
  lista.find((m) => m.estado === estado && sin(m.nombre) === sin(nombre));
