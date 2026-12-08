# IT Visitas en Supabase

La app (en GitHub Pages) se conecta directo a Supabase: base de datos, inicio de sesión y fotos.
No necesita servidor propio, API en Python ni Tailscale.

## 1. Crear el proyecto (una vez)
1. Entra a **supabase.com** → **New project**. Nombre: `itvisitas`. Región: la más cercana (por ejemplo *East US*).
   Guarda la contraseña de la base en un lugar seguro (no la necesita la app).
2. **Authentication → Sign In / Providers → Email**: deja activo *Email* y **desactiva "Confirm email"**
   (el personal lo crea el Administrador; no hay registro público).
3. **Authentication → Sign In / Providers**: **desactiva "Allow new users to sign up"**.

## 2. Crear las tablas
**SQL Editor → New query** → pega todo `itvisitas_supabase_v1.sql` → **Run**. Debe terminar en *Success*.

## 3. Crear al primer Administrador
En el mismo SQL Editor (nueva consulta), con tus datos y una contraseña temporal de 8+ caracteres:
```sql
select crear_primer_administrador('Tu nombre', 'tu.correo@pollopepe.com.mx', 'TemporalAqui');
```
Al entrar por primera vez, la app te pedirá cambiarla. Esta función solo funciona mientras no haya personal.

## 4. Conectar la app
En **Project Settings → API Keys** copia:
- **Project URL** (`https://xxxx.supabase.co`) → variable `VITE_SUPABASE_URL`
- **Publishable key** (o *anon public*) → variable `VITE_SUPABASE_ANON_KEY`

Ambas son públicas por diseño (van dentro de la página); la seguridad está en las reglas de la base.
**Nunca** uses la *secret key* / *service_role* en la app ni en GitHub.

En GitHub: **Settings → Secrets and variables → Actions → Variables** → crea las dos variables y
publica (**Actions → Publicar en GitHub Pages → Run workflow**). El pie de la app dirá *datos guardados en Supabase*.

Para probar en tu PC: en `.env.local`
```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=la publishable key
```
y `npm run dev`.

## 5. Pasar tus datos
1. En la versión actual (SQL Server), entra como Administrador → **Sucursales → Exportar datos** (descarga `semilla.json`).
2. En la versión con Supabase → **Sucursales → Cargar respaldo** → elige ese archivo.
   Pasan sucursales, municipios, catálogos y personal (las visitas de prueba no).
3. **Personal**: a cada persona asígnale una **contraseña temporal** (las contraseñas anteriores no se pueden pasar).
   Al entrar, cada quien crea la suya.

## Fotos
Se guardan en **Storage → evidencias** (privado): `PP/PP001/2026/12/2026-12-08_F0000001/antes_01.jpg`.
La app las muestra con enlaces temporales; nadie fuera del personal activo puede verlas.
Plan gratuito: 1 GB de archivos (las fotos se reducen a ~200 KB cada una: unas 5,000 fotos).

## Plan gratuito: a tener en cuenta
- Si el proyecto pasa **7 días sin uso**, Supabase lo pausa; se reactiva desde su panel (los datos no se pierden).
- Respaldos automáticos diarios solo en planes de pago: exporta seguido con **Exportar datos** o con
  *Database → Backups* según tu plan.
