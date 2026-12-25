// Ventas que llegan cuando su periodo ya está cerrado. El periodo cerrado no cambia: se calcula cuánto le
// correspondía al vendedor con ellas y la diferencia se propone como pago del periodo en curso, antes de la retención.
// periodo.diferencias = [{ de, vendedor, ventas: ids, monto }] guarda lo que ya se decidió, para no pagarlo dos veces:
// SIEERP se descarga acumulado y esas ventas vuelven a venir. monto 0: se decidió no pagarla.

import { calcularPeriodo } from './calculo.js';
import { CONCEPTO_PROVIS } from './reglas.js';

export const CONCEPTO_DIFERENCIA = 'CORRECCION_ANTERIOR';

/** Las ventas que todavía no se decidieron en ningún periodo. */
export function tardiasSinDecidir(datos, ventas) {
  const decididas = new Set(datos.periodos.flatMap((p) => (p.diferencias ?? []).flatMap((d) => d.ventas)));
  return ventas.filter((l) => !decididas.has(l.id));
}

/** Lo que paga un vendedor antes de la retención y de los descuentos. */
const aPagar = (liq) => (liq?.comisiones ?? 0) + (liq?.filas.find((f) => f.codigo === CONCEPTO_PROVIS)?.monto ?? 0);

/**
 * @param cerrado periodo cerrado
 * @param ventas  ventas de sus fechas que no se incluyeron en el cierre
 * @returns [{ codigo, nombre, ventas: ids, total, diferencia, porRevisar, nivel: { antes, despues } }]
 *   total       suma de esas ventas
 *   diferencia  lo que faltó pagar, incluido lo que aumenta por llegar a otro nivel de la cuota
 *   porRevisar  cuántas de esas ventas tienen un motivo de revisión
 */
export function diferenciasDelCierre(datos, cerrado, ventas) {
  const nuevas = tardiasSinDecidir(datos, ventas);
  if (!nuevas.length) return [];
  // Los dos cálculos se hacen con los mismos datos de hoy: la diferencia es solo la de estas ventas.
  const { cierre: _, ...abierto } = cerrado;
  const [antes, despues] = [cerrado.lineas, [...cerrado.lineas, ...nuevas]].map((lineas) => calcularPeriodo(datos, { ...abierto, estado: 'en-revision', lineas }));
  const ids = new Set(nuevas.map((l) => l.id));
  return [...new Set(nuevas.map((l) => l.codigoVendedor))].sort().map((codigo) => {
    const [a, b] = [antes, despues].map((c) => c.liquidaciones.find((l) => l.codigoVendedor === codigo));
    const suyas = despues.lineas.filter((l) => ids.has(l.id) && l.codigoVendedor === codigo);
    return {
      codigo, nombre: b.vendedor.nombre, ventas: suyas.map((l) => l.id), total: suyas.reduce((n, l) => n + l.total, 0),
      diferencia: aPagar(b) - aPagar(a), porRevisar: suyas.filter((l) => l.estado === 'por-revisar').length,
      nivel: { antes: a?.cuotas.length ? a.nivelCuota : null, despues: b.cuotas.length ? b.nivelCuota : null },
    };
  });
}
