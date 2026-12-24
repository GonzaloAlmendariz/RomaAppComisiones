// Archivo de ventas de ejemplo para practicar la carga con el mes del tutorial.
// Tiene la forma del Excel de SIEERP: los últimos días del periodo, con ventas nuevas y una que cambió.

import { COLUMNAS_SIEERP } from './sieerp.js';

/** Las ventas nuevas del archivo llevan esta serie, que no existe en el mes de práctica. */
export const SERIE_EJEMPLO = 'B009';
export const ARCHIVO_EJEMPLO = 'Ventas de ejemplo.xlsx';
const DIAS = 3;
const NUEVAS = 4;

const fila = (l) => Object.values(COLUMNAS_SIEERP).map((campo) => (campo === 'precioVenta' || campo === 'total' ? l[campo] / 100 : l[campo] ?? null));
const conPrecio = (l, precioVenta) => ({ ...l, precioVenta, total: Math.round(precioVenta * l.cantidad) });

/** Hojas del archivo, como las entrega el lector de Excel, o null si el periodo no tiene ventas. */
export function hojasDeEjemplo(periodo) {
  const fechas = [...new Set(periodo.lineas.map((l) => l.fecha))].sort();
  const desde = fechas.slice(-DIAS)[0];
  const ultimas = periodo.lineas.filter((l) => l.fecha >= desde && !l.excluida);
  const modelos = ultimas.filter((l) => l.tipoDoc !== 'NC');
  if (!modelos.length) return null;
  const recibidas = ultimas.map((l) => (l === modelos[0] ? conPrecio(l, l.precioVenta + 100) : l));
  const nuevas = Array.from({ length: NUEVAS }, (_, i) => ({ ...modelos[(i + 1) % modelos.length], tipoDoc: 'BV', serie: SERIE_EJEMPLO, numero: `000900${i + 1}`, fecha: fechas.at(-1) }));
  return [{ sheet: 'Ventas', data: [Object.keys(COLUMNAS_SIEERP), ...[...recibidas, ...nuevas].map(fila)] }];
}
