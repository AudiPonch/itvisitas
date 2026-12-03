// Si existe datos/semilla.json (exportado desde la app), Vite lo incluye al compilar.
// Si no existe, no pasa nada: se usan los datos de ejemplo.
import { leerSemilla, type ArchivoSemilla } from '../logic/semilla';

const archivos = import.meta.glob('../../datos/semilla.json', { eager: true, import: 'default' });

export const semillaArchivo: ArchivoSemilla | null = leerSemilla(Object.values(archivos)[0]);
