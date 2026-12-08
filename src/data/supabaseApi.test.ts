import { describe, expect, it } from 'vitest';
import { aVisita, mensajeError, rutaEvidencia } from './supabaseApi';

describe('Supabase: fotos', () => {
  it('arma la ruta MARCA/CODIGO/AAAA/MM/fecha_folio/momento_NN.jpg', () => {
    expect(rutaEvidencia(1, 'PP-001', '2026-12-08', 'F0000009', 'antes', 1)).toBe('PP/PP-001/2026/12/2026-12-08_F0000009/antes_01.jpg');
    expect(rutaEvidencia(3, 'BRB 0/02', '2026-01-31', 'F0000010', 'despues', 12, 2)).toBe('BRB/BRB002/2026/01/2026-01-31_F0000010/despues_12-2.jpg');
  });
});

describe('Supabase: errores claros', () => {
  it('traduce errores de red, sesión y permisos', () => {
    expect(mensajeError(new TypeError('Failed to fetch'))).toMatch(/No hay conexión/);
    expect(mensajeError({ message: 'JWT expired' })).toMatch(/sesión terminó/);
    expect(mensajeError({ message: 'new row violates row-level security policy for table "causas"' })).toBe('No tienes permiso para esta acción.');
    expect(mensajeError({ message: 'Solo coordinación puede reprogramar o cancelar.' })).toBe('Solo coordinación puede reprogramar o cancelar.');
  });
});

describe('Supabase: visita', () => {
  it('convierte la fila de la base al modelo de la app', () => {
    const v = aVisita({
      id: 9, folio: 'F0000009', sucursal_id: 1, ingeniero_id: 3, coordinador_id: null, tipo_visita_id: 2,
      fecha_programada: '2026-12-08', hora_programada: '09:00', estado: 'En curso', motivo: null,
      hora_inicio: '2026-12-08T15:00:00+00:00', hora_fin: null, hora_servidor_inicio: null, hora_servidor_fin: null,
      revisar_hora: false, bloqueada: false, observaciones: null, checklist: { 12: true },
      fallas: [], evidencias: [{ id: 5, momento: 'antes', ruta: 'PP/x.jpg', tomadaEn: 't' }], firmas: {}, encuesta: null,
    });
    expect(v).toMatchObject({ id: 9, coordinadorId: 0, tipoVisitaId: 2, motivo: undefined, horaFin: undefined, encuesta: undefined });
    expect(v.evidencias[0]).toMatchObject({ id: 5, imagen: '', ruta: 'PP/x.jpg' });
  });
});
