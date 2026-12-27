// Cálculo de cada línea de venta y de la liquidación de cada vendedor.
// Funciones puras: reciben datos y devuelven resultados, sin tocar el estado.

import { porCantidad, porcentaje, redondear, sumar } from './dinero.js';
import { OBS } from './observaciones.js';
import { fechaEnPeriodo } from './periodo.js';
import { preciosEnFecha, productosDelPeriodo } from './listasPrecios.js';
import { calculoCongelado } from './cierre.js';
import { enConsulta } from './consultas.js';
import { cuotaDelVendedor, NIVEL_SIN_CUOTA } from './cuotas.js';
import { comprasDelPeriodo, faltaPorCompensar, porCompra } from './compras.js';
import { ventasEnPaquete } from './paquetes.js';
import { clientesPorConfirmar, esClientePropio } from './clientes.js';
import { comisionSegunNivel, CONCEPTO_PROVIS, recargoDe } from './reglas.js';
import { esProducto } from './sieerp.js';

export const ESTADO_LINEA = Object.freeze({
  CALCULADA: 'calculada',
  POR_REVISAR: 'por-revisar',
  CORREGIDA: 'corregida',
  EXCLUIDA: 'excluida',
});

/**
 * Se revisan todas las ventas, tengan o no una observación. Falta hacerlo si la venta espera una decisión o si se
 * calculó sin observaciones y nadie la confirmó. Para cerrar el periodo solo se exige lo primero.
 */
export const faltaRevisar = (l) => l.estado === ESTADO_LINEA.POR_REVISAR || (l.estado === ESTADO_LINEA.CALCULADA && !l.revisada);

const tieneValor = (v) => v !== null && v !== undefined;

/** Un producto que se entrega sin costo puede figurar en SIEERP a S/ 0,01 y no a cero. */
const COSTO_SIMBOLICO = 5;

/**
 * ¿El precio de venta llega al precio de la lista con su recargo? El precio con recargo puede terminar en medio
 * céntimo (27,50 × 1,05 = 28,875): vender a 28,87 o a 28,88 es vender a ese precio.
 */
export const alcanzaPrecio = (precioVenta, precio, factor = 1) => precioVenta >= precio * factor - 0.5 - 1e-6;

/**
 * Escalón de la lista de logística en que se vendió (precios ya con el recargo de la forma de pago):
 *   P3  precio público: comisión completa
 *   P2  precio de tienda: la comisión baja en la diferencia entre P3 y P2 (si era 2 y P2 está 1 sol abajo, queda 1)
 *   P1  contado al por mayor, el mínimo: sin comisión, pero la venta cuenta para la cuota
 *   BAJO_P1  por debajo del mínimo: solo con aprobación de gerencia, sin comisión
 * Sin precio de venta (obsequio, Provis) o sin precio público en la lista, no hay escalón.
 */
export function escalonDePrecio(precioVenta, { p1 = null, p2 = null, p3 = null }, factor = 1) {
  if (!tieneValor(p3) || !(precioVenta > 0)) return null;
  const llegaA = (x) => alcanzaPrecio(precioVenta, x, factor);
  if (llegaA(p3)) return 'P3';
  if (tieneValor(p2) && llegaA(p2)) return 'P2';
  if (tieneValor(p1) && llegaA(p1)) return 'P1';
  if (tieneValor(p1)) return 'BAJO_P1';
  return tieneValor(p2) ? 'P2' : 'P3';
}

/** Un documento anulado no cuenta, salvo que la persona lo incluya. Las demás ventas cuentan salvo que las excluya. */
export const estaAnulada = (linea) => Boolean(linea.estadoSieerp && linea.estadoSieerp.toLowerCase() !== 'ok');
export const estaExcluida = (linea) => linea.excluida ?? estaAnulada(linea);

/**
 * Precios de un producto para una venta. El día en que empieza una lista no se sabe si la venta fue antes o
 * después del cambio: se toma el precio público más bajo de los dos. cambioDePrecio solo viene si eso
 * influye, es decir, si la venta no llega al precio más alto.
 */
export function preciosDeLaVenta(producto, linea, factor = 1) {
  const actual = preciosEnFecha(producto, linea.fecha);
  if (actual?.vigencia?.desde !== linea.fecha) return { producto: actual };
  const previo = preciosEnFecha({ ...producto, vigencias: producto.vigencias.filter((v) => v.desde < linea.fecha) }, linea.fecha);
  const [antes, despues] = [previo.precioBase, actual.precioBase];
  if (!tieneValor(antes) || !tieneValor(despues) || antes === despues) return { producto: actual };
  const influye = linea.precioVenta > 0 && !alcanzaPrecio(linea.precioVenta, Math.max(antes, despues), factor);
  return { producto: antes < despues ? previo : actual, ...(influye ? { cambioDePrecio: { antes, despues } } : {}) };
}

/** Precios de un producto por escalón: P3 es el precio base, P2 el de tienda y P1 el mínimo. */
export const preciosDe = (producto) => ({
  p3: producto?.precioBase ?? null,
  p2: producto?.precioTienda ?? null,
  p1: producto?.precioMinimo ?? null,
});

/** Lo que se descuenta de la comisión por unidad según el escalón en que se vendió. */
export function rebajaDeEscalon(comision, escalon, { p2, p3 }) {
  if (escalon === 'P2') return Math.min(comision, Math.max(0, p3 - p2));
  return escalon === 'P1' || escalon === 'BAJO_P1' ? comision : 0;
}

/**
 * Motivos que ya reabren la venta por sí mismos, hasta que se decide sobre ellos. Excluir después otra venta del
 * mismo cliente tampoco cambia una ya revisada.
 */
const SE_DECIDEN_APARTE = [OBS.CLIENTE_EXCLUIDO, OBS.CAMBIO_TRAS_REVISION, OBS.EN_CONSULTA, OBS.CAMBIO_EN_SIEERP, OBS.AUSENTE_EN_ARCHIVO, OBS.VERSIONES];

/** Lo que se tuvo a la vista al decidir sobre una venta. La comisión Provis se compara aparte: no sale de la 1 ni la 2. */
export const loRevisado = (l) => ({
  motivos: l.observaciones.filter((o) => !SE_DECIDEN_APARTE.includes(o)),
  precioReal: l.precioReal, comision1: l.comision1, comision2: l.comision2, comisionProvis: l.provis ? l.comisionNivel : null,
});

/** ¿Cambió lo que se revisó o corrigió? Un motivo que ya no está no pide mirar la venta otra vez. */
function cambioTrasRevision({ revision, revisada, correccion }, ahora) {
  if (!revision || !(revisada || Object.values(correccion ?? {}).some(tieneValor))) return false;
  return ahora.motivos.some((o) => !revision.motivos.includes(o))
    || ['precioReal', 'comision1', 'comision2', 'comisionProvis'].some((c) => (revision[c] ?? null) !== (ahora[c] ?? null));
}

/**
 * @param linea    línea de venta leída de SIEERP, con correccion/excluida/revisada opcionales
 * @param contexto { periodo, config, productos: Map, vendedores: Map, nivel }
 *                 nivel: nivel de cuota con que se paga la comisión de esta venta (0, 1 o 2)
 *                 paquetes: ventas que forman parte de un paquete (paquetes.js)
 *                 clientes: clientes con ventas excluidas por los que hay que preguntar (clientes.js)
 *                 original: en una nota de crédito, la venta que se devuelve, ya calculada
 *                 devolucion: { vendida, devuelta } si con ella se devolvió más de lo que se vendió
 */
export function calcularLinea(linea, { periodo, config, productos, vendedores, nivel = 2, original = null, paquetes = null, devolucion = null, clientes = null }) {
  // Una pregunta abierta, un cambio posterior a la revisión o faltar en el último archivo o tener otra versión piden mirar la venta otra vez, aunque ya estuviera resuelta.
  const reabierta = [enConsulta(linea) && OBS.EN_CONSULTA, linea.cambio?.porConfirmar && OBS.CAMBIO_EN_SIEERP, linea.falta?.porConfirmar && OBS.AUSENTE_EN_ARCHIVO, linea.version?.porConfirmar && OBS.VERSIONES].filter(Boolean);
  const obs = [...reabierta];
  // Un anticipo o una nota no son productos: no tienen precio de lista, comisión ni sobreprecio.
  const sinLista = !esProducto(linea.codigoProducto);
  // El precio de lista sube con la tarjeta o el crédito Cálidda; al contado o con depósito queda igual.
  const recargo = original ? original.recargo : recargoDe(linea.formaPago, config.recargos);
  const factor = 1 + recargo / 100;
  const { producto, cambioDePrecio } = sinLista ? {} : preciosDeLaVenta(productos.get(linea.codigoProducto), linea, factor);
  const corr = linea.correccion ?? {};
  const enPaquete = original ? null : paquetes?.get(linea.id) ?? null;
  // En un paquete completo valen su precio y su comisión, que va en una sola de sus ventas.
  const paquete = enPaquete?.faltan ? null : enPaquete;
  // Una venta Provis lleva su comisión completa, sin depender de la cuota ni del precio.
  const provis = original ? Boolean(original.provis) : Boolean(linea.provis);

  if (periodo && !fechaEnPeriodo(linea.fecha, periodo)) obs.push(OBS.FUERA_DE_PERIODO);
  const vendedor = vendedores.get(linea.codigoVendedor);
  if (!vendedor) obs.push(OBS.VENDEDOR_DESCONOCIDO);
  else if (vendedor.fechaSalida && linea.fecha > vendedor.fechaSalida) obs.push(OBS.POSTERIOR_A_SALIDA);
  else if (vendedor.fechaIngreso && linea.fecha < vendedor.fechaIngreso) obs.push(OBS.ANTERIOR_A_INGRESO);
  if (!producto && !sinLista && !original) obs.push(OBS.PRODUCTO_DESCONOCIDO);
  if (linea.tipoDoc === 'NC') obs.push(OBS.NOTA_DE_CREDITO);
  if (devolucion) obs.push(OBS.DEVOLUCION_EXCEDIDA);
  if (estaAnulada(linea)) obs.push(OBS.ANULADA);
  // La venta sigue contando hasta que la persona responda si las de este cliente cuentan.
  const clienteExcluido = linea.tipoDoc !== 'NC' && !estaExcluida(linea) && esClientePropio(linea) ? clientes?.get(linea.codigoCliente) ?? null : null;
  if (clienteExcluido) obs.push(OBS.CLIENTE_EXCLUIDO);
  if (linea.precioVenta === 0 && !sinLista && !provis && paquete?.precioBase !== 0) obs.push(OBS.PRECIO_CERO);
  if (enPaquete?.faltan || paquete?.sobra) obs.push(OBS.PAQUETE_INCOMPLETO);

  if (cambioDePrecio && linea.tipoDoc !== 'NC' && !paquete) obs.push(OBS.CAMBIO_DE_PRECIO);

  // Una devolución usa los datos de la venta original: así resta lo mismo que se pagó.
  const precios = original ? { p1: original.precioMinimo, p2: original.precioTienda, p3: original.precioPublico } : preciosDe(paquete ?? producto);
  const escalon = original ? original.escalon : escalonDePrecio(linea.precioVenta, precios, factor);
  const precioLista = escalon === 'P2' ? precios.p2 : escalon === 'P1' || escalon === 'BAJO_P1' ? precios.p1 : precios.p3;

  // A precio cero (Provis, obsequio) no hay sobreprecio, salvo que se indique el precio real:
  // así se registra un obsequio que cubre el sobreprecio de la compra.
  const sinPrecioVenta = linea.precioVenta === 0 || (provis && linea.precioVenta > 0 && linea.precioVenta <= COSTO_SIMBOLICO);
  let precioReal = null;
  if (tieneValor(corr.precioReal)) precioReal = corr.precioReal;
  else if (original) precioReal = original.precioReal;
  else if (sinLista && !sinPrecioVenta) precioReal = linea.precioVenta;
  else if (tieneValor(precioLista) && !sinPrecioVenta) precioReal = redondear(precioLista * factor);
  if ((producto || original) && precioReal === null && !sinPrecioVenta) obs.push(OBS.SIN_PRECIO_REAL);

  const corregidaComision = tieneValor(corr.comision1) || tieneValor(corr.comision2);
  const comisiones = original ?? (paquete && !paquete.lleva ? { comision1: 0, comision2: 0 } : paquete ?? producto);
  const comision1 = tieneValor(corr.comision1) ? corr.comision1 : comisiones?.comision1 ?? null;
  const comision2 = tieneValor(corr.comision2) ? corr.comision2 : comisiones?.comision2 ?? null;
  const comisionProvis = !provis ? null : [corr.comision1, corr.comision2, ...(original ? [original.comisionNivel] : [producto?.comisionProvis, comision1, comision2])].find(tieneValor) ?? null;
  const sinComision = !provis && !paquete && (original ? original.sinComision : Boolean(producto?.sinComision));
  // Marcarla como Provis no la da por resuelta si todavía no se sabe cuánto paga.
  const faltaProvis = provis && comisionProvis === null;
  if (faltaProvis || (!provis && (producto || original) && !sinComision && comision1 === null && comision2 === null)) obs.push(OBS.SIN_COMISION_CONFIGURADA);

  // En la lista sacada del Excel, un producto por confirmar pudo venderse solo con el nivel 2: no se sabe si
  // tiene Comisión 1. En una lista de logística, un producto con solo Comisión 2 no paga nada en el nivel 1.
  if (!original && !provis && !paquete && producto?.porConfirmar && !producto.sinComision && nivel === 1 && comision1 === null && comision2 !== null) obs.push(OBS.SIN_COMISION_1);

  if (escalon === 'BAJO_P1') obs.push(OBS.BAJO_PRECIO_MINIMO);

  const sobreprecio = precioReal === null ? (sinPrecioVenta ? 0 : null) : porCantidad(linea.precioVenta - precioReal, linea.cantidad);
  const llegaAlReal = tieneValor(corr.precioReal) || !tieneValor(precioLista) ? linea.precioVenta >= precioReal : alcanzaPrecio(linea.precioVenta, precioLista, factor);
  if (sobreprecio !== null && sobreprecio < 0 && !llegaAlReal && linea.tipoDoc !== 'NC' && !sinPrecioVenta && escalon !== 'BAJO_P1') {
    obs.push(OBS.SOBREPRECIO_NEGATIVO);
  }

  // Comisión por unidad: la del nivel de cuota y, si no se corrigió a mano, rebajada según el escalón.
  const copiaComision = original && !corregidaComision;
  // La comisión que se eligió tomar del Excel (eleccionExcel.js) es la que paga la venta, también sin alcanzar la cuota.
  const nivelUsado = Math.max(original ? original.nivelComision : nivel, corr.fija && corregidaComision ? 1 : 0);
  const segunNivel = provis ? comisionProvis ?? 0 : copiaComision ? original.comisionNivel : sinComision && !corregidaComision ? 0 : comisionSegunNivel(comision1, comision2, nivelUsado);
  const rebaja = copiaComision ? original.rebajaEscalon : corregidaComision || provis ? 0 : rebajaDeEscalon(segunNivel, escalon, precios);
  // Si la venta original se excluyó, no se pagó nada por ella y la devolución tampoco resta.
  const sinPago = original?.estado === ESTADO_LINEA.EXCLUIDA;
  const comisionUnidad = copiaComision ? (sinPago ? 0 : original.comisionUnidad) : segunNivel - rebaja;

  const excluida = Boolean(estaExcluida(linea));
  const comision = excluida ? 0 : porCantidad(comisionUnidad, linea.cantidad) + 0; // + 0: una devolución sin comisión da 0, no -0

  const ignoradas = new Set(config.observacionesIgnoradas ?? []);
  const observaciones = obs.filter((o) => !ignoradas.has(o));
  const corregida = Object.values(corr).some(tieneValor);
  const cambio = !excluida && cambioTrasRevision(linea, loRevisado({ observaciones, precioReal, comision1, comision2, provis, comisionNivel: segunNivel }));
  if (cambio) observaciones.unshift(OBS.CAMBIO_TRAS_REVISION);

  let estado = ESTADO_LINEA.CALCULADA;
  if (excluida) estado = ESTADO_LINEA.EXCLUIDA;
  else if (reabierta.length || faltaProvis || cambio) estado = ESTADO_LINEA.POR_REVISAR;
  else if (corregida) estado = ESTADO_LINEA.CORREGIDA;
  else if (observaciones.length && !linea.revisada) estado = ESTADO_LINEA.POR_REVISAR;

  return {
    ...linea,
    precioReal,
    precioMinimo: precios.p1,
    // Lo que usa la explicación del cálculo (explicacion.js): precios de la lista y comisión antes de la rebaja.
    precioPublico: precios.p3,
    precioTienda: precios.p2,
    precioLista,
    comisionNivel: segunNivel,
    sinLista,
    sinComision: (sinLista || sinComision) && !corregidaComision && !provis,
    provis,
    escalon,
    recargo,
    // Lista de precios que rige para la fecha de la venta (null: la del inicio del periodo).
    listaPrecio: producto?.vigencia ?? null,
    comision1,
    comision2,
    nivelComision: nivelUsado,
    comisionUnidad,
    rebajaEscalon: rebaja,
    comision,
    sobreprecio: excluida || (sinPago && !tieneValor(corr.precioReal)) ? 0 : sobreprecio,
    ...(original ? { copiaDe: { documento: `${original.serie}-${original.numero}`, fecha: original.fecha, excluida: sinPago } } : {}),
    ...(cambioDePrecio && !paquete ? { cambioDePrecio } : {}),
    ...(enPaquete ? { paquete: enPaquete } : {}),
    ...(clienteExcluido ? { clienteExcluido } : {}),
    ...(devolucion ? { devolucion } : {}),
    observaciones,
    estado,
  };
}

/**
 * Nivel de cuota alcanzado: 0 (ninguno), 1 o 2. Una cuota en cero no se alcanza: es la de quien no
 * trabajó ningún día del periodo.
 */
export function nivelDeCuota(ventas, cuotas = []) {
  let nivel = 0;
  cuotas.forEach((c, i) => { if (c > 0 && ventas >= c) nivel = i + 1; });
  return nivel;
}

/**
 * Comisión Provis de un vendedor. Se deposita en su tarjeta, hasta el máximo, sin retención y aunque no llegue
 * a la cuota. Por encima del máximo, con la cuota alcanzada, sigue la regla de las demás comisiones.
 * @returns {{ ventas: suma de las ventas Provis, cantidad, deposito, manual: si el monto se escribió a mano, exceso: lo que no se paga,
 *   agregado: lo escrito a mano que no está en las comisiones de sus ventas y se suma para poder depositarlo }}
 */
function provisDe({ vigentes, conceptos, montos, bajoCuota }) {
  const comisiones = sumar(vigentes.map((l) => l.comision));
  const suyas = vigentes.filter((l) => l.provis);
  const ventas = Math.max(0, sumar(suyas.map((l) => l.comision)));
  const concepto = conceptos.find((c) => c.codigo === CONCEPTO_PROVIS);
  if (!concepto) return { ventas, cantidad: suyas.length, deposito: 0, manual: false, exceso: 0, agregado: 0 };
  const manual = tieneValor(montos[CONCEPTO_PROVIS]);
  const deposito = Math.min(manual ? montos[CONCEPTO_PROVIS] : ventas, concepto.maximo ?? Infinity);
  return {
    ventas, cantidad: suyas.length, deposito, manual, exceso: bajoCuota ? Math.max(0, ventas - deposito) : 0,
    // Con la cuota alcanzada, las ventas sin marcar ya sumaron su comisión: el depósito sale de ahí.
    agregado: manual ? Math.max(0, deposito - (bajoCuota ? ventas : Math.max(0, comisiones))) : 0,
  };
}

/**
 * Liquidación de un vendedor: lista de conceptos con nombre, no un solo número.
 * @param lineas   líneas ya calculadas del vendedor
 * @param cuotas   cuotas que se le exigen (ya proporcionales a sus días trabajados)
 * @param cuota    detalle de cuotaDelVendedor: días, cuotas completas y nivel concedido
 * @param montos   { [codigoConcepto]: céntimos } ingresados para este vendedor. En «Sobreprecio sin compensar», lo que
 *                 se eligió descontar en lugar de lo que sus compras no compensan: 0 si no se descuenta
 * @param retencion porcentaje propio de este vendedor, o null si lleva el del periodo
 */
export function calcularLiquidacion({ lineas, conceptos: delPeriodo, cuotas = [], cuota = null, montos = {}, retencion = null }) {
  const conceptos = tieneValor(retencion) ? delPeriodo.map((c) => (c.tipo === 'porcentaje' ? { ...c, porcentaje: retencion } : c)) : delPeriodo;
  const vigentes = lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA);
  const ventas = sumar(vigentes.map((l) => l.total));
  const nivelAlcanzado = nivelDeCuota(ventas, cuotas);
  const nivelCuota = Math.max(nivelAlcanzado, cuota?.nivelConcedido ?? 0);
  const provis = provisDe({ vigentes, conceptos, montos, bajoCuota: cuotas.length > 0 && nivelCuota === 0 });
  // Sin alcanzar la cuota solo se paga lo que va a la tarjeta Provis: el exceso no pasa al resto del pago.
  const comisiones = sumar(vigentes.map((l) => l.comision)) - provis.exceso + provis.agregado;
  const sobreprecio = sumar(vigentes.map((l) => l.sobreprecio));
  // El sobreprecio de un cliente no cubre lo vendido por debajo a otro: se compensa dentro de cada compra (compras.js).
  const sinCompensar = sumar([...porCompra(vigentes, (l) => l.compra).values()].map(faltaPorCompensar));

  // Lo que no se compensó se resta de la comisión antes de retener: no se retiene un monto que se va a descontar. Si
  // se eligió el descuento del Excel de comisiones, la cuenta sigue el orden del Excel y se retiene todo el subtotal.
  const porDescontar = conceptos.some((c) => c.tipo === 'sobreprecio' && !tieneValor(montos[c.codigo])) ? sinCompensar : 0;

  let acumulado = 0;
  let base = 0;
  const filas = conceptos.map((c) => {
    let monto = 0;
    // De dónde sale el monto, para poder explicarlo: lo ingresado antes del tope o la base del porcentaje.
    const ingresado = c.codigo === CONCEPTO_PROVIS ? montos[c.codigo] ?? provis.ventas : montos[c.codigo] ?? c.predeterminado ?? 0;
    const descontado = c.tipo === 'porcentaje' ? Math.min(Math.max(0, base), porDescontar) : 0;
    const origen = c.tipo === 'monto' ? { ingresado } : c.tipo === 'porcentaje' ? { base: base - descontado, ...(descontado ? { descontado } : {}) } : {};
    if (c.tipo === 'comisiones') monto = comisiones;
    else if (c.tipo === 'monto') {
      monto = (tieneValor(c.maximo) ? Math.min(ingresado, c.maximo) : ingresado) * (c.signo ?? 1);
    } else if (c.tipo === 'sobreprecio') monto = tieneValor(montos[c.codigo]) ? -montos[c.codigo] + 0 : -sinCompensar + 0;
    else if (c.tipo === 'porcentaje') monto = (c.signo ?? 1) * porcentaje(base - descontado, c.porcentaje) + 0;

    if (c.tipo === 'subtotal') { base = acumulado; monto = acumulado; }
    else if (c.tipo === 'total') monto = acumulado;
    else acumulado += monto;

    if (c.tipo === 'comisiones') base = acumulado;
    return { codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, porcentaje: c.porcentaje, maximo: c.maximo, monto, ...origen, ...(c.tipo === 'sobreprecio' && tieneValor(montos[c.codigo]) ? { elegido: true } : {}), ...(c.tipo === 'comisiones' && provis.exceso ? { exceso: provis.exceso } : {}), ...(c.tipo === 'comisiones' && provis.agregado ? { agregado: provis.agregado } : {}) };
  });

  return {
    ventas,
    comisiones,
    sobreprecio,
    sinCompensar,
    provis,
    // El nivel que cuenta es el mayor entre el alcanzado y el concedido por consideración.
    nivelAlcanzado,
    nivelCuota,
    avanceCuota: cuotas[0] ? ventas / cuotas[0] : null,
    cuotas,
    cuota: cuota ?? { cuotas, completas: cuotas, proporcional: false, nivelConcedido: null },
    filas,
    totalAPagar: acumulado,
    lineas: lineas.length,
    vigentes: vigentes.length,
    porRevisar: lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length,
  };
}

const claveDoc = (tipo, serie, numero) => `${tipo ?? ''}|${serie ?? ''}|${numero ?? ''}`;
const ventasDe = (lineas) => sumar(lineas.filter((l) => !estaExcluida(l)).map((l) => l.total));

/** Ventas de cada vendedor en un periodo, sin las excluidas. */
function ventasPorVendedor(lineas) {
  const m = new Map();
  for (const l of lineas) if (!estaExcluida(l)) m.set(l.codigoVendedor, (m.get(l.codigoVendedor) ?? 0) + (l.total ?? 0));
  return m;
}

/**
 * Nivel de cuota con que se paga la comisión de un vendedor en un periodo: el mayor entre el
 * alcanzado y el concedido. Sin cuota, o mientras falte registrarla, se paga la Comisión 1.
 */
function nivelDeComision(periodo, codigo, vendedor, ventas) {
  const cuota = cuotaDelVendedor(periodo, codigo, vendedor);
  if (!cuota.cuotas.length) return { cuota, nivel: NIVEL_SIN_CUOTA };
  return { cuota, nivel: Math.max(nivelDeCuota(ventas, cuota.cuotas), cuota.nivelConcedido ?? 0) };
}

// Las ventas no se modifican en su lugar: mientras la lista sea la misma, sus documentos también.
const documentos = new WeakMap();
function documentosDe(lineas) {
  if (!documentos.has(lineas)) {
    const m = new Map();
    for (const l of lineas) {
      const k = claveDoc(l.tipoDoc, l.serie, l.numero);
      if (m.has(k)) m.get(k).push(l); else m.set(k, [l]);
    }
    documentos.set(lineas, m);
  }
  return documentos.get(lineas);
}

const congelados = new WeakMap();
/** Las ventas de un periodo cerrado tal como se pagaron, por identificador, o null. */
function pagadasDe(periodo) {
  if (!congelados.has(periodo)) {
    const c = calculoCongelado(periodo);
    congelados.set(periodo, c && new Map(c.lineas.map((l) => [l.id, l])));
  }
  return congelados.get(periodo);
}

function contextoDe(datos, periodo, vendedores) {
  const productos = new Map(productosDelPeriodo(datos, periodo).map((p) => [p.codigo, p]));
  return { periodo, config: periodo.config, vendedores, productos, paquetes: ventasEnPaquete(periodo, productos) };
}

/**
 * Para las notas de crédito: la venta que se devuelve, ya calculada con su lista, su recargo y su nivel, del mismo
 * periodo o de otro. Si el documento está pero no trae ese producto, solo se conoce el nivel de su periodo.
 * @returns (linea) => { periodo: id o null si es el mismo, nivel, original } | null
 */
function origenDeNotasDeCredito(datos, ctxActual, nivelActual) {
  const { periodo, vendedores } = ctxActual;
  // Primero este periodo y después de la última a la primera: si un documento se repite, vale el más reciente.
  const candidatos = [periodo, ...(datos.periodos ?? []).filter((p) => p.id !== periodo.id).reverse()];
  const niveles = new Map();
  const contextos = new Map([[periodo, ctxActual]]);
  const nivelEn = (origen, codigo) => {
    if (origen === periodo) return nivelActual(codigo);
    const clave = `${origen.id}|${codigo}`;
    if (!niveles.has(clave)) {
      // Un periodo cerrado conserva el nivel con que se pagó.
      const pagada = origen.estado === 'cerrado' && origen.cierre?.resultado.liquidaciones.find((l) => l.codigoVendedor === codigo);
      niveles.set(clave, pagada ? (pagada.cuotas.length ? pagada.nivelCuota : 1)
        : nivelDeComision(origen, codigo, vendedores.get(codigo), ventasDe(origen.lineas.filter((l) => l.codigoVendedor === codigo))).nivel);
    }
    return niveles.get(clave);
  };
  return (linea) => {
    if (linea.tipoDoc !== 'NC' || !linea.refNumero) return null;
    const doc = claveDoc(linea.refTipoDoc, linea.refSerie, linea.refNumero);
    const origen = candidatos.find((p) => documentosDe(p.lineas ?? []).has(doc));
    if (!origen) return null;
    // Un producto puede repetirse en el documento a precios distintos: se prefiere el del mismo precio.
    const suyas = documentosDe(origen.lineas).get(doc).filter((l) => l.tipoDoc !== 'NC' && l.codigoProducto === linea.codigoProducto);
    const venta = suyas.find((l) => l.precioVenta === linea.precioVenta) ?? suyas[0];
    let original = null;
    if (venta && esProducto(venta.codigoProducto)) {
      if (!contextos.has(origen)) contextos.set(origen, contextoDe(datos, origen, vendedores));
      original = pagadasDe(origen)?.get(venta.id) ?? calcularLinea(venta, { ...contextos.get(origen), nivel: nivelEn(origen, venta.codigoVendedor) });
    }
    return { periodo: origen === periodo ? null : origen.id, nivel: nivelEn(origen, linea.codigoVendedor), original };
  };
}

/**
 * Notas de crédito que devuelven más de lo que se vendió, por ejemplo dos por la misma venta. Cuentan las de todos
 * los periodos, de la más antigua a la más reciente, y se señala desde la que pasa de lo vendido.
 * @returns {Map<string, { vendida, devuelta }>} por identificador de venta, solo las del periodo
 */
function devolucionesExcedidas(datos, periodo) {
  const excedidas = new Map();
  const claveDe = (doc, l) => `${doc}|${l.codigoProducto}`;
  const refDe = (l) => claveDe(claveDoc(l.refTipoDoc, l.refSerie, l.refNumero), l);
  const esDevolucion = (l) => l.tipoDoc === 'NC' && l.refNumero && !estaExcluida(l);
  const buscadas = new Set(periodo.lineas.filter(esDevolucion).map(refDe));
  if (!buscadas.size) return excedidas;
  const periodos = [periodo, ...(datos.periodos ?? []).filter((p) => p.id !== periodo.id)].sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
  const vendidas = new Map();
  const notas = [];
  for (const p of periodos) {
    for (const l of p.lineas ?? []) {
      if (l.tipoDoc !== 'NC') {
        const clave = claveDe(claveDoc(l.tipoDoc, l.serie, l.numero), l);
        if (buscadas.has(clave)) vendidas.set(clave, (vendidas.get(clave) ?? 0) + l.cantidad);
      } else if (esDevolucion(l) && buscadas.has(refDe(l))) notas.push([p, l]);
    }
  }
  const devueltas = new Map();
  for (const [p, l] of notas.sort(([, a], [, b]) => a.fecha.localeCompare(b.fecha))) {
    const clave = refDe(l);
    const devuelta = (devueltas.get(clave) ?? 0) + Math.abs(l.cantidad);
    devueltas.set(clave, devuelta);
    const vendida = vendidas.get(clave);
    if (p.id === periodo.id && vendida !== undefined && devuelta > vendida + 0.001) excedidas.set(l.id, { vendida, devuelta });
  }
  return excedidas;
}

/** «Total a pagar», o «Total a pagar provisional» si las reglas del periodo están por confirmar. */
export const nombreTotal = (periodo) => (periodo.config.porConfirmar ? 'Total a pagar provisional' : 'Total a pagar');

// El último cálculo de cada periodo. Varias piezas de una pantalla lo piden con los mismos datos.
const ultimos = new WeakMap();

/** Calcula todas las líneas y las liquidaciones de un periodo, o devuelve las que se guardaron al cerrarlo. No se modifica el resultado: se comparte. */
export function calcularPeriodo(datos, periodo) {
  const ultimo = ultimos.get(periodo);
  if (ultimo?.datos.deref() === datos) return ultimo.calculo;
  const calculo = calculoCongelado(periodo) ?? calcular(datos, periodo);
  ultimos.set(periodo, { datos: new WeakRef(datos), calculo });
  return calculo;
}

/** Total negativo con que el vendedor cerró el periodo anterior, o 0. */
export function saldoAnterior(datos, periodo, codigo) {
  const previo = (datos.periodos ?? []).filter((p) => p.desde < periodo.desde).sort((a, b) => b.desde.localeCompare(a.desde))[0];
  if (previo?.estado !== 'cerrado') return 0;
  return Math.min(0, calcularPeriodo(datos, previo).liquidaciones.find((l) => l.codigoVendedor === codigo)?.totalAPagar ?? 0);
}

function calcular(datos, periodo) {
  const vendedores = new Map(datos.vendedores.map((v) => [v.codigo, v]));
  const ctx = { ...contextoDe(datos, periodo, vendedores), clientes: clientesPorConfirmar(datos, periodo) };

  // La comisión de cada venta depende del nivel de cuota del vendedor, que sale del total de sus ventas.
  const ventas = ventasPorVendedor(periodo.lineas);
  const niveles = new Map();
  for (const [codigo, total] of ventas) niveles.set(codigo, nivelDeComision(periodo, codigo, vendedores.get(codigo), total));
  const nivelDe = (codigo) => niveles.get(codigo)?.nivel ?? 0;
  const origenNC = origenDeNotasDeCredito(datos, ctx, nivelDe);

  const excedidas = devolucionesExcedidas(datos, periodo);

  const compras = comprasDelPeriodo(periodo);
  const enSuCompra = (l) => ({ compra: compras.get(l.id), descuentoCompra: periodo.descuentos?.[compras.get(l.id)] ?? null });

  const lineas = periodo.lineas.map((l) => {
    const origen = origenNC(l);
    const r = { ...calcularLinea(l, { ...ctx, nivel: origen?.nivel ?? nivelDe(l.codigoVendedor), original: origen?.original, devolucion: excedidas.get(l.id) }), ...enSuCompra(l) };
    return origen?.periodo ? { ...r, periodoOrigen: origen.periodo } : r;
  });

  // Mientras las reglas estén por confirmar, ningún total se presenta como definitivo.
  const conceptos = periodo.config.porConfirmar
    ? periodo.config.conceptos.map((c) => (c.tipo === 'total' ? { ...c, nombre: nombreTotal(periodo) } : c))
    : periodo.config.conceptos;

  const porVendedor = new Map();
  for (const l of lineas) {
    if (!porVendedor.has(l.codigoVendedor)) porVendedor.set(l.codigoVendedor, []);
    porVendedor.get(l.codigoVendedor).push(l);
  }
  // Sin ventas en el periodo también puede haber algo que pagar o descontar: un monto escrito o el saldo anterior.
  for (const { codigo } of datos.vendedores) {
    if (porVendedor.has(codigo)) continue;
    if (Object.values(periodo.montos?.[codigo] ?? {}).some(Boolean) || saldoAnterior(datos, periodo, codigo) < 0) porVendedor.set(codigo, []);
  }
  const liquidaciones = [...porVendedor.entries()].map(([codigo, ls]) => {
    const cuota = niveles.get(codigo)?.cuota ?? cuotaDelVendedor(periodo, codigo, vendedores.get(codigo));
    return {
      codigoVendedor: codigo,
      vendedor: vendedores.get(codigo) ?? { codigo, nombre: ls[0].nombreVendedor, desconocido: true },
      ...calcularLiquidacion({
        lineas: ls,
        conceptos,
        cuotas: cuota.cuotas,
        cuota,
        montos: periodo.montos?.[codigo] ?? {},
        retencion: periodo.retenciones?.[codigo] ?? null,
      }),
    };
  });
  liquidaciones.sort((a, b) => a.codigoVendedor.localeCompare(b.codigoVendedor));
  return { lineas, liquidaciones };
}
