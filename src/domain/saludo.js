// Saludo según la hora del día, con el nombre de la persona si lo indicó en su perfil.

export function saludoSegunHora(fecha = new Date()) {
  const h = fecha.getHours();
  if (h >= 5 && h < 12) return 'Buen día';
  if (h >= 12 && h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Primer nombre, o vacío si no se indicó. */
export const primerNombre = (nombre) => (nombre ?? '').trim().split(/\s+/)[0];

/** «Te damos la bienvenida, Marta», o sin nombre si no se indicó. Usa el primer nombre y no supone el género. */
export function bienvenida(nombre) {
  const primero = primerNombre(nombre);
  return primero ? `Te damos la bienvenida, ${primero}` : 'Te damos la bienvenida';
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** «Lunes 28 de setiembre». */
export function fechaLarga(fecha = new Date()) {
  const d = DIAS[fecha.getDay()];
  return `${d.charAt(0).toUpperCase()}${d.slice(1)} ${fecha.getDate()} de ${MESES[fecha.getMonth()]}`;
}
