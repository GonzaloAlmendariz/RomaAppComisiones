// Datos de los dibujos de la revisión. Cada dibujo sale de los mismos montos que se leen al lado: aquí no se calcula ninguno nuevo.
// Si no hay nada que comparar se devuelve null y no se dibuja nada.

import { nombreDeFuente, quienCubre } from './textosCaso.js';

const PARTES = 5;

/** Las partes más grandes y, si son muchas, las demás juntas. */
function agrupar(partes) {
  const orden = [...partes].sort((a, b) => b.monto - a.monto);
  if (orden.length <= PARTES) return orden;
  const resto = orden.slice(PARTES - 1);
  return [...orden.slice(0, PARTES - 1), { id: 'demas', nombre: `${resto.length} productos más`, monto: resto.reduce((a, p) => a + p.monto, 0) }];
}

/**
 * Lo vendido bajo el precio real y lo vendido sobre él, en la misma escala. La diferencia entre ambos es lo que sobra o falta.
 * @returns {{ bajo: { total, partes }, sobre: { total, partes } }}
 */
export function comparacionDe(compra) {
  // Una devolución sin su venta no compensa ni descuenta: no hay nada que comparar.
  if ((!compra.aFavor && !compra.enContra) || compra.ventas.every((l) => l.tipoDoc === 'NC')) return null;
  const lado = (signo) => agrupar(compra.ventas.filter((l) => l.estado !== 'excluida' && l.sobreprecio * signo > 0).map((l) => ({ id: l.id, nombre: l.descripcion, monto: l.sobreprecio * signo })));
  return { bajo: { total: compra.enContra, partes: lado(-1) }, sobre: { total: compra.aFavor, partes: lado(1) } };
}

/**
 * Un precio frente a otro en una regla con el de referencia al centro. La regla llega como mínimo a 10 % por lado,
 * para que una diferencia de céntimos no parezca grande.
 * @param otros  más precios que se marcan con un punto
 * @returns {{ posicion: 0 a 100, otros: posiciones }}
 */
export function enRegla(centro, precio, otros = []) {
  const lejos = Math.max(centro * 0.1, ...[precio, ...otros].map((v) => Math.abs(v - centro))) * 1.08;
  const posicion = (v) => 50 + ((v - centro) / lejos) * 50;
  return { posicion: posicion(precio), otros: [...new Set(otros)].map(posicion) };
}

/** Lo que se vendió de menos en un producto y las partes que lo cubren. */
export function coberturaDe(l, compra) {
  const seguida = quienCubre(l, compra);
  if (!seguida) return null;
  return { total: seguida.diferencia, falta: seguida.porDescontar, partes: [...agrupar(seguida.fuentes.map((f) => ({ id: f.linea.id, nombre: nombreDeFuente(f.linea, l), monto: f.monto }))), ...(seguida.asumido ? [{ id: 'empresa', nombre: 'La empresa asume', monto: seguida.asumido }] : [])] };
}

/** Cómo se reparte la comisión de la compra. Null si no queda un pago que repartir. */
export function repartoDe(cuenta) {
  if (!cuenta) return null;
  const comision = cuenta.terminos[0].valor;
  const recibe = cuenta.resultado.valor;
  const retencion = cuenta.terminos.find((t) => t.operador === '−' && t.nombre.startsWith('Retención'));
  const descuentos = comision - recibe - (retencion?.valor ?? 0);
  if (comision <= 0 || recibe < 0 || descuentos < 0) return null;
  return [
    { id: 'recibe', nombre: 'Recibe el vendedor', valor: recibe, tono: 'listo' },
    retencion && { id: 'retencion', nombre: retencion.nombre, valor: retencion.valor, tono: 'excluido' },
    descuentos > 0 && { id: 'descuento', nombre: 'Descuento por el precio de venta', valor: descuentos, tono: 'negativo' },
  ].filter(Boolean);
}
