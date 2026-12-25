// Filas del Excel de ventas que no se pudieron leer. Las demás ventas se cargan y estas quedan pendientes en su
// periodo hasta que llegan corregidas en otra carga o se descartan. Funciones puras.
//
// periodo.filasPendientes  [{ id, archivo, fila, venta, datos: [{ columna, celda, mensaje }], carga }]
//   venta  { serie, numero, codigoProducto, fecha, codigoVendedor, nombreVendedor, descripcion }: lo que sí se leyó
// periodo.decidido.filas   { [id]: fecha en que se descartó }

import { fechaEnPeriodo } from './periodo.js';
import { sinCeros } from './sieerp.js';

const claveDe = (v) => [v.serie, v.numero, v.codigoProducto].map(sinCeros).join('|');
/** Sin documento o sin producto, la fila no se puede reconocer en otra carga: la distinguen su archivo y su lugar. */
const idDeFila = (v, archivo, fila) => (sinCeros(v.numero) && sinCeros(v.codigoProducto) ? claveDe(v) : `${claveDe(v)}|${archivo}|${fila}`);

/** Los datos ilegibles agrupados por fila: [{ id, archivo, fila, venta, datos }]. */
export function filasDanadas(errores) {
  const filas = new Map();
  for (const e of errores) {
    if (!(e.fila > 0) || !e.venta) continue;
    const lugar = `${e.lugar ?? ''}|${e.fila}`;
    if (!filas.has(lugar)) filas.set(lugar, { id: idDeFila(e.venta, e.lugar ?? '', e.fila), archivo: e.lugar ?? '', fila: e.fila, venta: e.venta, datos: [] });
    filas.get(lugar).datos.push({ columna: e.columna, celda: e.celda ?? `Fila ${e.fila}`, mensaje: e.mensaje });
  }
  const unicas = new Map([...filas.values()].map((f) => [f.id, f]));
  return [...unicas.values()];
}

/**
 * Reparte las filas dañadas de un archivo entre los periodos que se cargan.
 * @param periodos  los periodos abiertos que se cargan
 * @param principal el periodo donde queda una fila cuya fecha tampoco se entiende
 * @returns {{ quedan: Map<string, object[]>, yaCargadas: object[], deOtros: object[], descartadas: object[] }}
 *   quedan      pendientes de cada periodo
 *   yaCargadas  su venta ya está en la app, de una carga anterior: sigue contando con esos datos
 *   deOtros     de un periodo que no se carga: solo se mencionan
 *   descartadas ya se descartaron antes
 */
export function repartirFilas(datos, filas, periodos, principal) {
  const r = { quedan: new Map(periodos.map((p) => [p.id, []])), yaCargadas: [], deOtros: [], descartadas: [] };
  if (!filas.length) return r;
  const cargadas = new Set(datos.periodos.flatMap((p) => p.lineas.map(claveDe)));
  const fuera = new Set(datos.periodos.flatMap((p) => Object.keys(p.decidido?.filas ?? {})));
  for (const f of filas) {
    if (fuera.has(f.id)) { r.descartadas.push(f); continue; }
    if (cargadas.has(claveDe(f.venta))) { r.yaCargadas.push(f); continue; }
    const suyo = f.venta.fecha ? periodos.find((p) => fechaEnPeriodo(f.venta.fecha, p)) : periodos.find((p) => p.id === principal);
    if (suyo) r.quedan.get(suyo.id).push(f); else r.deOtros.push(f);
  }
  return r;
}

/** Los pendientes de un periodo después de cargar: se suman los nuevos y salen los que llegaron corregidos. */
export function conFilasPendientes(periodo, { nuevas = [], leidas = [] }, carga) {
  const previas = periodo.filasPendientes ?? [];
  if (!previas.length && !nuevas.length) return periodo;
  const llegaron = new Set(leidas.map(claveDe));
  const siguen = previas.filter((f) => !llegaron.has(claveDe(f.venta)));
  const estan = new Set(siguen.map((f) => f.id));
  const { filasPendientes: _, ...resto } = periodo;
  const filas = [...siguen, ...nuevas.filter((f) => !estan.has(f.id)).map((f) => ({ ...f, carga }))];
  return filas.length ? { ...resto, filasPendientes: filas } : resto;
}

/** Descarta una fila pendiente: no se vuelve a pedir aunque el archivo siguiente la traiga igual. */
export const descartarFila = (idPeriodo, id, cuando = new Date().toISOString()) => (datos) => ({
  ...datos,
  periodos: datos.periodos.map((p) => {
    if (p.id !== idPeriodo || !p.filasPendientes?.some((f) => f.id === id)) return p;
    const { filasPendientes, ...resto } = p;
    const quedan = filasPendientes.filter((f) => f.id !== id);
    return { ...resto, ...(quedan.length ? { filasPendientes: quedan } : {}), decidido: { ...p.decidido, filas: { ...p.decidido?.filas, [id]: cuando } } };
  }),
});
