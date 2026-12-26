// Ventas por revisar que se pueden aceptar juntas porque son una misma decisión. Quedan fuera las que tienen otro
// motivo o una consulta abierta: esas se ven una por una. Funciones puras sobre ventas ya calculadas.

import { ESTADO_LINEA, estaExcluida } from './calculo.js';
import { sumar } from './dinero.js';
import { OBS } from './observaciones.js';
import { sinCeros } from './sieerp.js';
import { seguimientoDelSobreprecio } from './sobreprecio.js';

const soloPor = (l, motivo) => l.estado === ESTADO_LINEA.POR_REVISAR && l.observaciones.length === 1 && l.observaciones[0] === motivo;

/** Una diferencia mayor que esta parte del precio real puede ser un error de digitación. */
export const DIFERENCIA_ALTA = 0.2;
const diferenciaAlta = (l) => l.precioReal > 0 && (l.precioReal - l.precioVenta) / l.precioReal > DIFERENCIA_ALTA;

/** Un producto con casi todas sus ventas bajo el precio real suele tener mal el precio en la lista. */
const MINIMO_DEL_PRODUCTO = 4;
const PARTE_DEL_PRODUCTO = 0.75;

/** Productos del grupo cuyo precio en la lista conviene comprobar: [{ codigo, descripcion, bajas, ventas }]. */
function preciosPorComprobar(lineas, ventas) {
  return [...new Map(ventas.map((l) => [l.codigoProducto, l.descripcion]))].map(([codigo, descripcion]) => {
    const suyas = lineas.filter((l) => l.codigoProducto === codigo && l.tipoDoc !== 'NC' && l.precioVenta > 0 && l.estado !== ESTADO_LINEA.EXCLUIDA);
    return { codigo, descripcion, bajas: suyas.filter((l) => l.sobreprecio < 0).length, ventas: suyas.length };
  }).filter((p) => p.bajas >= MINIMO_DEL_PRODUCTO && p.bajas / p.ventas >= PARTE_DEL_PRODUCTO);
}

/** Códigos de los vendedores con dos o más ventas bajo el precio real que se pueden aceptar juntas, y sus ventas. */
export function vendedoresBajoPrecio(lineas) {
  const m = new Map();
  for (const l of lineas) if (soloPor(l, OBS.SOBREPRECIO_NEGATIVO) && !diferenciaAlta(l)) m.set(l.codigoVendedor, [...(m.get(l.codigoVendedor) ?? []), l]);
  return new Map([...m].filter(([, ventas]) => ventas.length > 1));
}

/**
 * Ventas bajo el precio real de un vendedor, con su compensación en el periodo.
 * @returns null si no hay dos o más; si no, { ventas, diferencia, compensado, enContra, porDescontar, altas, productos }
 *   diferencia    lo vendido por debajo en estas ventas (negativo)
 *   compensado, enContra, porDescontar   de todas las ventas del vendedor en el periodo
 *   elegido       lo que se descuenta según el Excel de comisiones, si se eligió ese monto
 *   altas         cuántas quedan aparte por tener una diferencia alta
 */
export function grupoBajoPrecio(lineas, codigoVendedor, liq = null) {
  const ventas = vendedoresBajoPrecio(lineas).get(codigoVendedor);
  if (!ventas) return null;
  const { compensado, enContra, porDescontar } = seguimientoDelSobreprecio(lineas.filter((l) => l.codigoVendedor === codigoVendedor));
  // Si se eligió el descuento del Excel, vale ese y no el saldo de sus ventas.
  const elegido = liq?.filas.find((f) => f.tipo === 'sobreprecio' && f.elegido);
  return {
    ventas, compensado, enContra, porDescontar, ...(elegido ? { elegido: -elegido.monto + 0 } : {}),
    diferencia: sumar(ventas.map((l) => l.sobreprecio)),
    altas: lineas.filter((l) => l.codigoVendedor === codigoVendedor && soloPor(l, OBS.SOBREPRECIO_NEGATIVO) && diferenciaAlta(l)).length,
    productos: preciosPorComprobar(lineas, ventas),
  };
}

const claveVenta = (tipo, serie, numero, l) => [tipo, serie, numero].map(sinCeros).concat(sinCeros(l.codigoProducto), l.precioVenta).join('|');

/**
 * Devoluciones por revisar que coinciden con su venta en vendedor, producto y precio, y en las que todo lo devuelto
 * de esa venta, sumando las demás notas de crédito, no pasa de lo vendido. Una nota sin su venta cargada queda aparte.
 * @param lineas ventas calculadas del periodo
 */
export function devolucionesQueCoinciden(datos, lineas) {
  const pendientes = lineas.filter((l) => soloPor(l, OBS.NOTA_DE_CREDITO) && l.refNumero && l.cantidad < 0);
  if (!pendientes.length) return [];
  const buscadas = new Set(pendientes.map((l) => claveVenta(l.refTipoDoc, l.refSerie, l.refNumero, l)));
  const ventas = new Map();
  const devuelto = new Map();
  const sumarEn = (m, k, n) => m.set(k, (m.get(k) ?? 0) + n);
  for (const p of datos.periodos) {
    for (const l of p.lineas) {
      const nota = l.tipoDoc === 'NC';
      const k = nota ? claveVenta(l.refTipoDoc, l.refSerie, l.refNumero, l) : claveVenta(l.tipoDoc, l.serie, l.numero, l);
      if (!buscadas.has(k) || estaExcluida(l)) continue;
      if (nota) sumarEn(devuelto, k, Math.abs(l.cantidad));
      else ventas.set(k, [...(ventas.get(k) ?? []), l]);
    }
  }
  return pendientes.filter((l) => {
    const k = claveVenta(l.refTipoDoc, l.refSerie, l.refNumero, l);
    const suyas = ventas.get(k) ?? [];
    return suyas.length > 0 && suyas.every((v) => v.codigoVendedor === l.codigoVendedor)
      && devuelto.get(k) <= suyas.reduce((a, v) => a + v.cantidad, 0) + 1e-6;
  });
}
