// La marca "PR" que la encargada pone en las observaciones de su Excel de comisiones: dice qué ventas son Provis.
// Al cargar ese Excel, la app las marca si la persona lo deja activado. Es una marca suya y no una deducción,
// a diferencia de las posibles Provis (posiblesProvis.js).
//
// linea.marcaPR     solo en una venta recién leída: su fila tiene la marca
// linea.marcaExcel  en una venta guardada: la carga que la marcó, mientras la persona no decida sobre ella

import { calcularPeriodo, ESTADO_LINEA, loRevisado } from './calculo.js';
import { OBS } from './observaciones.js';

export const esMarcaPR = (v) => /^\s*PR(?![\p{L}\p{N}])/iu.test(String(v ?? ''));

/** Lugar de las observaciones después de "Est", según su Excel: PV, C1, C2, COM, SP y OBS. */
const DESDE_EST = 6;

/**
 * Columna de las observaciones, o -1. Varias hojas de su Excel no llevan título en las columnas de trabajo:
 * entonces se busca por su lugar, si ahí no hay una columna con otro nombre.
 * @param titulos encabezados de la hoja, en minúsculas y sin signos
 * @param est     lugar de la columna "Est"
 */
export function columnaDeObservaciones(titulos, est) {
  const conTitulo = titulos.indexOf('obs');
  if (conTitulo >= 0) return conTitulo;
  return est >= 0 && !titulos[est + DESDE_EST] ? est + DESDE_EST : -1;
}

/** La persona ya decidió sobre la venta: la marca del Excel no la cambia. */
export const decididaAntes = (l) => Boolean(l?.noProvis || l?.revisada || l?.correccion || l?.consulta || l?.excluida);

export const sinMarcaPR = ({ marcaPR: _, ...l }) => l;

/** Con la marca de Provis, un precio bajo el real ya no está en duda. Los demás motivos siguen por revisar. */
const LO_RESUELVE = [OBS.SOBREPRECIO_NEGATIVO];

/** Marca como Provis las ventas de una carga. Las que no tienen otro motivo pendiente quedan revisadas. */
export const marcarDesdeExcel = (idPeriodo, ids, idCarga) => (datos) => {
  if (!ids.size) return datos;
  const enPeriodo = (d, cambio) => ({ ...d, periodos: d.periodos.map((p) => (p.id === idPeriodo ? { ...p, lineas: p.lineas.map((l) => (ids.has(l.id) ? cambio(l) : l)) } : p)) });
  const marcadas = enPeriodo(datos, (l) => ({ ...l, provis: true, marcaExcel: idCarga }));
  const calculadas = new Map(calcularPeriodo(marcadas, marcadas.periodos.find((p) => p.id === idPeriodo)).lineas.filter((l) => ids.has(l.id)).map((l) => [l.id, l]));
  return enPeriodo(marcadas, (l) => {
    const c = calculadas.get(l.id);
    const resuelta = c.estado !== ESTADO_LINEA.EXCLUIDA && c.observaciones.every((o) => LO_RESUELVE.includes(o));
    return resuelta ? { ...l, revisada: true, revision: loRevisado(c) } : l;
  });
};
