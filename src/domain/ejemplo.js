// Archivos de ventas de ejemplo para practicar la carga con el mes de práctica.
// Tienen la forma del Excel de SIEERP: los últimos días del periodo, con ventas nuevas y una que cambió.
// El segundo trae además ventas del periodo siguiente y le falta una que ya estaba cargada.

import { sumarDias } from './periodo.js';
import { COLUMNAS_SIEERP } from './sieerp.js';

/** Las ventas nuevas del archivo llevan esta serie, que no existe en el mes de práctica. */
export const SERIE_EJEMPLO = 'B009';
export const ARCHIVOS_EJEMPLO = Object.freeze({ 1: 'Ventas de ejemplo.xlsx', 2: 'Ventas de dos periodos.xlsx' });
const DIAS = 3;
const NUEVAS = 4;

const fila = (l) => Object.values(COLUMNAS_SIEERP).map((campo) => (campo === 'precioVenta' || campo === 'total' ? l[campo] / 100 : l[campo] ?? null));
const conPrecio = (l, precioVenta) => ({ ...l, precioVenta, total: Math.round(precioVenta * l.cantidad) });

/** Hojas del archivo «tipo» (ARCHIVOS_EJEMPLO), como las entrega el lector de Excel, o null si el periodo no tiene ventas. */
export function hojasDeEjemplo(periodo, tipo = '1') {
  const fechas = [...new Set(periodo.lineas.map((l) => l.fecha))].sort();
  const desde = fechas.slice(-DIAS)[0];
  const ultimas = periodo.lineas.filter((l) => l.fecha >= desde && !l.excluida);
  const modelos = ultimas.filter((l) => l.tipoDoc !== 'NC');
  if (!modelos.length) return null;
  const variado = tipo === '2';
  const falta = variado ? modelos.at(-1) : null;
  const recibidas = ultimas.filter((l) => l !== falta).map((l) => (l === modelos[0] ? conPrecio(l, l.precioVenta + 100) : l));
  const nuevas = Array.from({ length: NUEVAS }, (_, i) => ({ ...modelos[(i + 1) % modelos.length], tipoDoc: 'BV', serie: SERIE_EJEMPLO, numero: `000900${i + 1}`, fecha: variado && i >= NUEVAS / 2 ? sumarDias(periodo.hasta, i) : fechas.at(-1) }));
  return [{ sheet: 'Ventas', data: [Object.keys(COLUMNAS_SIEERP), ...[...recibidas, ...nuevas].map(fila)] }];
}
