// Cálculo de cada línea de venta y de la liquidación de cada vendedor.
// Funciones puras: reciben datos y devuelven resultados, sin tocar el estado.

import { porCantidad, porcentaje, redondear, sumar } from './dinero.js';
import { OBS } from './observaciones.js';
import { fechaEnPeriodo } from './periodo.js';
import { preciosEnFecha, productosDelPeriodo } from './listasPrecios.js';
import { calculoCongelado } from './cierre.js';
import { enConsulta } from './consultas.js';
import { cuotaDelVendedor } from './cuotas.js';
import { comisionSegunNivel, recargoDe } from './reglas.js';
import { esProducto } from './sieerp.js';

export const ESTADO_LINEA = Object.freeze({
  CALCULADA: 'calculada',
  POR_REVISAR: 'por-revisar',
  CORREGIDA: 'corregida',
  EXCLUIDA: 'excluida',
});

const tieneValor = (v) => v !== null && v !== undefined;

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
 * @param linea    línea de venta leída de SIEERP, con correccion/excluida/revisada opcionales
 * @param contexto { periodo, config, productos: Map, vendedores: Map, nivel }
 *                 nivel: nivel de cuota con que se paga la comisión de esta venta (0, 1 o 2)
 */
export function calcularLinea(linea, { periodo, config, productos, vendedores, nivel = 2 }) {
  // Una pregunta abierta, un cambio posterior a la revisión, faltar en el último archivo, tener otra versión o un precio posterior piden mirar la venta otra vez, aunque ya estuviera resuelta.
  const reabierta = [enConsulta(linea) && OBS.EN_CONSULTA, linea.cambio?.porConfirmar && OBS.CAMBIO_EN_SIEERP, linea.falta?.porConfirmar && OBS.AUSENTE_EN_ARCHIVO, linea.version?.porConfirmar && OBS.VERSIONES, linea.precioNuevo?.porConfirmar && OBS.PRECIO_POSTERIOR].filter(Boolean);
  const obs = [...reabierta];
  // Un anticipo o una nota no son productos: no tienen precio de lista, comisión ni sobreprecio.
  const sinLista = !esProducto(linea.codigoProducto);
  const producto = sinLista ? undefined : preciosEnFecha(productos.get(linea.codigoProducto), linea.fecha);
  const corr = linea.correccion ?? {};

  if (periodo && !fechaEnPeriodo(linea.fecha, periodo)) obs.push(OBS.FUERA_DE_PERIODO);
  const vendedor = vendedores.get(linea.codigoVendedor);
  if (!vendedor) obs.push(OBS.VENDEDOR_DESCONOCIDO);
  else if (vendedor.fechaSalida && linea.fecha > vendedor.fechaSalida) obs.push(OBS.POSTERIOR_A_SALIDA);
  if (!producto && !sinLista) obs.push(OBS.PRODUCTO_DESCONOCIDO);
  if (linea.tipoDoc === 'NC') obs.push(OBS.NOTA_DE_CREDITO);
  if (linea.estadoSieerp && linea.estadoSieerp.toLowerCase() !== 'ok') obs.push(OBS.ANULADA);
  if (linea.precioVenta === 0 && !sinLista) obs.push(OBS.PRECIO_CERO);

  // El precio de lista sube con la tarjeta o el crédito Cálidda; al contado o con depósito queda igual.
  const recargo = recargoDe(linea.formaPago, config.recargos);
  const factor = 1 + recargo / 100;
  const precios = preciosDe(producto);
  const escalon = escalonDePrecio(linea.precioVenta, precios, factor);
  const precioLista = escalon === 'P2' ? precios.p2 : escalon === 'P1' || escalon === 'BAJO_P1' ? precios.p1 : precios.p3;

  // A precio cero (Provis, obsequio) no hay sobreprecio, salvo que se indique el precio real:
  // así se registra un obsequio que el vendedor compensa con el sobreprecio de otras ventas.
  const sinPrecioVenta = linea.precioVenta === 0;
  let precioReal = null;
  if (tieneValor(corr.precioReal)) precioReal = corr.precioReal;
  else if (sinLista && !sinPrecioVenta) precioReal = linea.precioVenta;
  else if (tieneValor(precioLista) && !sinPrecioVenta) precioReal = redondear(precioLista * factor);
  if (producto && precioReal === null && !sinPrecioVenta) obs.push(OBS.SIN_PRECIO_REAL);

  const corregidaComision = tieneValor(corr.comision1) || tieneValor(corr.comision2);
  const comision1 = tieneValor(corr.comision1) ? corr.comision1 : producto?.comision1 ?? null;
  const comision2 = tieneValor(corr.comision2) ? corr.comision2 : producto?.comision2 ?? null;
  if (producto && !producto.sinComision && comision1 === null && comision2 === null) obs.push(OBS.SIN_COMISION_CONFIGURADA);

  // En la lista sacada del Excel, un producto por confirmar pudo venderse solo con el nivel 2: no se sabe si
  // tiene Comisión 1. En una lista de logística, un producto con solo Comisión 2 no paga nada en el nivel 1.
  if (producto?.porConfirmar && !producto.sinComision && nivel === 1 && comision1 === null && comision2 !== null) obs.push(OBS.SIN_COMISION_1);

  if (escalon === 'BAJO_P1') obs.push(OBS.BAJO_PRECIO_MINIMO);

  const sobreprecio = precioReal === null ? (sinPrecioVenta ? 0 : null) : porCantidad(linea.precioVenta - precioReal, linea.cantidad);
  const llegaAlReal = tieneValor(corr.precioReal) || !tieneValor(precioLista) ? linea.precioVenta >= precioReal : alcanzaPrecio(linea.precioVenta, precioLista, factor);
  if (sobreprecio !== null && sobreprecio < 0 && !llegaAlReal && linea.tipoDoc !== 'NC' && !sinPrecioVenta && escalon !== 'BAJO_P1') {
    obs.push(OBS.SOBREPRECIO_NEGATIVO);
  }

  // Comisión por unidad: la del nivel de cuota y, si no se corrigió a mano, rebajada según el escalón.
  const segunNivel = producto?.sinComision && !corregidaComision ? 0 : comisionSegunNivel(comision1, comision2, nivel);
  const rebaja = corregidaComision ? 0 : rebajaDeEscalon(segunNivel, escalon, precios);
  const comisionUnidad = segunNivel - rebaja;

  const excluida = Boolean(linea.excluida);
  const comision = excluida ? 0 : porCantidad(comisionUnidad, linea.cantidad);

  const ignoradas = new Set(config.observacionesIgnoradas ?? []);
  const observaciones = obs.filter((o) => !ignoradas.has(o));
  const corregida = Object.values(corr).some(tieneValor);

  let estado = ESTADO_LINEA.CALCULADA;
  if (excluida) estado = ESTADO_LINEA.EXCLUIDA;
  else if (reabierta.length) estado = ESTADO_LINEA.POR_REVISAR;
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
    sinComision: (sinLista || Boolean(producto?.sinComision)) && !corregidaComision,
    escalon,
    recargo,
    // Lista de precios que rige para la fecha de la venta (null: la del inicio del periodo).
    listaPrecio: producto?.vigencia ?? null,
    comision1,
    comision2,
    nivelComision: nivel,
    comisionUnidad,
    rebajaEscalon: rebaja,
    comision,
    sobreprecio: excluida ? 0 : sobreprecio,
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
 * Liquidación de un vendedor: lista de conceptos con nombre, no un solo número.
 * @param lineas   líneas ya calculadas del vendedor
 * @param cuotas   cuotas que se le exigen (ya proporcionales a sus días trabajados)
 * @param cuota    detalle de cuotaDelVendedor: días, cuotas completas y nivel concedido
 * @param montos   { [codigoConcepto]: céntimos } ingresados para este vendedor
 */
export function calcularLiquidacion({ lineas, conceptos, cuotas = [], cuota = null, montos = {} }) {
  const vigentes = lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA);
  const ventas = sumar(vigentes.map((l) => l.total));
  const comisiones = sumar(vigentes.map((l) => l.comision));
  const sobreprecio = sumar(vigentes.map((l) => l.sobreprecio));

  let acumulado = 0;
  let base = 0;
  const filas = conceptos.map((c) => {
    let monto = 0;
    // De dónde sale el monto, para poder explicarlo: lo ingresado antes del tope o la base del porcentaje.
    const origen = c.tipo === 'monto' ? { ingresado: montos[c.codigo] ?? c.predeterminado ?? 0 } : c.tipo === 'porcentaje' ? { base } : {};
    if (c.tipo === 'comisiones') monto = comisiones;
    else if (c.tipo === 'monto') {
      const ingresado = montos[c.codigo] ?? c.predeterminado ?? 0;
      monto = (tieneValor(c.maximo) ? Math.min(ingresado, c.maximo) : ingresado) * (c.signo ?? 1);
    } else if (c.tipo === 'sobreprecio') monto = Math.min(0, sobreprecio);
    else if (c.tipo === 'porcentaje') monto = (c.signo ?? 1) * porcentaje(base, c.porcentaje);

    if (c.tipo === 'subtotal') { base = acumulado; monto = acumulado; }
    else if (c.tipo === 'total') monto = acumulado;
    else acumulado += monto;

    if (c.tipo === 'comisiones') base = acumulado;
    return { codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, porcentaje: c.porcentaje, maximo: c.maximo, monto, ...origen };
  });

  return {
    ventas,
    comisiones,
    sobreprecio,
    // El nivel que cuenta es el mayor entre el alcanzado y el concedido por consideración.
    nivelAlcanzado: nivelDeCuota(ventas, cuotas),
    nivelCuota: Math.max(nivelDeCuota(ventas, cuotas), cuota?.nivelConcedido ?? 0),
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
const ventasDe = (lineas) => sumar(lineas.filter((l) => !l.excluida).map((l) => l.total));

/** Ventas de cada vendedor en un periodo, sin las excluidas. */
function ventasPorVendedor(lineas) {
  const m = new Map();
  for (const l of lineas) if (!l.excluida) m.set(l.codigoVendedor, (m.get(l.codigoVendedor) ?? 0) + (l.total ?? 0));
  return m;
}

/**
 * Nivel de cuota con que se paga la comisión de un vendedor en un periodo: el mayor entre el
 * alcanzado y el concedido. Sin cuotas configuradas se paga la Comisión 1.
 */
function nivelDeComision(periodo, codigo, vendedor, ventas) {
  const cuota = cuotaDelVendedor(periodo, codigo, vendedor);
  if (!cuota.cuotas.length) return { cuota, nivel: 1 };
  return { cuota, nivel: Math.max(nivelDeCuota(ventas, cuota.cuotas), cuota.nivelConcedido ?? 0) };
}

// Las ventas no se modifican en su lugar: mientras la lista sea la misma, sus documentos también.
const documentos = new WeakMap();
function documentosDe(lineas) {
  if (!documentos.has(lineas)) documentos.set(lineas, new Set(lineas.map((l) => claveDoc(l.tipoDoc, l.serie, l.numero))));
  return documentos.get(lineas);
}

/**
 * Para las notas de crédito de ventas de otro periodo: la comisión se resta con el nivel que
 * se pagó en el periodo de la venta original (si allí llegó a la cuota 2, se resta la Comisión 2).
 */
function origenDeNotasDeCredito(datos, periodo, vendedores) {
  // De la última a la primera: si un documento se repite, vale el periodo más reciente.
  const otros = (datos.periodos ?? []).filter((p) => p.id !== periodo.id).reverse();
  const niveles = new Map();
  const nivelEn = (origen, codigo) => {
    // Un periodo cerrado conserva el nivel con que se pagó.
    const pagada = origen.estado === 'cerrado' && origen.cierre?.resultado.liquidaciones.find((l) => l.codigoVendedor === codigo);
    if (pagada) return pagada.cuotas.length ? pagada.nivelCuota : 1;
    return nivelDeComision(origen, codigo, vendedores.get(codigo), ventasDe(origen.lineas.filter((l) => l.codigoVendedor === codigo))).nivel;
  };
  return (linea) => {
    if (linea.tipoDoc !== 'NC' || !linea.refNumero) return null;
    const doc = claveDoc(linea.refTipoDoc, linea.refSerie, linea.refNumero);
    const origen = otros.find((p) => documentosDe(p.lineas ?? []).has(doc));
    if (!origen) return null;
    const clave = `${origen.id}|${linea.codigoVendedor}`;
    if (!niveles.has(clave)) niveles.set(clave, nivelEn(origen, linea.codigoVendedor));
    return { periodo: origen.id, nivel: niveles.get(clave) };
  };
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

function calcular(datos, periodo) {
  const productos = new Map(productosDelPeriodo(datos, periodo).map((p) => [p.codigo, p]));
  const vendedores = new Map(datos.vendedores.map((v) => [v.codigo, v]));
  const ctx = { periodo, config: periodo.config, productos, vendedores };

  // La comisión de cada venta depende del nivel de cuota del vendedor, que sale del total de sus ventas.
  const ventas = ventasPorVendedor(periodo.lineas);
  const niveles = new Map();
  for (const [codigo, total] of ventas) niveles.set(codigo, nivelDeComision(periodo, codigo, vendedores.get(codigo), total));
  const origenNC = origenDeNotasDeCredito(datos, periodo, vendedores);

  const lineas = periodo.lineas.map((l) => {
    const origen = origenNC(l);
    const nivel = origen?.nivel ?? niveles.get(l.codigoVendedor)?.nivel ?? 0;
    const r = calcularLinea(l, { ...ctx, nivel });
    return origen ? { ...r, periodoOrigen: origen.periodo } : r;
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
      }),
    };
  });
  liquidaciones.sort((a, b) => a.codigoVendedor.localeCompare(b.codigoVendedor));
  return { lineas, liquidaciones };
}
