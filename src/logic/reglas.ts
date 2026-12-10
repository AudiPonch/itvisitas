// Reglas de negocio de la visita. Funciones puras (sin pantalla ni base de datos)
// para que la corrida de escritorio y las pruebas automáticas las revisen igual.
// Cada "paso N" corresponde a la tabla de traza del documento técnico.
import type { ChecklistItem, EstadoVisita, Resultado, Visita } from '../types';
import { yaPaso } from './formato';

const INICIABLES: EstadoVisita[] = ['Programada', 'Reprogramada'];

/** Pasos del checklist que deben marcarse como mínimo para cerrar. */
export const MIN_CHECKLIST = 1;

/** iniciar_trabajo: registra la hora de inicio. */
/** Margen para diferencias normales entre relojes (segundos, cambio de red). */
export const TOLERANCIA_RELOJ_MIN = 5;

/**
 * El celular dice una hora posterior a la del servidor por más del margen: su reloj está adelantado
 * (o se movió a mano). Una hora del celular ANTERIOR es normal: se trabajó sin señal y se sincronizó después.
 */
export const relojAdelantado = (horaCelular: Date, horaServidor: Date) =>
  horaCelular.getTime() - horaServidor.getTime() > TOLERANCIA_RELOJ_MIN * 60_000;

export function iniciarTrabajo(
  visita: Visita,
  usuarioId: number,
  horaCelular: Date,
  horaServidor: Date,
): Resultado<Visita> {
  if (!INICIABLES.includes(visita.estado)) {                         // paso 1
    return { ok: false, error: 'La visita no está programada' };
  }
  if (visita.ingenieroId !== usuarioId) {                            // paso 2
    return { ok: false, error: 'La visita no está asignada a este usuario' };
  }
  const nueva: Visita = {
    ...visita,
    horaInicio: horaCelular.toISOString(),                           // paso 3
    horaServidorInicio: horaServidor.toISOString(),
    revisarHora: visita.revisarHora || relojAdelantado(horaCelular, horaServidor),   // paso 4
    estado: 'En curso',                                              // paso 5
  };
  return { ok: true, valor: nueva };
}

/** Lista de lo que impide cerrar la visita (vacía = se puede cerrar). */
export function faltantesCierre(visita: Visita, pasos: ChecklistItem[]): string[] {
  const faltan: string[] = [];
  if (visita.estado !== 'En curso') faltan.push('hora de inicio');                     // paso 1
  const marcados = pasos.filter((p) => visita.checklist[p.id]).length;
  if (marcados < MIN_CHECKLIST) faltan.push(`checklist (mínimo ${MIN_CHECKLIST})`);    // paso 2
  const antes = visita.evidencias.filter((e) => e.momento === 'antes').length;
  const despues = visita.evidencias.filter((e) => e.momento === 'despues').length;
  if (antes < 1 || despues < 1) faltan.push('fotos antes/después');                    // paso 3
  if (!visita.firmas.ingeniero) faltan.push('firma ingeniero');                        // paso 4
  const r = visita.firmas.receptor;
  if (!r) faltan.push('firma receptor');                                               // paso 5
  else if (!r.nombre.trim() || !r.puesto.trim()) faltan.push('datos del receptor');
  return faltan;
}

/** cerrar_visita: registra la hora de fin, calcula duración y bloquea. */
export function cerrarVisita(
  visita: Visita,
  pasos: ChecklistItem[],
  horaCelular: Date,
  horaServidor: Date,
): Resultado<Visita> {
  const faltan = faltantesCierre(visita, pasos);
  if (faltan.length) return { ok: false, error: 'Falta: ' + faltan.join(', ') };
  const nueva: Visita = {
    ...visita,
    horaFin: horaCelular.toISOString(),                                                // paso 6
    horaServidorFin: horaServidor.toISOString(),
    revisarHora: visita.revisarHora || relojAdelantado(horaCelular, horaServidor),
    estado: 'Cerrada',
    bloqueada: true,
  };
  return { ok: true, valor: nueva };
}

/** Minutos entre inicio y fin (paso 7). En SQL Server es la columna calculada duracion_min. */
export function duracionMin(visita: Visita): number | null {
  if (!visita.horaInicio || !visita.horaFin) return null;
  return Math.round((Date.parse(visita.horaFin) - Date.parse(visita.horaInicio)) / 60000);
}

/** Reprogramar exige motivo, una fecha y hora que no hayan pasado, y solo aplica a visitas no iniciadas. */
export function reprogramar(visita: Visita, fecha: string, hora: string, motivo: string, ahora = new Date()): Resultado<Visita> {
  if (!INICIABLES.includes(visita.estado)) return { ok: false, error: 'Solo se reprograman visitas no iniciadas' };
  if (!motivo.trim()) return { ok: false, error: 'El motivo es obligatorio' };
  if (!fecha || !hora) return { ok: false, error: 'Indica nueva fecha y hora' };
  if (yaPaso(fecha, hora, ahora)) return { ok: false, error: 'Esa fecha y hora ya pasaron: elige un horario posterior' };
  return { ok: true, valor: { ...visita, fechaProgramada: fecha, horaProgramada: hora, motivo: motivo.trim(), estado: 'Reprogramada' } };
}

/** Cancelar es borrado lógico: la visita se conserva con su motivo. */
export function cancelar(visita: Visita, motivo: string): Resultado<Visita> {
  if (!INICIABLES.includes(visita.estado)) return { ok: false, error: 'Solo se cancelan visitas no iniciadas' };
  if (!motivo.trim()) return { ok: false, error: 'El motivo es obligatorio' };
  return { ok: true, valor: { ...visita, motivo: motivo.trim(), estado: 'Cancelada' } };
}

/** Promedio de la encuesta (1 a 5). */
export const promedio = (valores: number[]) =>
  valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
