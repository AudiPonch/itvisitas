import { createContext, useContext, type ReactNode } from 'react';
import type { CatalogosEditables, Municipio, Sucursal, Usuario } from '../types';

/** Personal y sucursales cargados desde la API, disponibles en todas las pantallas. */
export interface Datos {
  usuario: Usuario; // quien inició sesión
  usuarios: Usuario[];
  sucursales: Sucursal[];
  municipios: Municipio[];
  catalogos: CatalogosEditables;
  recargar: () => void;
}

const Ctx = createContext<Datos | null>(null);

export function DatosProvider({ valor, children }: { valor: Datos; children: ReactNode }) {
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

const SUCURSAL_VACIA: Sucursal = { id: 0, codigo: '—', nombre: 'Sucursal no encontrada', marcaId: 0, estado: '', municipioId: 0, activo: false };

export function useDatos() {
  const d = useContext(Ctx);
  if (!d) throw new Error('useDatos debe usarse dentro de DatosProvider');
  return {
    ...d,
    sucursalDe: (id: number) => d.sucursales.find((s) => s.id === id) ?? SUCURSAL_VACIA,
    usuarioDe: (id: number) => d.usuarios.find((u) => u.id === id),
    municipioDe: (id: number) => d.municipios.find((m) => m.id === id),
    /** Pasos del checklist de un tipo de visita, en orden. */
    pasosDe: (tipoVisitaId: number) =>
      d.catalogos.checklist.filter((p) => p.tipoVisitaId === tipoVisitaId).sort((a, b) => a.orden - b.orden),
    ingenierosActivos: d.usuarios.filter((u) => u.rol === 'Ingeniero' && u.activo),
    sucursalesActivas: d.sucursales.filter((s) => s.activo),
  };
}
