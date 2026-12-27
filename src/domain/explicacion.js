// Explicación del cálculo: las mismas cifras de calculo.js, puestas como operaciones que se
// pueden comprobar con una calculadora. Aquí no se decide ningún monto: cada resultado viene de
// la venta o de la liquidación ya calculadas, y explicacion.test.js rehace todas las operaciones.

import { alcanzaPrecio, ESTADO_LINEA } from './calculo.js';
import { NIVEL_SIN_CUOTA, textoSinCuota } from './cuotas.js';
import { sumar } from './dinero.js';
import { seguimientoDelSobreprecio } from './sobreprecio.js';
import { soles } from '../lib/formato.js';

/**
 * Operación: términos que se leen de izquierda a derecha y su resultado.
 *   termino   { nombre, valor, tipo, operador?, unidad?, de? }  operador: + − × ÷ (el primero no lleva)
 *   tipo      soles (céntimos), cantidad, factor, porcentaje, dias
 *   de        id del paso del que viene el valor
 */
const t = (nombre, valor, tipo = 'soles', extra = {}) => ({ nombre, valor, tipo, ...extra });
const por = (nombre, valor, tipo, extra) => t(nombre, valor, tipo, { operador: '×', ...extra });
/** Un monto que suma o resta según su signo: se muestra sin signo, con su operador. */
const masMenos = (nombre, valor, extra) => t(nombre, Math.abs(valor), 'soles', { operador: valor < 0 ? '−' : '+', ...extra });

/** Rehace una operación, sin redondear. */
export function evaluar({ terminos }) {
  return terminos.reduce((acc, { valor, tipo, operador }) => {
    if (operador === '×') return tipo === 'porcentaje' ? (acc * valor) / 100 : acc * valor;
    if (operador === '÷') return acc / valor;
    if (operador === '−') return acc - valor;
    if (operador === '+') return acc + valor;
    return valor;
  }, 0);
}

function operacion(terminos, nombre, valor) {
  const op = { terminos, resultado: t(nombre, valor) };
  return { ...op, redondeado: Math.abs(evaluar(op) - valor) > 1e-6 };
}

const tiene = (v) => v !== null && v !== undefined;

const NOMBRE_PRECIO = { P3: 'Precio público', P2: 'Precio de tienda', P1: 'Precio mínimo', BAJO_P1: 'Precio mínimo' };

/** Comisión de la lista que corresponde al nivel de cuota, y por qué. */
function comisionQueCorresponde(l) {
  const nivel = l.nivelComision;
  if (l.copiaDe) return { nombre: 'Comisión de la venta original', texto: l.copiaDe.excluida ? 'La venta original está excluida, así que la devolución no resta comisión.' : 'Se resta la misma comisión por unidad que llevó la venta original.' };
  if (l.provis) return { nombre: 'Comisión Provis', texto: tiene(l.comisionNivel) && l.comisionNivel ? 'Es una venta Provis. Lleva su comisión completa, sin depender de la cuota ni del precio de venta.' : 'Es una venta Provis y falta saber cuánto paga. Hasta completarla, la venta suma cero.' };
  const deOrigen = l.periodoOrigen ? 'Se usa el nivel que el vendedor tenía en el periodo de la venta original. ' : '';
  if (l.sinLista && l.sinComision) return { nombre: 'Comisión', texto: 'No es un producto, así que no lleva comisión.' };
  if (l.sinComision) return { nombre: 'Comisión del producto', texto: 'Este producto no paga comisión.' };
  if (nivel === 0) return { nombre: 'Comisión del producto', texto: `${deOrigen}El vendedor no alcanzó el nivel 1 de la cuota, así que la venta no lleva comisión.` };
  if (l.paquete?.lleva === false) return { nombre: 'Comisión del paquete', texto: `Se vendió en un paquete con ${l.paquete.otras.join(' y ')}. El paquete lleva una sola comisión y se suma en otra de sus ventas.` };
  if (l.paquete?.lleva && (tiene(l.comision1) || tiene(l.comision2))) {
    return { nombre: 'Comisión del paquete', texto: `Se vendió en un paquete con ${l.paquete.otras.join(' y ')}. El paquete lleva una sola comisión y se suma en esta venta.` };
  }
  if (nivel === 1 && tiene(l.comision1)) return { nombre: 'Comisión 1', texto: `${deOrigen}Al vendedor le corresponde la Comisión 1 por su cuota.` };
  if (nivel === 1 && tiene(l.comision2)) return { nombre: 'Comisión 1', texto: `${deOrigen}Al vendedor le corresponde la Comisión 1 y este producto solo tiene Comisión 2.` };
  if (nivel === 2 && tiene(l.comision2)) return { nombre: 'Comisión 2', texto: `${deOrigen}Al vendedor le corresponde la Comisión 2 por su cuota.` };
  if (nivel === 2 && tiene(l.comision1)) return { nombre: 'Comisión 1', texto: `${deOrigen}Al vendedor le corresponde la Comisión 2, pero este producto no la tiene y se usa la Comisión 1.` };
  return { nombre: 'Comisión del producto', texto: 'Falta la comisión de este producto. Hasta completarla, la venta suma cero.' };
}

/**
 * Pasos del cálculo de una venta ya calculada: precio real, comisión por unidad, comisión y sobreprecio.
 * Cada paso: { id, titulo, texto, operaciones, resultado }
 */
export function explicarVenta(l) {
  const corr = l.correccion ?? {};
  const cantidad = por('Cantidad', l.cantidad, 'cantidad', { unidad: l.unidad });
  const pasos = [];

  // 1. Precio real
  const real = { id: 'precio-real', titulo: 'Precio real', operaciones: [], resultado: t('Precio real', l.precioReal) };
  if (tiene(corr.precioReal)) real.texto = 'Es una corrección manual de esta venta.';
  else if (l.copiaDe && l.precioReal !== null) real.texto = `Es el precio real de la venta original, la ${l.copiaDe.documento}.`;
  else if (l.sinLista) real.texto = 'No es un producto de la lista. Se toma el mismo monto del documento, así que no hay sobreprecio.';
  else if (l.precioReal === null) {
    real.texto = l.precioVenta === 0 && tiene(l.precioLista ?? l.precioPublico)
      ? 'La venta es a precio cero y no se compara con el precio de la lista.'
      : 'Falta el precio real de este producto.';
  } else {
    const nombre = NOMBRE_PRECIO[l.escalon] ?? 'Precio de lista';
    real.texto = {
      P3: 'Se vendió al precio público o por encima, así que se compara con el precio público.',
      P2: 'Se vendió por debajo del precio público, así que se compara con el precio de tienda.',
      P1: 'Se vendió por debajo del precio de tienda, así que se compara con el precio mínimo.',
      BAJO_P1: 'Se vendió por debajo del precio mínimo, así que se compara con ese precio.',
    }[l.escalon] ?? 'Es el precio de la lista.';
    // Si la lista no trae un precio más bajo, la venta por debajo se compara igual con el que hay.
    const debajo = !alcanzaPrecio(l.precioVenta, l.precioLista, 1 + l.recargo / 100);
    if (l.escalon === 'P3' && debajo) real.texto = 'Se vendió por debajo del precio público. La lista no tiene otro precio para este producto, así que se compara con ese.';
    if (l.escalon === 'P2' && debajo) real.texto = 'Se vendió por debajo del precio de tienda. La lista no tiene precio mínimo para este producto, así que se compara con el de tienda.';
    // Sin precio de tienda en la lista, quien baja del público cae directo en el mínimo.
    if (l.escalon === 'P1' && !tiene(l.precioTienda)) real.texto = 'Se vendió por debajo del precio público, así que se compara con el precio mínimo.';
    if (l.cambioDePrecio) real.texto += ' El precio cambió ese día y se usa el más bajo de los dos.';
    if (l.paquete && !l.paquete.faltan) real.texto = debajo ? 'Se vendió por debajo del precio que tiene dentro del paquete, así que se compara con ese.' : 'Es el precio que el producto tiene dentro del paquete.';
    if (l.recargo) {
      real.texto += ` Por la forma de pago, el precio de la lista sube ${String(l.recargo).replace('.', ',')} %.`;
      real.operaciones.push(operacion([t(nombre, l.precioLista), por(`Recargo de ${String(l.recargo).replace('.', ',')} %`, 1 + l.recargo / 100, 'factor')], 'Precio real', l.precioReal));
    }
  }
  pasos.push(real);

  // 2. Comisión por unidad
  const aMano = tiene(corr.comision1) || tiene(corr.comision2);
  const c = comisionQueCorresponde(aMano ? { ...l, copiaDe: null } : l);
  const unidad = { id: 'comision-unidad', titulo: 'Comisión por unidad', texto: c.texto, operaciones: [], resultado: t('Comisión por unidad', l.comisionUnidad) };
  if (aMano && corr.fija) unidad.texto = 'Es la comisión que se eligió tomar del Excel de comisiones. No depende de la cuota ni del precio de venta.';
  else if (aMano) unidad.texto += ' La comisión es una corrección manual y no se rebaja por precio.';
  if (l.rebajaEscalon > 0 && !l.copiaDe) {
    if (l.escalon === 'P2') {
      const diferencia = l.precioPublico - l.precioTienda;
      unidad.texto += ' Por ser una venta a precio de tienda, se le resta la diferencia con el precio público.';
      unidad.operaciones.push(operacion([t('Precio público', l.precioPublico), masMenos('Precio de tienda', -l.precioTienda)], 'Diferencia', diferencia));
      if (diferencia > l.rebajaEscalon) unidad.texto += ' La diferencia es mayor que la comisión, así que la comisión queda en cero.';
    } else {
      unidad.texto += l.escalon === 'P1' ? ' La venta a precio mínimo no lleva comisión.' : ' La venta por debajo del precio mínimo no lleva comisión.';
    }
    unidad.operaciones.push(operacion([t(c.nombre, l.comisionNivel), masMenos('Rebaja por precio', -l.rebajaEscalon)], 'Comisión por unidad', l.comisionUnidad));
  }
  pasos.push(unidad);

  if (l.estado === ESTADO_LINEA.EXCLUIDA) {
    pasos.push({ id: 'excluida', titulo: 'Comisión de la venta', texto: l.excluida === undefined ? 'El documento está anulado y no suma a la cuota, la comisión ni el sobreprecio.' : 'La venta está excluida y no suma comisión ni sobreprecio.', operaciones: [], resultado: t('Comisión de la venta', l.comision) });
    return pasos;
  }

  // 3. Comisión de la venta
  pasos.push({
    id: 'comision', titulo: 'Comisión de la venta', texto: l.cantidad < 0 ? 'Es una devolución. La cantidad es negativa y la comisión se resta.' : null,
    operaciones: [operacion([t('Comisión por unidad', l.comisionUnidad), cantidad], 'Comisión de la venta', l.comision)],
    resultado: t('Comisión de la venta', l.comision),
  });

  // 4. Sobreprecio: no cambia la comisión de la venta, se compensa dentro de su compra
  const sobre = { id: 'sobreprecio', titulo: 'Sobreprecio', operaciones: [], resultado: t('Sobreprecio', l.sobreprecio) };
  if (l.precioReal === null) {
    sobre.texto = l.sobreprecio === null ? 'No se puede calcular sin el precio real.' : 'A precio cero no hay sobreprecio.';
  } else {
    const diferencia = l.precioVenta - l.precioReal;
    sobre.texto = 'Se suma al de los demás productos de la misma compra. Si la compra queda en contra, la diferencia se descuenta de la comisión.';
    sobre.operaciones.push(
      operacion([t('Precio de venta', l.precioVenta), masMenos('Precio real', -l.precioReal)], 'Diferencia por unidad', diferencia),
      operacion([t('Diferencia por unidad', diferencia), cantidad], 'Sobreprecio', l.sobreprecio),
    );
  }
  pasos.push(sobre);
  return pasos;
}

/** Qué comisión corresponde en cada tramo de cuota, con el tramo del vendedor marcado. */
function tramosDeCuota({ cuotas, nivelCuota }) {
  const nombres = ['Sin comisión', 'Comisión 1', 'Comisión 2'];
  return [null, ...cuotas].map((desde, i) => ({
    nivel: i, desde, hasta: cuotas[i] ?? null, comision: nombres[i], actual: nivelCuota === i,
  }));
}

function pasoCuota(liq) {
  const { cuota, cuotas, nivelCuota, nivelAlcanzado } = liq;
  const paso = {
    id: 'cuota', titulo: 'Cuota', operaciones: [], avisos: [], ventas: liq.ventas, vigentes: liq.vigentes,
    tramos: cuotas.length ? tramosDeCuota(liq) : [],
    resultado: { nombre: 'Comisión aplicada', texto: ['Sin comisión', 'Comisión 1', 'Comisión 2'][cuotas.length ? nivelCuota : NIVEL_SIN_CUOTA] },
  };
  if (!cuotas.length) {
    paso.texto = textoSinCuota(cuota);
    return paso;
  }
  paso.texto = 'Se suman sus ventas del periodo y se comparan con su cuota. El nivel que alcanza determina la comisión de cada venta.';
  if (cuota.proporcional) {
    paso.texto += ` Trabajó ${cuota.dias} de ${cuota.diasPeriodo} días${cuota.laborables ? ' laborables' : ''}, así que ${cuota.dias ? 'su cuota baja en la misma proporción' : 'no tiene cuota que alcanzar'}.`;
    paso.operaciones = cuota.completas.map((c, i) => operacion(
      [t(`Cuota nivel ${i + 1} completa`, c), por('Días trabajados', cuota.dias, 'dias'), t('Días del periodo', cuota.diasPeriodo, 'dias', { operador: '÷' })],
      `Cuota nivel ${i + 1}`, cuotas[i]));
  }
  if (nivelCuota > nivelAlcanzado) {
    paso.avisos.push(`Por sus ventas ${nivelAlcanzado ? `alcanzó el nivel ${nivelAlcanzado}` : 'no alcanzó el nivel 1'}. El nivel ${nivelCuota} se le concedió${cuota.autorizadoPor ? ` y lo confirmó ${cuota.autorizadoPor}` : ''}.`);
  }
  return paso;
}

function pasoComisiones(liq, lineas, fila) {
  const vigentes = lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA);
  const excluidas = lineas.length - vigentes.length;
  const avisos = [];
  if (excluidas) avisos.push(excluidas === 1 ? 'Hay 1 venta excluida que no suma.' : `Hay ${excluidas} ventas excluidas que no suman.`);
  if (liq.provis?.cantidad) {
    avisos.push(`Incluye ${soles(liq.provis.ventas)} de ${liq.provis.cantidad === 1 ? '1 venta Provis, que lleva comisión' : `${liq.provis.cantidad} ventas Provis, que llevan comisión`} aunque no alcance la cuota.`);
    if (liq.provis.exceso) avisos.push(`Como no alcanzó la cuota, de la comisión Provis se pagan ${soles(liq.provis.deposito)}. Los otros ${soles(liq.provis.exceso)} no se pagan.`);
  }
  if (liq.provis?.agregado) avisos.push(`Incluye ${soles(liq.provis.agregado)} de comisión Provis escritos a mano, que no están en sus ventas marcadas.`);
  if (liq.porRevisar) avisos.push(liq.porRevisar === 1 ? 'Queda 1 venta con observación por resolver. El monto puede cambiar.' : `Quedan ${liq.porRevisar} ventas con observación por resolver. El monto puede cambiar.`);
  const ajuste = (liq.provis?.agregado ?? 0) - (liq.provis?.exceso ?? 0);
  return {
    id: 'comisiones', titulo: 'Comisiones', avisos, provisional: null,
    // Solo hace falta otra cuenta si la comisión Provis no coincide con la de las ventas marcadas.
    operaciones: ajuste ? [operacion([t('Suma de las ventas', fila.monto - ajuste), masMenos(ajuste > 0 ? 'Comisión Provis escrita a mano' : 'Comisión Provis que no se paga', ajuste)], fila.nombre, fila.monto)] : [],
    texto: 'En cada venta se multiplica la comisión por unidad por la cantidad. Después se suman todas.',
    // De la que más pesa a la que menos, para que las primeras expliquen casi todo el monto.
    ventas: [...vigentes].sort((a, b) => Math.abs(b.comision) - Math.abs(a.comision)),
    resultado: t(fila.nombre, fila.monto),
  };
}

function pasoSobreprecio(liq, lineas, fila) {
  const montos = lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA).map((l) => l.sobreprecio);
  const sinDato = montos.filter((m) => m === null).length;
  const seguimiento = seguimientoDelSobreprecio(lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA));
  return {
    id: 'sobreprecio', titulo: 'Sobreprecio',
    texto: fila.elegido ? `El saldo de sobreprecio de sus ventas es ${soles(liq.sobreprecio)}. Se eligió lo que descuenta el Excel de comisiones: ${soles(Math.abs(fila.monto))}.` : `En cada venta, el sobreprecio es la diferencia entre el precio de venta y el precio real, por la cantidad. ${liq.sinCompensar === undefined
      ? `Las ventas por encima del precio real compensan las ventas por debajo. ${liq.sobreprecio < 0 ? 'El saldo es negativo, así que se descuenta.' : 'El saldo no es negativo, así que no se descuenta ni se paga.'}`
      : `Se compensa dentro de cada compra: lo que un cliente llevó en un día. ${liq.sinCompensar ? 'Se descuenta lo que las compras no compensaron.' : seguimiento.asumido ? 'No queda nada por descontar.' : 'Todas las compras se compensaron, así que no se descuenta nada.'}${seguimiento.asumido ? ` La empresa asume ${soles(seguimiento.asumido)} por ajustes con motivo.` : ''} Lo que sobra no se paga.`}`,
    seguimiento,
    operaciones: [operacion([
      t('Por encima del precio real', sumar(montos.filter((m) => m > 0))),
      t('Por debajo del precio real', Math.abs(sumar(montos.filter((m) => m < 0))), 'soles', { operador: '−' }),
    ], 'Saldo de sobreprecio', liq.sobreprecio)],
    avisos: sinDato ? [sinDato === 1 ? '1 venta sin precio real no entra en esta suma.' : `${sinDato} ventas sin precio real no entran en esta suma.`] : [],
    provisional: null,
    resultado: t('Se descuenta', Math.abs(fila.monto)),
  };
}

function pasoPorcentaje(fila, de, nombreBase, porConfirmar) {
  // Con una base negativa el porcentaje cambia de signo y termina sumando.
  const monto = Math.abs(fila.monto) * Math.sign(fila.base || 1);
  const { descontado = 0 } = fila;
  const calculada = operacion([t(descontado ? 'Monto con retención' : nombreBase, fila.base, 'soles', descontado ? {} : { de }), por('Porcentaje', fila.porcentaje, 'porcentaje')], fila.nombre, monto);
  return {
    id: fila.codigo, titulo: fila.nombre, avisos: [],
    texto: fila.base < 0
      ? `Se calcula sobre el ${nombreBase.toLowerCase()}. Como es negativo, el resultado reduce lo que debe el vendedor.`
      : descontado ? `Al ${nombreBase.toLowerCase()} se le resta primero el sobreprecio sin compensar. La retención se calcula sobre lo que queda.`
        : `Se calcula sobre el ${nombreBase.toLowerCase()} y se separa del pago.`,
    operaciones: descontado
      ? [operacion([t(nombreBase, fila.base + descontado, 'soles', { de }), masMenos('Sobreprecio sin compensar', -descontado)], 'Monto con retención', fila.base), calculada]
      : [calculada],
    provisional: porConfirmar && fila.base < 0 ? 'Falta confirmar si se retiene cuando el subtotal es negativo.' : null,
    resultado: t(fila.nombre, monto),
  };
}

/**
 * Todos los pasos de la liquidación de un vendedor, de sus ventas al total a pagar. Sigue el orden de
 * los conceptos configurados: cada subtotal y el total cierran la cuenta de los conceptos anteriores.
 * Cada paso: { id, titulo, texto, operaciones, avisos, provisional, resultado, sinMonto?, tramos?, ventas?, destinos }
 */
export function explicarCalculo(liq, lineas, { porConfirmar = false } = {}) {
  const pasos = [pasoCuota(liq)];
  let inicio = null; // de dónde parte la cuenta en curso: las comisiones o el último subtotal
  let cuenta = [];
  let sinMonto = [];
  let avisos = [];

  for (const f of liq.filas) {
    if (f.tipo === 'comisiones') {
      const paso = pasoComisiones(liq, lineas, f);
      pasos.push(paso);
      inicio = t(f.nombre, f.monto, 'soles', { de: paso.id });
    } else if (f.tipo === 'subtotal' || f.tipo === 'total') {
      const terminos = [inicio, ...cuenta].filter(Boolean);
      const paso = {
        id: f.codigo, titulo: f.nombre, avisos, sinMonto,
        texto: f.tipo === 'total' ? (f.monto < 0 ? 'Los descuentos superan a las comisiones, así que el total es negativo.' : 'Es el monto que recibe el vendedor.') : 'Es la base de la retención.',
        operaciones: cuenta.length ? [operacion(terminos, f.nombre, f.monto)] : [],
        provisional: f.tipo === 'total' && porConfirmar ? 'El total es provisional hasta que se confirmen las reglas.' : null,
        resultado: t(f.nombre, f.monto), final: f.tipo === 'total', parte: inicio,
      };
      if (!cuenta.length && inicio) paso.texto = `No hay montos que sumar ni restar, así que es igual a ${inicio.nombre.toLowerCase()}. ${paso.texto}`;
      pasos.push(paso);
      inicio = t(f.nombre, f.monto, 'soles', { de: f.codigo });
      cuenta = []; sinMonto = []; avisos = [];
    } else {
      let de;
      if (f.tipo === 'porcentaje') {
        const paso = pasoPorcentaje(f, inicio?.de, inicio?.nombre ?? 'Subtotal', porConfirmar);
        pasos.push(paso);
        de = paso.id;
      } else if (f.tipo === 'sobreprecio') {
        const paso = pasoSobreprecio(liq, lineas, f);
        pasos.push(paso);
        de = paso.id;
      }
      if (f.monto) cuenta.push(masMenos(f.nombre, f.monto, { de }));
      else sinMonto.push(f.nombre);
      if (f.maximo && f.ingresado > f.maximo) avisos.push({ concepto: f.nombre, ingresado: f.ingresado, maximo: f.maximo });
    }
  }

  // A qué pasos llega cada resultado, para las flechas.
  const usa = (p, id) => p.parte?.de === id || p.operaciones.some((o) => o.terminos.some((x) => x.de === id));
  return pasos.map((p, i) => ({
    ...p, numero: i + 1,
    destinos: p.id === 'cuota' ? [2] : pasos.flatMap((q, j) => (usa(q, p.id) ? [j + 1] : [])),
  }));
}
