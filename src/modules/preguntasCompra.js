// Responde preguntas sobre una compra con sus propios datos: precio real, comisión, compensación, boletas, otras compras
// del cliente y qué falta decidir. Son reglas fijas, sin IA ni conexión. Para que responda algo nuevo se agrega una
// entrada en temasCompra.js (qué palabras lo piden y qué se contesta) y sus preguntas en preguntasCompra.test.js.

import { faltaRevisar } from '../domain/calculo.js';
import { compraCompleta, liquidacionDe } from '../domain/compras.js';
import { casiIguales, entender, sinTildes } from '../lib/buscarGuia.js';
import { soles } from '../lib/formato.js';
import { delCliente, primerNombre, vendida } from './piezasRespuesta.js';
import { TEMAS } from './temasCompra.js';

const VACIAS = new Set('cuenta cuentas caja cajas dias metros unidades nuevo nueva antiguo mayor menor total otra otras otro otros compras cliente tiene puede para pero como este esta esto ese esa eso producto productos venta ventas compra precio real vendio vendido cuanto cuando donde porque'.split(' '));
const palabras = (t) => sinTildes(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Abreviaturas de su Excel y de los mensajes, con la palabra que reconocen los temas. */
const ABREVIADAS = [[/\bs ?p\b/g, 'sobreprecio'], [/\b(p|pr) real\b/g, 'precio real'], [/\bp ?v\b/g, 'precio de venta'], [/\bcomi (?=[12]\b)/g, 'comision '], [/\bcomis?\b/g, 'comision'], [/\bc ?([12])\b/g, 'comision $1'], [/\b(xq|xk|pq|porq|x que)\b/g, 'por que'], [/\b(q|k)\b/g, 'que'], [/\bbv\b/g, 'boleta'], [/\b(ft|fact)\b/g, 'factura'], [/\bdcto\b/g, 'descuento'], [/\bdev\b/g, 'devolucion']];

/** Palabras de los temas que se corrigen si llegan con una letra cambiada, de más o de menos. */
const CONOCIDAS = 'comision retencion cuota sobreprecio boleta factura documento descuento descuenta compensa compensar vendedor cliente obsequio regalo provis autorizo devolucion credito tarjeta recargo promocion paquete consulta corregido anulada excluida excluyo precio producto minimo publico debajo encima revisar gerencia sobrante diferencia recibe vendio boletas'.split(' ');

/**
 * La pregunta como la leen los temas: sin tildes ni signos, con las abreviaturas completas y las erratas corregidas.
 * Una palabra que solo cambia en su final ("anulado", "precios") se deja: los temas ya la reconocen.
 */
export function normalizar(texto, propias = new Set()) {
  let t = ` ${sinTildes(texto).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  for (const [abreviada, completa] of ABREVIADAS) t = t.replace(abreviada, completa);
  return t.replace(/\p{L}{5,}/gu, (p) => (propias.has(p) || CONOCIDAS.some((c) => c.slice(0, -1) === p.slice(0, c.length - 1) || c === p) ? p
    : CONOCIDAS.find((c) => p[0] === c[0] && casiIguales(p, c)) ?? p));
}

/** Productos de la compra que nombra la pregunta. Gana el que reúne más palabras. */
function nombrados(texto, ventas) {
  const dichas = palabras(texto).filter((p) => p.length > 3 && !VACIAS.has(p));
  const puntos = ventas.map((l) => {
    const suyas = palabras(`${l.descripcion} ${l.codigoProducto}`);
    return dichas.filter((p) => suyas.some((q) => q.startsWith(p.length > 4 ? p.replace(/s$/, '') : p) || (p.length > 4 && casiIguales(p, q)))).length;
  });
  const mayor = Math.max(0, ...puntos);
  return mayor ? ventas.filter((_, i) => puntos[i] === mayor) : [];
}

const delPeriodo = new WeakMap();
/** Palabras de la pregunta que nombran un producto del periodo que no está en la compra. «Obsequio» puede estar en un nombre y ser también lo que se pregunta. */
function fueraDeLaCompra(texto, lineas) {
  if (!delPeriodo.has(lineas)) delPeriodo.set(lineas, new Set([...new Set(lineas.map((l) => l.descripcion))].flatMap(palabras)));
  const todas = delPeriodo.get(lineas);
  return palabras(texto).filter((p) => p.length > 4 && !VACIAS.has(p) && (todas.has(p) || todas.has(p.replace(/s$/, ''))) && !TEMAS.some((x) => x.id !== 'sin-dato' && x.patron.test(` ${p} `)));
}

/**
 * @returns { tipo: 'vacio'|'nada'|'respuesta', tema, grupo, respuesta, tareas, fuera }
 *   fuera      palabras que nombran productos que no están en la compra
 *   respuesta  { titulo, texto, filas: [{ id, titulo, valor, negativo, texto, dibujo }], dibujo, cifras, compras, porCubrir, nota, veredicto, pago, efecto, antecedentes, comparacion: [{ nombre, antes, despues, negativo, igual }] }
 *   tareas     pasos de la guía de uso, si se pregunta cómo hacer algo
 */
export function preguntarPorCompra(texto, { calculo, periodo, datos, linea }) {
  const compra = compraCompleta(calculo.lineas, linea);
  const t = normalizar(texto, new Set(compra.ventas.flatMap((l) => palabras(l.descripcion))));
  if (!t.trim()) return { tipo: 'vacio', tareas: [] };
  const guia = entender(texto);
  const comoHacer = /^ (como (se |puedo |hago |le |lo |la )?\w+(r|go|o) |donde |puedo |quiero |se puede )/.test(t) && !/como (se |lo |la )?(pag|calcul|cobr|vend|qued|sal|resolv|decid|compens)(o|io|i|ia|a|e|ieron|aron) |(puedo|se puede) (ya )?(aprob|acept|dar|perdon)|quiero (ver|saber) /.test(t);
  if (comoHacer && ['clara', 'duda'].includes(guia.tipo) && guia.tareas.length) return { tipo: 'nada', tareas: guia.tareas };
  const elegidos = nombrados(texto, compra.ventas);
  const fuera = elegidos.length ? [] : fueraDeLaCompra(texto, calculo.lineas);
  if (fuera.length) return { tipo: 'nada', tareas: [], fuera };
  const este = /\b(est[ea]|es[ea]) (producto|venta|articulo)\b/.test(t);
  // «Este producto» es el abierto, aunque la compra tenga varios.
  const ventas = elegidos.length ? elegidos : este ? [linea] : [linea, ...compra.ventas.filter((l) => l !== linea)];
  const producto = elegidos.length === 1 || (este && !elegidos.length) || compra.ventas.length === 1;
  const c = { calculo, periodo, datos, compra, linea: elegidos[0] ?? linea, ventas, producto, texto, t };
  const tema = TEMAS.find((x) => x.patron.test(t) && !x.excepto?.test(t) && (!x.si || x.si(c))) ?? (elegidos.length ? TEMAS.at(-1) : null);
  if (!tema) return { tipo: 'nada', tareas: guia.tipo === 'clara' ? guia.tareas : [] };
  return { tipo: 'respuesta', tema: tema.id, grupo: tema.grupo, tareas: [], respuesta: tema.responder(c) };
}

export const GRUPOS_DE_PREGUNTAS = [['resultado', 'Resultado de la compra'], ['precio', 'Precios'], ['pago', 'Comisión y pago'], ['cliente', 'Cliente y documentos'], ['decision', 'Revisión'], ['cambio', 'Efecto de un cambio']];

/** Preguntas que tienen sentido en esta compra, según lo que hay en ella, por grupo: [{ id, titulo, preguntas }]. */
export function gruposDePreguntas({ calculo, periodo, linea }) {
  const compra = compraCompleta(calculo.lineas, linea);
  const hay = (f) => compra.ventas.some(f);
  const liq = liquidacionDe(calculo, linea);
  const nombre = primerNombre(linea);
  const abierto = periodo?.estado !== 'cerrado';
  const bajo = hay((l) => vendida(l) && l.sobreprecio < 0);
  const preguntas = {
    resultado: [
      compra.falta ? `¿Por qué faltan ${soles(compra.falta)} por compensar?` : '¿Por qué queda así?',
      '¿Está bien esta compra?',
      bajo && '¿Qué se vendió bajo el precio real?',
      compra.resultado > 0 && '¿Qué pasa con el sobreprecio que sobra?',
      compra.ventas.filter(vendida).length > 2 && '¿Qué producto tiene más sobreprecio?',
    ],
    precio: [
      '¿De dónde sale el precio real?', '¿Cómo se calculó el sobreprecio?', '¿Qué lista de precios se usó?',
      hay((l) => vendida(l) && l.precioPublico && l.precioVenta > 0) && '¿Cuánto descuento tuvo el cliente?',
      `¿A cuánto se vendió ${linea.descripcion} en otras ventas?`,
      hay((l) => l.recargo > 0) && '¿Cuánto es el recargo?',
      hay((l) => l.escalon === 'BAJO_P1' && vendida(l)) && '¿Requiere aprobación de gerencia?',
    ],
    pago: [
      `¿Cuánto recibe ${nombre}?`,
      hay((l) => vendida(l) && !l.comision) ? '¿Por qué la comisión es cero?' : '¿Cómo se calculó la comisión?',
      '¿Cuánto se le retiene?',
      liq?.cuotas?.some((x) => x > 0) && '¿Cuánto le falta para la cuota?',
    ],
    cliente: [
      '¿Qué productos llevó?', compra.documentos.length > 1 && '¿Cuánto suma cada boleta?', compra.documentos.length > 1 && '¿Por qué están juntas las boletas?',
      delCliente({ calculo, compra }).length > 0 && '¿Tiene otras compras el cliente?',
      hay((l) => l.tipoDoc === 'NC') && '¿Qué se devolvió?', hay((l) => l.tipoDoc !== 'NC' && l.precioVenta === 0) && '¿Puede ser un obsequio?',
      hay((l) => l.paquete) && '¿Es parte de un paquete?', linea.formaPago && '¿Cómo se pagó?',
    ],
    decision: [
      hay((l) => faltaRevisar(l) && l.observaciones.length) && '¿Qué falta resolver?', '¿Qué se decidió antes en casos parecidos?', '¿Qué cambios se hicieron?',
      hay((l) => l.consulta) && '¿Ya respondieron la consulta?', hay((l) => l.estado === 'excluida') && '¿Por qué no cuenta un producto?',
    ],
    cambio: !abierto ? [] : [
      `¿Qué pasa si se excluye ${linea.descripcion}?`,
      compra.falta > 0 && '¿Qué pasa si no se descuenta?', bajo && '¿Qué pasa si se vendía al precio real?',
      liq?.cuotas?.length > 0 && liq.nivelCuota < liq.cuotas.length && '¿Qué pasa si llega a la cuota?',
      vendida(linea) && linea.sobreprecio < 0 && linea.precioVenta > 0 && `¿Qué pasa si el precio real es ${(linea.precioVenta / 100).toFixed(2).replace('.', ',')}?`,
      vendida(linea) && !linea.provis && linea.precioVenta === 0 && '¿Qué pasa si es una venta Provis?',
    ],
  };
  return GRUPOS_DE_PREGUNTAS.map(([id, titulo]) => ({ id, titulo, preguntas: preguntas[id].filter(Boolean) })).filter((g) => g.preguntas.length);
}

export const preguntasDeLaCompra = (contexto) => gruposDePreguntas(contexto).flatMap((g) => g.preguntas);
