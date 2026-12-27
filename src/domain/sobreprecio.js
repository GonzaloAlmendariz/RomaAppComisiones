// Seguimiento del sobreprecio: de cada venta por debajo del precio real, con qué otras ventas de la misma
// compra se recupera la diferencia y cuánto queda por descontar. Funciones puras sobre ventas calculadas.

import { asumidoPorLaEmpresa, porCompra } from './compras.js';
import { sumar } from './dinero.js';

const documento = (l) => [l.tipoDoc, l.serie, l.numero].join('|');
const enOrden = (a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id);

/**
 * El sobreprecio se compensa dentro de cada compra (compras.js), así que el total no depende de este reparto.
 * Para poder seguirlo, cada diferencia se cubre primero con las ventas de su mismo documento (un paquete)
 * y después con las demás de la compra. En un periodo cerrado antes de esa regla, las ventas no llevan compra y
 * se compensan todas juntas, como se pagó.
 * @param lineas ventas calculadas de un vendedor
 * @returns {{ aFavor, enContra, compensado, asumido, porDescontar,
 *   ventas: { linea, diferencia, compensado, asumido (por la empresa), porDescontar, fuentes: { linea, monto, mismoDocumento }[] }[] }}
 */
export function seguimientoDelSobreprecio(lineas) {
  // Una devolución sin su venta en el periodo no descuenta ni compensa.
  const partes = [...porCompra(lineas, (l) => l.compra).values()].filter((ventas) => !ventas.every((l) => l.tipoDoc === 'NC')).map(seguirCompra);
  const suma = (campo) => sumar(partes.map((p) => p[campo]));
  return { aFavor: suma('aFavor'), enContra: suma('enContra'), compensado: suma('compensado'), asumido: suma('asumido'), porDescontar: suma('porDescontar'), ventas: partes.flatMap((p) => p.ventas).sort((a, b) => enOrden(a.linea, b.linea)) };
}

function seguirCompra(lineas) {
  const favor = lineas.filter((l) => l.sobreprecio > 0).sort(enOrden).map((linea) => ({ linea, queda: linea.sobreprecio }));
  const ventas = lineas.filter((l) => l.sobreprecio < 0).sort(enOrden)
    .map((linea) => ({ linea, diferencia: -linea.sobreprecio, compensado: 0, asumido: 0, porDescontar: -linea.sobreprecio, fuentes: [] }));

  const cubrir = (v, fuente, mismoDocumento) => {
    const monto = Math.min(v.porDescontar, fuente.queda);
    if (monto <= 0) return;
    fuente.queda -= monto;
    v.porDescontar -= monto;
    v.compensado += monto;
    v.fuentes.push({ linea: fuente.linea, monto, mismoDocumento });
  };
  const porDocumento = new Map();
  for (const f of favor) porDocumento.set(documento(f.linea), [...(porDocumento.get(documento(f.linea)) ?? []), f]);
  for (const v of ventas) for (const f of porDocumento.get(documento(v.linea)) ?? []) cubrir(v, f, true);
  let i = 0;
  for (const v of ventas) {
    while (v.porDescontar > 0 && i < favor.length) {
      cubrir(v, favor[i], false);
      if (favor[i].queda <= 0) i += 1;
    }
  }
  let asume = asumidoPorLaEmpresa(lineas);
  for (const v of ventas) {
    v.asumido = Math.min(v.porDescontar, asume);
    v.porDescontar -= v.asumido;
    asume -= v.asumido;
  }
  return {
    aFavor: sumar(favor.map((f) => f.linea.sobreprecio)),
    enContra: sumar(ventas.map((v) => v.diferencia)),
    compensado: sumar(ventas.map((v) => v.compensado)),
    asumido: sumar(ventas.map((v) => v.asumido)),
    porDescontar: sumar(ventas.map((v) => v.porDescontar)),
    ventas,
  };
}
