// Lo que una venta le deja al vendedor: su comisión, la retención y la diferencia con el precio real que otras
// ventas no compensan. Reúne en una sola cuenta lo que la liquidación suma por separado.

import { ESTADO_LINEA } from './calculo.js';
import { porCantidad, porcentaje, sumar } from './dinero.js';
import { seguimientoDelSobreprecio } from './sobreprecio.js';

/**
 * Sigue el orden de la liquidación:
 * primero se resta lo que no se compensó y después se retiene.
 * @param linea  venta calculada
 * @param lineas ventas calculadas del periodo
 * @param liq    liquidación del vendedor
 * @returns null en una devolución, una venta Provis o una excluida, que siguen otra cuenta; si no, { comisionBruta, rebaja, comision, porcentaje, retencion, diferencia,
 *   enDocumento, enOtras, asumido (por la empresa), resultado }, en céntimos. Las restas van en positivo. La
 *   retención es negativa si la venta reduce la de otras comisiones
 */
export function resultadoDeVenta(linea, lineas, liq) {
  const porDebajo = linea.sobreprecio < 0;
  if (!liq || linea.tipoDoc === 'NC' || linea.provis || linea.estado === ESTADO_LINEA.EXCLUIDA) return null;
  // Si el descuento se tomó del Excel de comisiones, no sale de esta venta.
  if (liq.filas.some((f) => f.tipo === 'sobreprecio' && f.elegido)) return null;
  const suyas = lineas.filter((l) => l.codigoVendedor === linea.codigoVendedor && l.estado !== ESTADO_LINEA.EXCLUIDA);
  const seguida = porDebajo ? seguimientoDelSobreprecio(suyas).ventas.find((v) => v.linea.id === linea.id) : null;
  const compensado = (mismo) => sumar((seguida?.fuentes ?? []).filter((f) => f.mismoDocumento === mismo).map((f) => f.monto));
  const rebaja = porCantidad(linea.rebajaEscalon, linea.cantidad);
  const pct = sumar(liq.filas.filter((f) => f.tipo === 'porcentaje').map((f) => f.porcentaje));
  const [enDocumento, enOtras] = [compensado(true), compensado(false)];
  const { diferencia = 0, asumido = 0 } = seguida ?? {};
  // Lo que no se compensa baja la retención hasta donde alcanzan las comisiones del vendedor.
  const sinCubrir = seguida?.porDescontar ?? 0;
  const { descontado = 0 } = liq.filas.find((f) => f.tipo === 'porcentaje') ?? {};
  const retencion = porcentaje(linea.comision - (sinCubrir ? sinCubrir * (descontado / (liq.sinCompensar ?? -liq.sobreprecio)) : 0), pct);
  return {
    comisionBruta: linea.comision + rebaja, rebaja, comision: linea.comision, porcentaje: pct, retencion,
    diferencia, enDocumento, enOtras, asumido, resultado: linea.comision - retencion - diferencia + enDocumento + enOtras + asumido,
  };
}
