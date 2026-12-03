// Contraseñas en el PROTOTIPO: SHA-256 con sal, solo para simular el inicio de sesión.
// En producción el backend en Python usará Argon2 o bcrypt y la contraseña nunca
// se guardará ni viajará en texto plano fuera de la conexión HTTPS.

export async function hashContrasena(sal: string, contrasena: string): Promise<string> {
  const datos = new TextEncoder().encode(`${sal}:${contrasena}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', datos);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function nuevaSal(): string {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}
