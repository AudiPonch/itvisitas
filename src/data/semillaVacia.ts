// Se usa en la versión publicada en internet (vite build --mode publico) en lugar de
// semillaArchivo.ts: así datos/semilla.json (sucursales y personal) nunca sale del equipo.
import type { ArchivoSemilla } from '../logic/semilla';

export const semillaArchivo: ArchivoSemilla | null = null;
