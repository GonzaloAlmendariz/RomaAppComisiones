// Posibles ventas Provis: SIEERP no las distingue, así que se proponen por lo que se marcó antes en el mismo
// producto. Nunca se marcan solas: un producto se vende a veces con Provis y a veces sin ella. Funciones puras.

import { ESTADO_LINEA } from './calculo.js';
import { OBS } from './observaciones.js';
import { esProducto } from './sieerp.js';

/** Desde qué parte de sus ventas anteriores se propone un producto. */
const PROPORCION_MINIMA = 1 / 3;
/** Cuándo la casilla viene marcada: con suficientes ventas anteriores y casi todas Provis. */
const PROPORCION_MARCADA = 0.8;
const VENTAS_MARCADA = 5;
/** Una venta por revisar solo se propone si marcarla como Provis responde a su único motivo. */
const MOTIVOS_QUE_RESUELVE = [OBS.PRECIO_CERO, OBS.SOBREPRECIO_NEGATIVO];

const cuenta = (l) => l.tipoDoc !== 'NC' && l.excluida !== true && esProducto(l.codigoProducto);

const porPeriodo = new WeakMap();
/** Ventas y ventas Provis de cada producto en un periodo. Uno sin ninguna Provis no informa: pudo no haberse marcado. */
function provisPorProducto(periodo) {
  if (!porPeriodo.has(periodo)) {
    const m = new Map();
    const lineas = (periodo.lineas ?? []).filter(cuenta);
    if (lineas.some((l) => l.provis)) {
      for (const l of lineas) {
        const x = m.get(l.codigoProducto) ?? { ventas: 0, provis: 0 };
        x.ventas += 1;
        if (l.provis) x.provis += 1;
        m.set(l.codigoProducto, x);
      }
    }
    porPeriodo.set(periodo, m);
  }
  return porPeriodo.get(periodo);
}

function sePuedeProponer(l) {
  if (!cuenta(l) || l.provis || l.noProvis || l.estado === ESTADO_LINEA.EXCLUIDA || l.estado === ESTADO_LINEA.CORREGIDA) return false;
  if (l.estado === ESTADO_LINEA.POR_REVISAR) return l.observaciones.length === 1 && MOTIVOS_QUE_RESUELVE.includes(l.observaciones[0]);
  // A precio cero ya se decidió que no lo era.
  return !(l.revisada && l.observaciones.includes(OBS.PRECIO_CERO));
}

/**
 * @param lineas ventas calculadas del periodo
 * @returns [{ linea, ventas, provis, enPeriodo, marcada }] de la más probable a la menos
 *   ventas, provis  las anteriores del producto y cuántas de ellas fueron Provis
 *   enPeriodo       ventas de ese producto y ese vendedor marcadas Provis en este periodo
 *   marcada         si la casilla viene marcada
 */
export function posiblesProvis(datos, periodo, lineas) {
  if (periodo.estado === 'cerrado') return [];
  const anteriores = datos.periodos.filter((p) => p.desde < periodo.desde).map(provisPorProducto);
  // En el periodo solo cuentan las del mismo vendedor: con las de todos se propondría casi cualquier venta del producto.
  const actuales = new Map();
  const suya = (l) => `${l.codigoVendedor}|${l.codigoProducto}`;
  for (const l of lineas) if (cuenta(l) && l.provis) actuales.set(suya(l), (actuales.get(suya(l)) ?? 0) + 1);
  const porProducto = new Map();
  const antecedente = (codigo) => {
    if (!porProducto.has(codigo)) {
      const suma = (campo) => anteriores.reduce((a, m) => a + (m.get(codigo)?.[campo] ?? 0), 0);
      const [ventas, provis] = [suma('ventas'), suma('provis')];
      const proporcion = ventas ? provis / ventas : 0;
      porProducto.set(codigo, { ventas, provis, proporcion, marcada: ventas >= VENTAS_MARCADA && proporcion >= PROPORCION_MARCADA });
    }
    return porProducto.get(codigo);
  };
  return lineas.filter(sePuedeProponer).map((linea) => ({ linea, ...antecedente(linea.codigoProducto), enPeriodo: actuales.get(suya(linea)) ?? 0 }))
    .filter((x) => x.enPeriodo > 0 || (x.provis > 0 && x.proporcion >= PROPORCION_MINIMA))
    .sort((a, b) => b.proporcion - a.proporcion || b.enPeriodo - a.enPeriodo || a.linea.fecha.localeCompare(b.linea.fecha) || a.linea.id.localeCompare(b.linea.id));
}
