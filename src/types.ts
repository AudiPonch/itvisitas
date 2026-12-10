// Modelos de la app. Reflejan las tablas del "Diccionario de datos" (esquema visitas).

export type EstadoVisita = 'Programada' | 'Reprogramada' | 'En curso' | 'Cerrada' | 'Cancelada';
export type Rol = 'Administrador' | 'Coordinador' | 'Ingeniero' | 'Gerente de sucursal' | 'Lectura';
export type Momento = 'antes' | 'despues';

export interface Catalogo {
  id: number;
  nombre: string;
}

/** Elemento de un catálogo que el Administrador puede editar. Se elimina definitivamente (no hay "desactivar"). */
export type ElementoCatalogo = Catalogo;

/** Problema general (Hardware, Software, Red…). Agrupa sus opciones. */
export type ProblemaFalla = Catalogo;

/** Opción concreta dentro de un problema (Hardware → Falla CPU, Impresora de tickets…). */
export interface OpcionFalla extends Catalogo {
  problemaId: number;
}

export type ListaFalla = 'problemas' | 'opciones' | 'causas';

/** Catálogos que se editan desde la pestaña Catálogos (solo Administrador). */
export interface CatalogosEditables {
  checklist: ChecklistItem[];
  problemas: ProblemaFalla[];
  opciones: OpcionFalla[];
  causas: ElementoCatalogo[];
}

export interface Sucursal {
  id: number;
  codigo: string; // PP-001, PB-001, BRB-001
  nombre: string;
  marcaId: number;
  estado: string; // uno de ESTADOS_MX
  municipioId: number; // 0 = sin capturar
  activo: boolean;
}

/** Municipio (o alcaldía en CDMX). Catálogo que crece desde la pantalla de Sucursales. */
export interface Municipio {
  id: number;
  estado: string;
  nombre: string;
}

export interface Usuario {
  id: number;
  nombre: string;
  correo: string; // usuario de acceso
  rol: Rol;
  activo: boolean;
  /** true = entra con contraseña temporal y debe cambiarla antes de usar la app */
  debeCambiarContrasena: boolean;
}

export interface TipoVisita {
  id: number;
  nombre: string;
  frecuenciaDias?: number;
}

export interface ChecklistItem {
  id: number;
  tipoVisitaId: number;
  orden: number;
  descripcion: string;
  obligatorio: boolean;
}

export interface Falla {
  id: number;
  problemaId: number;
  /** Una o varias opciones del mismo tipo de falla (Hardware → CPU, Monitor). */
  opcionIds: number[];
  causaFallaId: number;
  /** Nombres al momento de registrarla: el historial no se pierde si luego se elimina del catálogo. */
  problema: string;
  opciones: string[];
  causa: string;
  solucion: string;
  /** Ya no se captura (la duración sale del inicio y fin de la visita); las fallas anteriores lo conservan. */
  tiempoMin?: number;
}

export interface Evidencia {
  id: number;
  momento: Momento;
  imagen: string; // dataURL en el prototipo; ruta de Google Cloud Storage en producción
  tomadaEn: string; // ISO
}

export interface Firma {
  nombre: string;
  puesto: string;
  imagen: string;
  firmadaEn: string;
}

export interface Encuesta {
  calificaciones: number[]; // 1 a 5, una por pregunta
  comentario?: string;
  contestadaEn: string;
}

export interface Visita {
  id: number;
  sucursalId: number;
  ingenieroId: number;
  coordinadorId: number;
  tipoVisitaId: number;
  fechaProgramada: string; // YYYY-MM-DD
  horaProgramada: string; // HH:MM
  estado: EstadoVisita;
  motivo?: string;
  /** Folio automático (F0000001). Se conserva al reprogramar o cancelar. */
  folio: string;
  ticketRef?: string; // versiones anteriores: folio escrito a mano (ya no se captura)
  horaInicio?: string; // ISO, reloj del celular
  horaFin?: string;
  horaServidorInicio?: string; // ISO, cuándo llegó al servidor
  horaServidorFin?: string;
  revisarHora: boolean;
  bloqueada: boolean;
  checklist: Record<number, boolean>; // checklistItemId -> cumplido
  fallas: Falla[];
  evidencias: Evidencia[];
  firmas: { ingeniero?: Firma; receptor?: Firma };
  encuesta?: Encuesta;
  observaciones?: string;
  /** Gastos de la visita (pesos). El total se calcula: uber + servicio + productos. */
  costos?: Costos;
}

/** Producto que se cambió o instaló en la visita, con su costo. */
export interface ProductoCosto {
  id: number;
  nombre: string;
  costo: number;
}

export interface Costos {
  uber: number;
  servicio: number;
  productos: ProductoCosto[];
}

export type AccionBitacora = 'alta' | 'cambio' | 'baja' | 'inicio' | 'cierre' | 'reprogramacion';

export type TablaBitacora = 'visita' | 'usuario' | 'sucursal' | 'municipio' | 'catalogo';

export interface RegistroBitacora {
  id: number;
  tabla: TablaBitacora;
  registroId: number;
  accion: AccionBitacora;
  usuarioId: number;
  detalle: string;
  ocurrioEn: string;
}

export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };
