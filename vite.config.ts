import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base './' permite abrir el build desde cualquier carpeta o servidor.
// --mode publico: versión para GitHub Pages, SIN datos/semilla.json (sucursales y personal).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  resolve: {
    alias: mode === 'publico'
      ? [{ find: /^\.\/semillaArchivo$/, replacement: './semillaVacia' }]
      : [],
  },
  test: { environment: 'node' },
}));
