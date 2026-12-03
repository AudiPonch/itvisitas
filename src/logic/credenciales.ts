// Guardado de la contraseña en el administrador de contraseñas del navegador
// (Chrome y Edge: API Credential Management; en los demás navegadores se usan
// los atributos autocomplete del formulario y el navegador ofrece guardarla).

interface PasswordCredentialInit { id: string; password: string; name?: string }
type CtorPasswordCredential = new (datos: PasswordCredentialInit) => Credential;
type ConPassword = Credential & { id: string; password?: string };

const ctor = (): CtorPasswordCredential | undefined =>
  (globalThis as unknown as { PasswordCredential?: CtorPasswordCredential }).PasswordCredential;

/** Pide al navegador guardar usuario y contraseña. El navegador muestra su propio aviso. */
export async function guardarEnNavegador(correo: string, contrasena: string, nombre?: string): Promise<boolean> {
  const PC = ctor();
  if (!PC || !navigator.credentials) return false;
  try {
    await navigator.credentials.store(new PC({ id: correo, password: contrasena, name: nombre }));
    return true;
  } catch {
    return false;
  }
}

/** Recupera la credencial guardada (si el navegador la tiene) para llenar el login. */
export async function leerDelNavegador(): Promise<{ correo: string; contrasena: string } | null> {
  if (!ctor() || !navigator.credentials) return null;
  try {
    const c = (await navigator.credentials.get({ password: true, mediation: 'optional' } as CredentialRequestOptions)) as ConPassword | null;
    return c?.password ? { correo: c.id, contrasena: c.password } : null;
  } catch {
    return null;
  }
}
