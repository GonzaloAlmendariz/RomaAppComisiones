// Con qué comparar una venta para decidir sobre ella: su documento, el mismo producto, la venta
// que devuelve y el sobreprecio del vendedor. Solo reúne lo que ya está cargado y calculado.

import { sumar } from './dinero.js';

const dia = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const mismoDocumento = (a, b) => a.tipoDoc === b.tipoDoc && a.serie === b.serie && a.numero === b.numero
  && a.codigoVendedor === b.codigoVendedor && a.fecha === b.fecha;
const sobreprecioDe = (lineas) => sumar(lineas.map((l) => l.sobreprecio ?? 0));

/**
 * @param lineas ventas calculadas del periodo
 * @returns {
 *   documento: { ventas: las demás del documento, sobreprecio: del documento completo },
 *   producto: { ventas: otras del mismo producto, de la fecha más cercana a la más lejana, minimo, maximo },
 *   vendedor: { aFavor, enContra, saldo } sobreprecio de sus ventas del periodo
 * }
 */
export function contextoDeVenta(lineas, linea) {
  const delDocumento = lineas.filter((l) => mismoDocumento(l, linea));
  // Una devolución o un obsequio no dicen a qué precio se vende el producto.
  const delProducto = lineas.filter((l) => l.codigoProducto === linea.codigoProducto && l.id !== linea.id
    && l.tipoDoc !== 'NC' && l.precioVenta > 0 && l.estado !== 'excluida')
    .sort((a, b) => Math.abs(dia(a.fecha) - dia(linea.fecha)) - Math.abs(dia(b.fecha) - dia(linea.fecha)) || a.id.localeCompare(b.id));
  const precios = delProducto.map((l) => l.precioVenta);
  const montos = lineas.filter((l) => l.codigoVendedor === linea.codigoVendedor).map((l) => l.sobreprecio ?? 0);
  return {
    documento: { ventas: delDocumento.filter((l) => l.id !== linea.id), sobreprecio: sobreprecioDe(delDocumento) },
    producto: {
      ventas: delProducto,
      minimo: precios.reduce((a, b) => Math.min(a, b), precios[0] ?? null),
      maximo: precios.reduce((a, b) => Math.max(a, b), precios[0] ?? null),
    },
    vendedor: { aFavor: sumar(montos.filter((m) => m > 0)), enContra: sumar(montos.filter((m) => m < 0)), saldo: sumar(montos) },
  };
}

const clave = (tipo, serie, numero) => [tipo, serie, String(numero ?? '').replace(/^0+/, '')].join('|');

/**
 * Venta que devuelve una nota de crédito, buscada en todos los periodos cargados.
 * @returns null si no es una nota de crédito; si no, { documento: 'F001-123' o null, periodo, venta }
 *          venta es null si el documento no está cargado o no tiene ese producto.
 */
export function ventaDevuelta(periodos, linea) {
  if (linea.tipoDoc !== 'NC') return null;
  if (!linea.refNumero) return { documento: null, periodo: null, venta: null };
  const buscada = clave(linea.refTipoDoc, linea.refSerie, linea.refNumero);
  const documento = `${linea.refSerie}-${linea.refNumero}`;
  for (const p of periodos) {
    const ventas = p.lineas.filter((l) => clave(l.tipoDoc, l.serie, l.numero) === buscada);
    if (ventas.length) return { documento, periodo: p, venta: ventas.find((l) => l.codigoProducto === linea.codigoProducto) ?? null };
  }
  return { documento, periodo: null, venta: null };
}
