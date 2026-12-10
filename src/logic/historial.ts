// Historial de visitas: filtros, resumen y exportación a Excel (CSV). Funciones puras con pruebas en historial.test.ts.
import type { EstadoVisita, Visita } from '../types';
import { duracionMin, promedio } from './reglas';
import { fechaLocal } from './formato';
import { desgloseCostos, totalCostos } from './costos';

export type Periodo = 'mes' | 'mesAnterior' | 'tresMeses' | 'anio' | 'todo';
export type FiltroEstado = 'todas' | 'cerradas' | 'pendientes' | 'canceladas';

export const PERIODOS: [Periodo, string][] = [
  ['mes', 'Este mes'], ['mesAnterior', 'Mes anterior'], ['tresMeses', 'Últimos 3 meses'], ['anio', 'Este año'], ['todo', 'Todo'],
];
export const ESTADOS_FILTRO: [FiltroEstado, string][] = [
  ['todas', 'Todos los estados'], ['cerradas', 'Cerradas'], ['pendientes', 'Pendientes y en curso'], ['canceladas', 'Canceladas'],
];

const GRUPO: Record<FiltroEstado, EstadoVisita[] | null> = {
  todas: null,
  cerradas: ['Cerrada'],
  pendientes: ['Programada', 'Reprogramada', 'En curso'],
  canceladas: ['Cancelada'],
};

/** Fechas (YYYY-MM-DD, inclusivas) que abarca un período; null = sin límite. */
export function rangoPeriodo(p: Periodo, ahora = new Date()): { desde: string | null; hasta: string | null } {
  const a = ahora.getFullYear(), m = ahora.getMonth();
  const dia = (anio: number, mes: number, d: number) => fechaLocal(new Date(anio, mes, d));
  switch (p) {
    case 'mes': return { desde: dia(a, m, 1), hasta: dia(a, m + 1, 0) };
    case 'mesAnterior': return { desde: dia(a, m - 1, 1), hasta: dia(a, m, 0) };
    case 'tresMeses': return { desde: dia(a, m - 2, 1), hasta: dia(a, m + 1, 0) };
    case 'anio': return { desde: dia(a, 0, 1), hasta: dia(a, 11, 31) };
    default: return { desde: null, hasta: null };
  }
}

const sin = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface Filtros {
  ingenieroId: number; // 0 = todos
  periodo: Periodo;
  estado: FiltroEstado;
  texto: string; // folio, sucursal (código o nombre)
}

/** Visitas que cumplen los filtros, de la más reciente a la más antigua. */
export function filtrarHistorial(
  visitas: Visita[], f: Filtros, sucursal: (id: number) => { codigo: string; nombre: string }, ahora = new Date(),
): Visita[] {
  const { desde, hasta } = rangoPeriodo(f.periodo, ahora);
  const estados = GRUPO[f.estado];
  const q = sin(f.texto.trim());
  return visitas
    .filter((v) => (!f.ingenieroId || v.ingenieroId === f.ingenieroId)
      && (!desde || v.fechaProgramada >= desde) && (!hasta || v.fechaProgramada <= hasta)
      && (!estados || estados.includes(v.estado))
      && (!q || sin(`${v.folio} ${sucursal(v.sucursalId).codigo} ${sucursal(v.sucursalId).nombre}`).includes(q)))
    .sort((a, b) => (b.fechaProgramada + b.horaProgramada).localeCompare(a.fechaProgramada + a.horaProgramada) || b.id - a.id);
}

export const calificacion = (v: Visita) => (v.encuesta ? promedio(v.encuesta.calificaciones.filter((c) => c > 0)) : null);

/** Números del resumen de arriba. */
export function resumenHistorial(lista: Visita[]) {
  const cerradas = lista.filter((v) => v.estado === 'Cerrada');
  const durs = cerradas.map(duracionMin).filter((d): d is number => d !== null);
  const cals = cerradas.map(calificacion).filter((c): c is number => c !== null);
  return {
    total: lista.length,
    cerradas: cerradas.length,
    canceladas: lista.filter((v) => v.estado === 'Cancelada').length,
    fallas: cerradas.reduce((n, v) => n + v.fallas.length, 0),
    costoTotal: Math.round(lista.reduce((n, v) => n + totalCostos(v.costos), 0) * 100) / 100,
    duracionProm: promedio(durs),
    satisfaccionProm: promedio(cals),
  };
}

const celda = (x: unknown) => {
  const t = x === null || x === undefined ? '' : String(x);
  return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** CSV para abrir en Excel (con BOM para acentos). */
export function historialCsv(
  lista: Visita[], sucursal: (id: number) => { codigo: string; nombre: string }, ingeniero: (id: number) => string,
  tipo: (id: number) => string,
): string {
  const enc = ['Folio', 'Fecha', 'Hora', 'Código', 'Sucursal', 'Ingeniero', 'Tipo', 'Estado', 'Duración (min)', 'Fallas', 'Detalle de fallas', 'Satisfacción (1-5)', 'Comentario', 'Motivo',
    'Costo Uber', 'Costo servicio', 'Productos', 'Costo productos', 'Subtotal', 'IVA 16% productos', 'Total'];
  const filas = lista.map((v) => {
    const s = sucursal(v.sucursalId);
    const cal = calificacion(v);
    return [
      v.folio, v.fechaProgramada, v.horaProgramada, s.codigo, s.nombre, ingeniero(v.ingenieroId), tipo(v.tipoVisitaId), v.estado,
      duracionMin(v) ?? '', v.fallas.length,
      v.fallas.map((f) => `${f.problema}${f.opciones.length ? ` (${f.opciones.join(', ')})` : ''}: ${f.solucion}`).join(' | '),
      cal === null ? '' : Math.round(cal * 10) / 10, v.encuesta?.comentario ?? '', v.motivo ?? '',
      v.costos?.uber ?? 0, v.costos?.servicio ?? 0, (v.costos?.productos ?? []).map((p) => `${p.nombre} ($${p.costo})`).join(' | '),
      Math.round((v.costos?.productos ?? []).reduce((n, p) => n + p.costo, 0) * 100) / 100,
      ...((d) => [d.subtotal, d.iva, d.total])(desgloseCostos(v.costos)),
    ].map(celda).join(',');
  });
  return '﻿' + [enc.join(','), ...filas].join('\r\n') + '\r\n';
}
