// Revisa que la versión pública (carpeta dist) no lleve datos de datos/semilla.json.
// Se ejecuta en GitHub antes de publicar; si encuentra algo, detiene la publicación.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const archivos = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? archivos(p) : [p];
});

if (!existsSync('dist')) { console.error('No existe dist: compila primero.'); process.exit(1); }
const texto = archivos('dist').map((p) => readFileSync(p, 'utf8')).join('\n');

const prohibidos = [];
if (existsSync('datos/semilla.json')) {
  const s = JSON.parse(readFileSync('datos/semilla.json', 'utf8'));
  for (const u of s.usuarios ?? []) prohibidos.push(u.hash, u.correo);
  for (const x of (s.sucursales ?? []).slice(0, 50)) prohibidos.push(x.nombre);
}
const ejemplo = ['Pollo Pepe Centro', 'Pollo Pepe Tlalpan', 'Pollo Bronco Satélite', 'Pollo Bronco Toluca', 'Barbacos Puebla Centro', 'Barbacos Querétaro'];
const hallados = [...new Set(prohibidos)].filter((p) => p && !ejemplo.includes(p) && texto.includes(p));

if (hallados.length) {
  console.error(`La versión pública contiene datos privados (${hallados.length}): ${hallados.slice(0, 5).join(', ')}…`);
  process.exit(1);
}
console.log('Versión pública revisada: no contiene sucursales ni personal de datos/semilla.json.');
