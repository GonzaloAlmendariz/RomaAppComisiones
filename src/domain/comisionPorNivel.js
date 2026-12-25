// Cuánto sumarían las ventas de un vendedor en cada nivel de su cuota. Sirve mientras no llega al nivel 1: hasta
// entonces su comisión es cero y no se ve qué ganaría. Es solo una referencia: no cambia el cálculo ni los reportes.

import { calcularPeriodo } from './calculo.js';

/** @returns {{ [nivel]: { total, porVenta: Map(id → comisión) } } | null} null si ya alcanzó un nivel o no tiene cuota */
export function comisionPorNivel(datos, periodo, liq) {
  if (periodo.estado === 'cerrado' || !liq.cuotas?.length || liq.nivelCuota > 0) return null;
  const codigo = liq.codigoVendedor;
  const suyo = { ...periodo, lineas: periodo.lineas.filter((l) => l.codigoVendedor === codigo) };
  return Object.fromEntries([1, 2].map((nivelConcedido) => {
    const { lineas } = calcularPeriodo(datos, { ...suyo, ajustesCuota: { ...periodo.ajustesCuota, [codigo]: { ...periodo.ajustesCuota?.[codigo], nivelConcedido } } });
    return [nivelConcedido, { total: lineas.reduce((n, l) => n + l.comision, 0), porVenta: new Map(lineas.map((l) => [l.id, l.comision])) }];
  }));
}
