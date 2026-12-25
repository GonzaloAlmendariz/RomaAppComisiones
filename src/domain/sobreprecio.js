// Seguimiento del sobreprecio: de cada venta por debajo del precio real, con qué otras ventas del
// vendedor se recupera la diferencia y cuánto queda por descontar. Funciones puras sobre ventas calculadas.

import { sumar } from './dinero.js';

const documento = (l) => [l.tipoDoc, l.serie, l.numero].join('|');
const enOrden = (a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id);

/**
 * El sobreprecio de un vendedor se compensa en conjunto, así que el total no depende de este reparto.
 * Para poder seguirlo, cada diferencia se cubre primero con las ventas de su mismo documento (un paquete)
 * y después con las demás, de la más antigua a la más reciente.
 * @param lineas ventas calculadas de un vendedor
 * @returns {{ aFavor, enContra, compensado, porDescontar,
 *   ventas: { linea, diferencia, compensado, porDescontar, fuentes: { linea, monto, mismoDocumento }[] }[] }}
 */
export function seguimientoDelSobreprecio(lineas) {
  const favor = lineas.filter((l) => l.sobreprecio > 0).sort(enOrden).map((linea) => ({ linea, queda: linea.sobreprecio }));
  const ventas = lineas.filter((l) => l.sobreprecio < 0).sort(enOrden)
    .map((linea) => ({ linea, diferencia: -linea.sobreprecio, compensado: 0, porDescontar: -linea.sobreprecio, fuentes: [] }));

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
  return {
    aFavor: sumar(favor.map((f) => f.linea.sobreprecio)),
    enContra: sumar(ventas.map((v) => v.diferencia)),
    compensado: sumar(ventas.map((v) => v.compensado)),
    porDescontar: sumar(ventas.map((v) => v.porDescontar)),
    ventas,
  };
}
