// Orden de los archivos que la app deja en la carpeta elegida. Funciones puras.
//
//   Copias de seguridad/
//     Copia de comisiones 2026-10-05.json.gz
//   2026-09 del 22 de agosto al 21 de setiembre/
//     Archivos cargados/2026-10-05 ventas.xlsx
//     Reportes/Liquidación 2026-09.pdf

import { mesDe } from './periodo.js';

export const CARPETA_COPIAS = 'Copias de seguridad';
export const CARPETA_CARGADOS = 'Archivos cargados';
export const CARPETA_REPORTES = 'Reportes';

/** Empieza con el año y el mes del periodo: así el explorador de archivos las muestra en orden. No depende de la fecha de hoy. */
export function carpetaDePeriodo({ id, desde, hasta }) {
  const dia = (iso) => `${Number(iso.slice(8))} de ${mesDe(iso)}`;
  return `${id} del ${dia(desde)} al ${dia(hasta)}`;
}

/** Texto que sirve como nombre de archivo en Windows y en Mac. */
export const limpiarNombre = (texto) => texto.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

/** «Liquidación 2026-09.pdf» → «Liquidación 2026-09 (2).pdf» si ya existe: un reporte entregado no se reemplaza. */
export function nombreLibre(nombre, existentes) {
  const usados = new Set([...existentes].map((n) => n.toLowerCase()));
  const [, base, extension] = /^(.*?)(\.[^.]*)?$/.exec(nombre);
  let libre = nombre;
  for (let n = 2; usados.has(libre.toLowerCase()); n += 1) libre = `${base} (${n})${extension ?? ''}`;
  return libre;
}
