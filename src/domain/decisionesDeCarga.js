// Lo que se decidió al cargar un archivo y vale para el siguiente: las filas ocultas que se dejaron fuera y las
// ventas ausentes que se dejaron como estaban. Cada semana se carga el mismo archivo con más ventas, y sin esto se
// preguntaría otra vez lo mismo. Si la venta cambió, la decisión ya no vale.
//
// periodo.decidido: { fuera: { [fecha de la carga]: [huella de cada fila] }, ausentes: { [id de venta]: fecha de la carga },
//   filas: { [fila que no se pudo leer]: fecha en que se descartó } }

import { mismaVenta, textoDeVenta } from './carga.js';

/** Resumen corto y estable de un texto (cyrb53). Un Excel con filtro puede tener miles de filas ocultas. */
function huella(texto) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const huellaDe = (linea) => huella(textoDeVenta(linea));

/**
 * Las filas ocultas de un archivo según lo que ya se decidió sobre ellas.
 * @returns {{ fuera: object[], cuando: string|null, cargadas: object[], porDecidir: object[] }}
 *   fuera      se dejaron fuera en una carga anterior y no cambiaron
 *   cuando     la última vez que se dejó fuera alguna de ellas
 *   cargadas   ya están en la app con los mismos datos
 */
export function separarOcultas(datos, ocultas) {
  const r = { fuera: [], cuando: null, cargadas: [], porDecidir: [] };
  if (!ocultas.length) return r;
  const decididas = new Map(datos.periodos.flatMap((p) => Object.entries(p.decidido?.fuera ?? {}).flatMap(([cuando, hs]) => hs.map((h) => [h, cuando]))));
  const yaCargada = mismaVenta(datos.periodos);
  for (const l of ocultas) {
    const cuando = decididas.get(huellaDe(l));
    if (cuando) {
      r.fuera.push(l);
      if (cuando > (r.cuando ?? '')) r.cuando = cuando;
    } else (yaCargada(l) ? r.cargadas : r.porDecidir).push(l);
  }
  return r;
}

/** Recuerda las filas ocultas que se dejan fuera con una carga y olvida las que ahora sí se cuentan. */
export const recordarOcultas = (idPeriodo, { fuera, contadas }, cuando) => (datos) => {
  if (!fuera.length && !contadas.length) return datos;
  const quitar = new Set([...fuera, ...contadas].map(huellaDe));
  return {
    ...datos,
    periodos: datos.periodos.map((p) => {
      const antes = p.decidido?.fuera ?? {};
      const quedan = Object.entries(antes).map(([k, hs]) => [k, hs.filter((h) => !quitar.has(h))]).filter(([, hs]) => hs.length);
      const nuevas = p.id === idPeriodo && fuera.length ? [[cuando, [...new Set(fuera.map(huellaDe))]]] : [];
      const igual = !nuevas.length && quedan.flatMap(([, hs]) => hs).length === Object.values(antes).flat().length;
      return igual ? p : { ...p, decidido: { ...p.decidido, fuera: Object.fromEntries([...quedan, ...nuevas]) } };
    }),
  };
};

/** Las ausentes que se dejaron como estaban: se suman las de esta carga y salen las que volvieron a figurar. */
export function conAusentesDecididas(periodo, { conservadas, figuran }, cuando) {
  if (!conservadas.length && !figuran.length) return periodo;
  const ausentes = { ...periodo.decidido?.ausentes };
  for (const id of figuran) delete ausentes[id];
  for (const l of conservadas) ausentes[l.id] = cuando;
  return { ...periodo, decidido: { ...periodo.decidido, ausentes } };
}

/** El periodo sin lo que se decidió con una carga, al deshacerla. */
export function sinDecisionesDe(periodo, cuando) {
  if (!periodo.decidido) return periodo;
  const { [cuando]: _, ...fuera } = periodo.decidido.fuera ?? {};
  const ausentes = Object.fromEntries(Object.entries(periodo.decidido.ausentes ?? {}).filter(([, c]) => c !== cuando));
  return { ...periodo, decidido: { ...periodo.decidido, fuera, ausentes } };
}
