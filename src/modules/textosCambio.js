// Cómo se lee un valor que cambió, en el historial y en los cambios de una compra.

import { exacto, fecha, soles } from '../lib/formato.js';

const FORMATO = {
  monto: soles,
  numero: (n) => exacto(n),
  porcentaje: (n) => `${exacto(n)} %`,
  fecha,
  'si-no': (v) => (v ? 'Sí' : 'No'),
  texto: (t) => ({ activo: 'Activo', retirado: 'Retirado' })[t] ?? String(t),
};

/** «Precio real: de S/ 40,00 a S/ 42,00». Sin valor anterior solo se muestra el nuevo. */
export function textoCambio({ nombre, tipo, antes, ahora }) {
  const v = (x) => FORMATO[tipo](x);
  if (ahora === null) return `${nombre}: se quitó ${v(antes)}`;
  return antes === null ? `${nombre}: ${v(ahora)}` : `${nombre}: de ${v(antes)} a ${v(ahora)}`;
}
