import { Rechazo, SinConexion } from './servicio.js';

const espera = (s) => (s < 90 ? `${s} segundos` : `${Math.ceil(s / 60)} minutos`);
const MOTIVOS = {
  clave: 'El DNI o la clave no son correctos.',
  'solo-lectura': 'El acceso de soporte no guarda cambios. Se pueden permitir en la franja de arriba.',
  'sin-sesion': 'La sesión venció. Vuelve a cargar la página para ingresar.',
};
/** Causa y salida de una falla de acceso, en palabras de quien usa la app. */
export function textoDeError(e) {
  if (e instanceof SinConexion) return 'No hay conexión con el servidor. Comprueba el internet y vuelve a intentarlo.';
  if (!(e instanceof Rechazo)) { console.error(e); return 'No se pudo completar. Vuelve a intentarlo.'; }
  if (e.motivo === 'espera') return `Hubo varios intentos equivocados. Se puede volver a intentar en ${espera(e.espera)}.`;
  return MOTIVOS[e.motivo] ?? 'No se pudo completar. Vuelve a intentarlo.';
}
