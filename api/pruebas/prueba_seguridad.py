"""Prueba el límite de intentos y el cifrado (el cifrado real solo corre en Windows)."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import seguridad as seg

t = [0.0]
I = seg.Intentos(por_correo=5, por_ip=20, ventana_min=15, reloj=lambda: t[0])
for _ in range(4):
    I.fallo("ana@x.com", "1.1.1.1")
assert I.bloqueado("ana@x.com", "1.1.1.1") == 0
I.fallo("ana@x.com", "1.1.1.1")
assert I.bloqueado("ana@x.com", "1.1.1.1") == 15, I.bloqueado("ana@x.com", "1.1.1.1")
assert I.bloqueado("luis@x.com", "1.1.1.1") == 0          # otro correo desde la misma IP sí puede
t[0] = 10 * 60
assert I.bloqueado("ana@x.com", "1.1.1.1") == 5
t[0] = 15 * 60 + 1
assert I.bloqueado("ana@x.com", "1.1.1.1") == 0          # pasó la ventana
for n in range(20):
    I.fallo(f"u{n}@x.com", "2.2.2.2")
assert I.bloqueado("nuevo@x.com", "2.2.2.2") == 15        # muchos correos desde una IP: se frena la IP
I.fallo("pepe@x.com", "3.3.3.3"); I.exito("pepe@x.com")
assert I.bloqueado("pepe@x.com", "3.3.3.3") == 0

if sys.platform == "win32":
    import protegido
    c = protegido.cifrar("Contraseña;con}raros")
    assert c.startswith("dpapi:") and protegido.descifrar(c) == "Contraseña;con}raros"
    print("cifrado DPAPI ok")
print("límite de intentos ok")
