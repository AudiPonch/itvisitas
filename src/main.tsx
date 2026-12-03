import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// La revisión de contraseñas solo funciona con conexión segura: si se abrió con http://, pasar a https://.
// (En la computadora, localhost ya cuenta como seguro.)
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if (location.protocol === 'http:' && !local) location.replace(location.href.replace(/^http:/, 'https:'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Permite instalar la app y abrirla sin señal (solo en producción).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Algunos visores (por ejemplo, una vista previa embebida) no permiten service workers.
  });
}
