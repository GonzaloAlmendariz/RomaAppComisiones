import { Rechazo, SinConexion } from './servicio.js';

const espera = (s) => (s < 90 ? `${s} segundos` : `${Math.ceil(s / 60)} minutos`);
const MOTIVOS = {
  clave: 'La clave no es correcta.',
  codigo: 'El DNI o el código no coinciden con los de la cuenta.',
  'ya-existe': 'La cuenta ya se había creado. Vuelve a cargar la página para ingresar.',
  'clave-con-dni': 'La clave no puede incluir el DNI.',
  'sin-autorizar': 'Esta laptop dejó de estar autorizada. Vuelve a cargar la página para autorizarla.',
  'sin-sesion': 'La sesión venció. Vuelve a cargar la página para ingresar.',
};
/** Causa y salida de una falla de acceso, en palabras de quien usa la app. */
export function textoDeError(e, paso) {
  if (e instanceof SinConexion) return 'No hay conexión con el servidor. Comprueba el internet y vuelve a intentarlo.';
  if (!(e instanceof Rechazo)) { console.error(e); return 'No se pudo completar. Vuelve a intentarlo.'; }
  if (e.motivo === 'espera') return `Hubo varios intentos equivocados. Se puede volver a intentar en ${espera(e.espera)}.`;
  if (e.motivo === 'clave' && paso === 'ingreso') return 'El DNI o la clave no son correctos.';
  if (e.motivo === 'codigo' && paso === 'alta') return 'El código de alta no es correcto.';
  return MOTIVOS[e.motivo] ?? 'No se pudo completar. Vuelve a intentarlo.';
}
