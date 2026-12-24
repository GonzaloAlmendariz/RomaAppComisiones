// Lee un Excel con lo que el lector de hojas no dice: qué filas y hojas están ocultas y qué celdas están
// combinadas. Una fila oculta o filtrada puede entrar en el cálculo sin que se vea en Excel, y de una celda
// combinada solo la primera trae el valor.

import { strFromU8, unzipSync } from 'fflate';

const atributo = (etiqueta, nombre) => etiqueta.match(new RegExp(`\\s${nombre}="([^"]*)"`))?.[1];
const etiquetas = (xml, nombre) => xml.match(new RegExp(`<(?:\\w+:)?${nombre}\\b[^>]*>`, 'g')) ?? [];
const esSi = (v) => v === '1' || v === 'true';

/**
 * @param {Uint8Array} bytes contenido del .xlsx
 * @returns {{ oculta: boolean, filasOcultas: Set<number>, combinadas: string[] }[]} una por hoja, en el orden
 *   del libro. Vacío si no se pudo averiguar.
 */
export function leerForma(bytes) {
  try {
    const partes = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(f.name) });
    const xml = (nombre) => (partes[nombre] ? strFromU8(partes[nombre]) : '');
    const destinos = new Map(etiquetas(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map((e) => [atributo(e, 'Id'), atributo(e, 'Target')]));
    return etiquetas(xml('xl/workbook.xml'), 'sheet').map((e) => {
      const destino = destinos.get(atributo(e, '\\w+:id')) ?? '';
      const hoja = xml(destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`);
      const filasOcultas = new Set();
      let n = 0;
      for (const fila of etiquetas(hoja, 'row')) {
        n = Number(atributo(fila, 'r') ?? n + 1);
        if (esSi(atributo(fila, 'hidden'))) filasOcultas.add(n);
      }
      return { oculta: ['hidden', 'veryHidden'].includes(atributo(e, 'state')), filasOcultas, combinadas: etiquetas(hoja, 'mergeCell').map((c) => atributo(c, 'ref')).filter(Boolean) };
    });
  } catch {
    return [];
  }
}

/** Hojas de un archivo, con el lector de la pantalla (read-excel-file/browser) o el de segundo plano (/web-worker): [{ archivo, sheet, data, oculta, filasOcultas, combinadas }]. */
export async function leerLibro(file, leerExcel) {
  const hojas = await leerExcel(file);
  const forma = leerForma(new Uint8Array(await file.arrayBuffer()));
  return hojas.map((h, i) => ({ ...h, archivo: file.name, ...forma[i] }));
}
