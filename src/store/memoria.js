// Dónde quedan las preferencias y los borradores: en el navegador, o en la cuenta si es la versión web.
// La versión web la reemplaza antes de cargar la app (src/nube/entrada.jsx).
let deLaCuenta = null;
const oyentes = new Set();

export const usarMemoria = (memoria) => { deLaCuenta = memoria; memoria.alCambiar((clave) => oyentes.forEach((f) => f(clave))); };
/** Interfaz de localStorage, o null si el navegador no la permite. */
export function memoriaPersonal() {
  if (deLaCuenta) return deLaCuenta;
  try { return window.localStorage; } catch { return null; }
}
/** Avisa cuando otra ventana u otra laptop cambió una clave. */
export function alCambiarMemoria(fn) {
  oyentes.add(fn);
  if (!deLaCuenta) window.addEventListener('storage', (e) => fn(e.key));
}
