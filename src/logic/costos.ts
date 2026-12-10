// Costos de una visita: Uber, servicio y productos. El total siempre se calcula, nunca se captura.
import type { Costos, Visita } from '../types';

export const COSTOS_VACIOS: Costos = { uber: 0, servicio: 0, productos: [] };

const centavos = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

/** IVA en México. Solo se agrega a los productos (se capturan antes de IVA); Uber y servicio van tal cual. */
export const IVA = 0.16;

/** Subtotal: Uber + servicio + productos, antes de IVA (redondeado a centavos). */
export function subtotalCostos(c?: Costos | null): number {
  if (!c) return 0;
  return centavos((c.uber || 0) + (c.servicio || 0) + c.productos.reduce((s, p) => s + (p.costo || 0), 0));
}

/** Suma de los productos (antes de IVA). */
export const productosCostos = (c?: Costos | null) => centavos((c?.productos ?? []).reduce((s, p) => s + (p.costo || 0), 0));

/** Subtotal (todo sin IVA), IVA 16 % solo de productos, y total. */
export function desglose(subtotal: number, productos: number) {
  const s = centavos(subtotal);
  const iva = centavos(productos * IVA);
  return { subtotal: s, iva, total: centavos(s + iva) };
}

export const desgloseCostos = (c?: Costos | null) => desglose(subtotalCostos(c), productosCostos(c));

/** Total con el IVA de los productos. */
export const totalCostos = (c?: Costos | null) => desgloseCostos(c).total;

export const totalVisita = (v: Visita) => totalCostos(v.costos);

/** true si la visita tiene algún costo capturado. */
export const tieneCostos = (c?: Costos | null) => Boolean(c && (c.uber || c.servicio || c.productos.length));

/** $1,234.50 (pesos mexicanos). */
export const dinero = (n: number) =>
  n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Lee lo que se escribe en un campo de dinero: acepta "1,250.5", "$300", "" (= 0).
 * Devuelve null si no es un número válido o es negativo.
 */
export function leerDinero(texto: string): number | null {
  const limpio = texto.replace(/[$\s,]/g, '');
  if (limpio === '') return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(limpio)) return null;
  return centavos(Number(limpio));
}

/** Valida un producto antes de agregarlo. */
export function validarProducto(nombre: string, costoTexto: string): string | null {
  if (!nombre.trim()) return 'Escribe qué producto se cambió';
  const c = leerDinero(costoTexto);
  if (c === null) return 'El costo debe ser un número (ej. 350 o 1,250.50)';
  return null;
}
