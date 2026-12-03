# App de Control de Visitas a Sucursal — v0.7 (validación de interfaz)

Frontend de la app para ingenieros y coordinadores de TI de Grupo Pollo Pepe.
Esta versión **no usa base de datos**: guarda datos de prueba en el navegador para validar
pantallas y flujo antes de conectar el backend en Python (FastAPI) con SQL Server.

## Requisitos

- Node.js 20 o superior (incluye npm)

## Cómo correrla

```bash
npm install        # una sola vez
npm run dev        # abre http://localhost:5173
```

Para probarla desde un celular en la misma red: `npm run dev -- --host` y abre la IP
de tu computadora con el puerto 5173.

Otros comandos:

| Comando | Qué hace |
| --- | --- |
| `npm test` | Corre las pruebas automáticas (casos A–H de la corrida de escritorio) |
| `npm run typecheck` | Revisa los tipos de TypeScript |
| `npm run build` | Genera la versión final en `dist/` (se puede subir a cualquier servidor web) |
| `npm run preview` | Sirve la carpeta `dist/` para revisarla |

## Acceso y roles

No se usa Google: el **Administrador** da de alta a cada persona con nombre, correo y rol desde la pestaña
**Personal**, y le asigna una **contraseña temporal** (botón *Generar*). Al entrar por primera vez, la app
le pide crear su propia contraseña; el botón **Generar contraseña segura** crea una de 16 caracteres y el
navegador la guarda para llenarla sola en cada acceso. Cualquier usuario puede cambiarla después en **Mi contraseña**; si alguien
la olvida, el Administrador le asigna otra temporal desde *Editar*.

| Rol | Ve |
| --- | --- |
| Administrador | Calendario, Personal, Sucursales, Catálogos, Bitácora |
| Coordinador | Calendario, Bitácora |
| Ingeniero | Mis visitas |

Usuarios de prueba (contraseña de todos: `Demo1234`):

- `admin@ejemplo.com` — Administrador
- `coordinacion@ejemplo.com` — Coordinador
- `luis.hernandez@ejemplo.com`, `ana.martinez@ejemplo.com`, `jorge.ramirez@ejemplo.com` — Ingenieros

"Reiniciar datos de prueba" (pestaña Bitácora) regresa todo a como estaba y cierra la sesión.

### Conservar tus sucursales entre versiones
Los cambios que haces en la app se guardan solo en tu navegador. Para conservarlos:
1. Sucursales → **Exportar datos**. Se descarga `semilla.json` (sucursales, municipios y catálogos).
2. Guárdalo como `datos\semilla.json` dentro de este proyecto.
3. Reinicia `npm run dev`. Desde entonces, un navegador nuevo o "Reiniciar datos de prueba" arrancan con esos datos.
El personal (usuarios y contraseñas) no se exporta.

## Estructura

```
src/
  types.ts                 Modelos (reflejan las tablas del diccionario de datos)
  data/
    catalogos.ts           Catálogos fijos (marcas, equipos, fallas, checklist, regiones, roles)
    api.ts                 Contrato entre pantallas y datos  ← aquí se cambia a la API real
    mockApi.ts             Implementación de prueba con localStorage (personal, sucursales y visitas de ejemplo)
    DatosContext.tsx       Personal y sucursales disponibles para todas las pantallas
  logic/
    reglas.ts              Reglas de negocio: iniciar, cerrar, reprogramar, cancelar
    reglas.test.ts         Pruebas = casos de la corrida de escritorio
    validaciones.ts        Reglas de alta/edición de personal y sucursales (+ validaciones.test.ts)
    importacion.ts         Lectura y revisión del CSV de sucursales (+ importacion.test.ts)
    seguridad.ts           Hash de contraseñas del prototipo
    credenciales.ts        Guardar/leer la contraseña en el navegador
    formato.ts             Fechas, horas y reducción de fotos
  components/              Firma, fotos, chip de estado, diálogo, Cargando (Pepe saltando)
  screens/
    Login.tsx              Correo y contraseña
    CambiarContrasena.tsx  Primer acceso y "Mi contraseña"
    admin/                 Personal, Sucursales y Catálogos (CRUD, solo Administrador)
    ingeniero/             Mis visitas, detalle de visita, reporte, encuesta
    coordinador/           Calendario (CRUD) y bitácora
public/
  logo-pollo-pepe.png      Logotipo con contorno blanco (recortado de una captura; reemplazar por el oficial)
  pepe-mascota.png         Cabeza de Pepe para la pantalla de carga y la entrada
  manifest.webmanifest     Permite instalar la app en el celular
  sw.js                    Guarda la app para abrirla sin señal
```

## Reglas importantes (en `src/logic/reglas.ts`)

- Solo el ingeniero asignado puede iniciar la visita; se guarda la hora del celular y la del servidor.
- Si la hora del celular es posterior a la del servidor, la visita se marca "revisar hora".
- No se puede cerrar sin: hora de inicio, al menos 1 paso del checklist marcado, al menos una foto antes y una después,
  firma del ingeniero y firma + nombre + puesto (Gerente, Subgerente u Otro) de quien recibe.
- Al cerrar se registra la hora de fin, se calcula la duración y la visita queda bloqueada.
- Reprogramar y cancelar exigen motivo; cancelar es borrado lógico.
- Personal: correo único; contraseñas (temporal y propia) de 8+ caracteres con letras y números;
  la propia debe ser distinta a la temporal;
  dar de baja no borra (conserva historial) y siempre debe quedar un Administrador activo.
- Sucursales: código = prefijo de la marca (PP Pollo Pepe, PB Pollo Bronco, BRB Barbacos) + número de 3 dígitos;
  código y nombre únicos; estado (32 entidades, lista fija) y municipio/alcaldía de ese estado. Los municipios
  se agregan desde la misma pantalla y no se permiten duplicados aunque cambien acentos o mayúsculas;
  el nombre lleva la marca al inicio automáticamente ("Barbacos" + "Minerva");
- Importación de sucursales (Sucursales → "Importar sucursales desde CSV"): columnas
  `marca, codigo, sucursal, municipio, estado, activa, nota`. Vista previa por fila (nueva, actualiza,
  se omite, error) antes de guardar; crea los municipios que falten; con la casilla marcada actualiza las
  sucursales que ya existen con el mismo código. El archivo real está en `datos/` (solo sucursales activas).
- "Eliminar inactivas" (Sucursales → Respaldo de datos) borra definitivamente las sucursales inactivas sin visitas;
  las que tienen visitas se conservan para no perder historial.
- Catálogos (solo Administrador): pasos del checklist por tipo de visita (agregar, editar, ordenar,
  desactivar; siempre queda al menos uno activo), equipos, categorías y causas de falla. Desactivar no borra historial;
  desactivar no borra y deja de aparecer al programar.

Cualquier cambio a estas funciones se considera crítico: se actualiza la corrida de escritorio en ese momento
y se agrega o ajusta su prueba en `reglas.test.ts`.

## Siguiente paso: conectar el backend

1. Crear la API en Python (FastAPI) sobre la base de SQL Server (`visitas_sqlserver_v0.1.sql`).
2. Crear `src/data/httpApi.ts` que implemente la interfaz `Api` de `api.ts` llamando a esa API.
3. Cambiar la última línea de `src/data/api.ts` para usar `HttpApi`.
4. Inicio de sesión en el backend: contraseñas con Argon2 o bcrypt, sesión con token,
   bloqueo tras varios intentos fallidos y cambio de contraseña obligatorio en el primer acceso.
5. Subir fotos y firmas a Google Cloud Storage y guardar solo su ruta.

Las pantallas no cambian.

## Limitaciones de esta versión

- Datos de prueba en el navegador: no se comparten entre equipos ni usuarios.
- Las fotos aceptan galería; en producción solo cámara.
- La encuesta se contesta en la misma pantalla; en producción llega por liga al receptor.
- El reporte se muestra en pantalla; en producción se genera en PDF y se envía por correo.

## Publicar en internet (GitHub Pages)

La app se publica en **https://audiponch.github.io/itvisitas/** desde el repositorio **público** `itvisitas`.

- Cada `git push` a `main` ejecuta `.github/workflows/publicar.yml`: pruebas → `npm run build:publico` → publicación.
- **`datos/` no se sube** (está en `.gitignore`): sucursales, personal y respaldos se quedan solo en tu PC.
  Guarda una copia de `datos/semilla.json` en un lugar seguro (por ejemplo, Drive de la empresa).
- `npm run build:publico` compila con `src/data/semillaVacia.ts` en lugar de `datos/semilla.json`
  y `scripts/verificar-publico.mjs` detiene la publicación si encuentra datos privados.
- Mientras no exista la API, la versión en línea es una **demostración**: 6 sucursales de ejemplo y datos
  guardados solo en el navegador. Con **Sucursales → Cargar respaldo** pasas tu `semilla.json` a ese navegador.
- Nunca subas contraseñas, tokens ni archivos `.env`: el repositorio es público.
