// Catálogos iniciales: los mismos valores que carga el script de SQL Server.
// Sucursales y personal se administran desde la app (ver mockApi.ts para los de ejemplo).
import type { Catalogo, ChecklistItem, ElementoCatalogo, OpcionFalla, ProblemaFalla, Rol, TipoVisita } from '../types';

export const MARCAS: (Catalogo & { prefijo: string })[] = [
  { id: 1, nombre: 'Pollo Pepe', prefijo: 'PP' },
  { id: 2, nombre: 'Pollo Bronco', prefijo: 'PB' },
  { id: 3, nombre: 'Barbacos', prefijo: 'BRB' },
];

/** Prefijo del código de sucursal según la marca. */
export const prefijoDe = (marcaId: number) => MARCAS.find((m) => m.id === marcaId)?.prefijo ?? 'XX';

// --- Valores iniciales de los catálogos editables (el Administrador los cambia en la pestaña Catálogos) ---

// Fallas: problema general → opciones. El ingeniero elige primero el problema y luego la opción.
const FALLAS: [string, string[]][] = [
  ['Hardware', ['Falla CPU', 'Falla monitor', 'Impresora de tickets', 'Cámara', 'DVR', 'Mouse / Teclado', 'Terminal bancaria']],
  ['Software', ['Instalación de sistema operativo', 'Instalación de videowall', 'Sistema de punto de venta', 'Antivirus y actualizaciones']],
  ['Red', ['Router', 'Switch', 'Sin internet', 'Cableado']],
  ['Energía', ['No break / UPS', 'Regulador', 'Sin energía eléctrica']],
];
export const PROBLEMAS_INICIAL: ProblemaFalla[] = FALLAS.map(([nombre], i) => ({ id: i + 1, nombre }));
export const OPCIONES_INICIAL: OpcionFalla[] = FALLAS.flatMap(([, ops], i) => ops.map((nombre) => ({ problemaId: i + 1, nombre })))
  .map((o, i) => ({ id: i + 1, ...o }));
export const CAUSAS_INICIAL: ElementoCatalogo[] = ['Desgaste', 'Mala operación', 'Variación eléctrica', 'Configuración', 'Falla del proveedor', 'Desconocida']
  .map((nombre, i) => ({ id: i + 1, nombre }));

export const TIPOS_VISITA: TipoVisita[] = [
  { id: 1, nombre: 'Preventivo', frecuenciaDias: 90 },
  { id: 2, nombre: 'Correctivo' },
  { id: 3, nombre: 'Instalación' },
];

const pasos: Record<number, string[]> = {
  1: ['Limpieza de equipos POS', 'Revisión de impresoras de tickets', 'Prueba de red y router', 'Revisión de cámaras / DVR', 'Respaldo de configuración'],
  2: ['Diagnóstico de la falla', 'Reparación o reemplazo', 'Prueba de funcionamiento', 'Explicación al encargado', 'Limpieza del área al terminar'],
  3: ['Instalación del equipo', 'Configuración', 'Prueba con el encargado', 'Etiqueta QR colocada', 'Respaldo de configuración'],
};
let idPaso = 1;
export const CHECKLIST_INICIAL: ChecklistItem[] = Object.entries(pasos).flatMap(([tipo, l]) =>
  l.map((descripcion, i) => ({ id: idPaso++, tipoVisitaId: Number(tipo), orden: i + 1, descripcion, obligatorio: true })),
);

/** Puestos de quien recibe el trabajo en la sucursal. */
export const PUESTOS_RECEPTOR = ['Gerente', 'Subgerente', 'Otro'];

export const PREGUNTAS_ENCUESTA = [
  '¿El problema quedó resuelto?',
  'Puntualidad del ingeniero',
  'Trato y comunicación',
  'Limpieza del área al terminar',
  'Satisfacción general',
];

/** Las 32 entidades federativas. Lista fija: evita errores de escritura. */
export const ESTADOS_MX = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro',
  'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz',
  'Yucatán', 'Zacatecas',
];

/** En la CDMX se llaman alcaldías. */
export const etiquetaMunicipio = (estado: string) => (estado === 'Ciudad de México' ? 'Alcaldía' : 'Municipio');

/** Roles que el administrador puede asignar. */
export const ROLES: Rol[] = ['Administrador', 'Coordinador', 'Ingeniero'];

export const nombreDe = (lista: { id: number; nombre: string }[], id: number) =>
  lista.find((x) => x.id === id)?.nombre ?? '—';
