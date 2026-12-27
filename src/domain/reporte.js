// Contenido de los reportes de liquidación. Arma los datos una sola vez y el Excel y el PDF
// solo los dibujan: así los dos documentos dicen exactamente lo mismo.

import { ESTADO_LINEA, nombreTotal } from './calculo.js';
import { compraDe, porCompra, resumirCompra } from './compras.js';
import { productosDelPeriodo } from './listasPrecios.js';
import { explicarNivel, liquidacionAgregada } from './analisis.js';
import { explicarCalculo } from './explicacion.js';
import { OBS, TEXTO_OBS } from './observaciones.js';
import { diasSegunFechas, textoSinCuota } from './cuotas.js';
import { fecha, soles } from '../lib/formato.js';
import { limpiarNombre } from './archivos.js';
import { nombrePeriodo } from './periodo.js';
import { codigoFormaPago } from './reglas.js';
import { TIPOS_DOC } from './sieerp.js';

export const NOMBRE_ESTADO_PERIODO = Object.freeze({
  'en-carga': 'En carga',
  'en-revision': 'En revisión',
  'en-visto-bueno': 'En visto bueno',
  cerrado: 'Cerrado',
});

export const NOMBRE_ESTADO_VENTA = Object.freeze({
  [ESTADO_LINEA.CALCULADA]: 'Calculada',
  [ESTADO_LINEA.POR_REVISAR]: 'Con observación',
  [ESTADO_LINEA.CORREGIDA]: 'Corregida',
  [ESTADO_LINEA.EXCLUIDA]: 'Excluida',
});

/** «Nivel 2», «Nivel 2, concedido», «Bajo el nivel 1» o «Sin cuota». */
export function textoNivel(liq) {
  if (!liq.cuotas?.length) return liq.cuota?.sinCuota ? 'Sin cuota' : 'Cuota pendiente';
  if (!liq.nivelCuota) return 'Bajo el nivel 1';
  return liq.nivelCuota > liq.nivelAlcanzado ? `Nivel ${liq.nivelCuota}, concedido` : `Nivel ${liq.nivelCuota}`;
}

/** Ventas por hoja en el detalle del PDF: con el encabezado y la fila de totales, entran en una A4 horizontal. */
export const VENTAS_POR_PAGINA = 18;

/** Nombre de archivo sin caracteres que Windows no acepta. */
export function nombreArchivo(...partes) {
  return limpiarNombre(partes.filter(Boolean).join(' '));
}

const ventas = (n) => (n === 1 ? '1 venta' : `${n} ventas`);

/** Lo que impide tomar los montos como definitivos, de lo más general a lo más puntual. */
export function avisosDelReporte({ demo, periodo, porRevisar, porConfirmar }) {
  return [
    demo && 'Datos de demostración. Ningún nombre ni monto es real.',
    periodo.config.porConfirmar && 'Montos provisionales. Las reglas de cálculo del periodo están por confirmar.',
    porConfirmar > 0 && `${ventas(porConfirmar)} con precio o comisión del producto por confirmar.`,
    porRevisar > 0 && periodo.estado !== 'cerrado' && `Borrador. ${porRevisar === 1 ? 'Queda' : 'Quedan'} ${ventas(porRevisar)} con observación por resolver y las cifras pueden cambiar.`,
  ].filter(Boolean);
}

export const BAJO_LA_CUOTA = 'Bajo el nivel 1 de la cuota';

/** Por qué una venta no lleva comisión, o null si la lleva o si está excluida. */
export function motivoSinComision(l) {
  if (l.comision !== 0 || l.estado === ESTADO_LINEA.EXCLUIDA) return null;
  if (l.sinLista && l.sinComision) return 'No es un producto';
  if (l.sinComision) return 'Producto que no paga comisión';
  if (l.nivelComision === 0) return BAJO_LA_CUOTA;
  if (l.paquete?.lleva === false) return 'Comisión en otra venta del paquete';
  const sinDato = (c) => c === null || c === undefined;
  if (sinDato(l.comision1) && sinDato(l.comision2)) return TEXTO_OBS[OBS.SIN_COMISION_CONFIGURADA].nombre;
  if (l.nivelComision === 1 && sinDato(l.comision1)) {
    return l.observaciones.includes(OBS.SIN_COMISION_1) ? TEXTO_OBS[OBS.SIN_COMISION_1].nombre : 'Producto con solo Comisión 2';
  }
  if (l.rebajaEscalon > 0) return { P1: 'A precio mínimo', BAJO_P1: TEXTO_OBS[OBS.BAJO_PRECIO_MINIMO].nombre }[l.escalon] ?? 'Rebaja por precio de tienda';
  return 'Comisión en cero';
}

/** Los días de menos por una salida o un ingreso dentro del periodo se explican solos: sale la fecha. */
function conMotivoDeDias(liq, periodo) {
  const { cuota, vendedor } = liq;
  if (!cuota?.proporcional || cuota.motivoDias || diasSegunFechas(vendedor, periodo) !== cuota.dias) return liq;
  const anio = Number(periodo.hasta.slice(0, 4));
  const { fechaIngreso: ingreso, fechaSalida: salida } = vendedor;
  const motivoDias = [
    ingreso > periodo.desde && `Ingreso el ${fecha(ingreso, anio)}`,
    salida && salida < periodo.hasta && `Salida el ${fecha(salida, anio)}`,
  ].filter(Boolean).join(', ');
  return { ...liq, cuota: { ...cuota, motivoDias: motivoDias || null } };
}

function venta(l, productoPorConfirmar, recargos) {
  const sinComision = motivoSinComision(l);
  const recargo = l.recargo && !l.sinLista && l.precioReal !== null && l.correccion?.precioReal == null ? recargos.find((r) => r.formaPago.toUpperCase() === codigoFormaPago(l.formaPago)) : null;
  return {
    id: l.id,
    fecha: l.fecha,
    tipo: TIPOS_DOC[l.tipoDoc] ?? l.tipoDoc,
    documento: `${l.serie}-${l.numero}`,
    codigoProducto: l.codigoProducto,
    producto: l.descripcion,
    cantidad: l.cantidad,
    unidad: l.unidad,
    precioVenta: l.precioVenta,
    precioReal: l.precioReal,
    lista: l.listaPrecio?.lista ?? null,
    comisionUnidad: l.comisionUnidad ?? 0,
    // Las dos comisiones del producto por unidad, el nivel con que se paga y lo que bajó por el precio de tienda.
    comision1: l.comision1 ?? null,
    comision2: l.comision2 ?? null,
    nivelComision: l.nivelComision ?? 0,
    rebaja: l.rebajaEscalon ?? 0,
    provis: Boolean(l.provis),
    comision: l.comision,
    sobreprecio: l.sobreprecio,
    total: l.total,
    linea: l.linea ?? '',
    formaPago: l.formaPago ?? '',
    provis: Boolean(l.provis),
    sinComision,
    estado: NOMBRE_ESTADO_VENTA[l.estado],
    excluida: l.estado === ESTADO_LINEA.EXCLUIDA,
    porRevisar: l.estado === ESTADO_LINEA.POR_REVISAR,
    // Una misma causa puede venir como observación y como motivo de la comisión en cero.
    observaciones: [...new Set([
      l.provis && 'Venta Provis',
      sinComision,
      !sinComision && l.rebajaEscalon > 0 && 'Rebaja por precio de tienda',
      ...l.observaciones.map((o) => TEXTO_OBS[o]?.nombre ?? o),
      productoPorConfirmar && 'Producto por confirmar',
      recargo && `Recargo de ${String(l.recargo).replace('.', ',')} % por ${recargo.nombre}`,
    ].filter(Boolean))],
  };
}

/**
 * Ventas de un vendedor por compra: las de un mismo cliente y día van seguidas y llevan un mismo número, y la primera
 * dice cuánto le faltó compensar a la compra. Si el periodo se cerró cuando se compensaba entre todas, no lleva ese monto.
 */
function ordenarPorCompra(lineas, conMonto) {
  const compras = [...porCompra(lineas.filter((l) => l.estado !== ESTADO_LINEA.EXCLUIDA), compraDe)].map(([clave, ventas]) => resumirCompra(clave, ventas))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave));
  const enOrden = (a, b) => a.fecha.localeCompare(b.fecha) || `${a.serie}-${a.numero}`.localeCompare(`${b.serie}-${b.numero}`);
  return [
    ...compras.flatMap((c, n) => [...c.ventas].sort(enOrden).map((linea, i) => ({ linea, compra: n + 1, sinCompensar: conMonto && i === 0 ? 0 - c.falta : null, ...(conMonto && i === 0 && c.asumido ? { asumido: c.asumido, motivoDescuento: c.descuento.motivo } : {}) }))),
    ...lineas.filter((l) => l.estado === ESTADO_LINEA.EXCLUIDA).sort(enOrden).map((linea) => ({ linea, compra: null, sinCompensar: null })),
  ];
}

/** La nota de cada monto va en su fila. Si el monto es cero, no se imprime. */
const conNotas = (filas, notas = {}) => filas.map((f) => (f.monto && notas[f.codigo] ? { ...f, nota: notas[f.codigo] } : f));

/**
 * @param opciones { datos, periodo, calculo, codigos?: string[] (vendedores a incluir; todos si falta),
 *                   elaboradoPor?: string, ahora?: Date }
 */
export function armarReporte({ datos, periodo, calculo, codigos = null, elaboradoPor = '', ahora = new Date() }) {
  const incluidos = calculo.liquidaciones.filter((l) => !codigos || codigos.includes(l.codigoVendedor)).map((l) => conMotivoDeDias(l, periodo));
  // El reporte de un vendedor solo cuenta lo suyo: lo pendiente de otro no lo vuelve borrador.
  const porRevisar = incluidos.reduce((a, l) => a + l.porRevisar, 0);
  const demo = Boolean(datos?.demo);
  const dudosos = new Set(productosDelPeriodo(datos, periodo).filter((p) => p.porConfirmar).map((p) => p.codigo));
  const sinConfirmar = (lineas) => lineas.filter((l) => dudosos.has(l.codigoProducto) && l.estado !== ESTADO_LINEA.EXCLUIDA).length;
  const lineasDe = new Map();
  for (const l of calculo.lineas) {
    if (!lineasDe.has(l.codigoVendedor)) lineasDe.set(l.codigoVendedor, []);
    lineasDe.get(l.codigoVendedor).push(l);
  }
  const suma = (campo) => incluidos.reduce((a, l) => a + (l[campo] ?? 0), 0);

  return {
    titulo: 'Liquidación de comisiones',
    periodo: {
      id: periodo.id,
      nombre: nombrePeriodo(periodo, 0),
      desde: periodo.desde,
      hasta: periodo.hasta,
      estado: periodo.estado,
      estadoNombre: NOMBRE_ESTADO_PERIODO[periodo.estado] ?? periodo.estado,
    },
    generado: ahora.toISOString(),
    elaboradoPor: elaboradoPor.trim(),
    // Mientras quede algo por revisar, las cifras todavía pueden cambiar.
    borrador: porRevisar > 0 && periodo.estado !== 'cerrado',
    porRevisar,
    provisional: Boolean(periodo.config.porConfirmar),
    nombreTotal: nombreTotal(periodo),
    avisos: avisosDelReporte({ demo, periodo, porRevisar, porConfirmar: sinConfirmar(incluidos.flatMap((l) => lineasDe.get(l.codigoVendedor) ?? [])) }),
    conceptos: periodo.config.conceptos.map(({ codigo, nombre, tipo, porcentaje }) => ({ codigo, nombre: tipo === 'total' ? nombreTotal(periodo) : nombre, tipo, porcentaje })),
    totales: {
      vendedores: incluidos.length,
      ventas: suma('ventas'),
      comisiones: suma('comisiones'),
      sobreprecio: suma('sobreprecio'),
      sinCompensar: incluidos.reduce((a, l) => a - (l.filas.find((f) => f.tipo === 'sobreprecio')?.monto ?? 0), 0),
      totalAPagar: suma('totalAPagar'),
      filas: liquidacionAgregada(incluidos),
    },
    vendedores: incluidos.map((l) => {
      const detalle = ordenarPorCompra(lineasDe.get(l.codigoVendedor) ?? [], l.sinCompensar !== undefined)
        .map(({ linea: x, ...compra }) => ({ ...venta(x, dudosos.has(x.codigoProducto), periodo.config.recargos ?? []), ...compra }));
      return {
        codigo: l.codigoVendedor,
        nombre: l.vendedor.nombre,
        retirado: l.vendedor.estado === 'retirado',
        desconocido: Boolean(l.vendedor.desconocido),
        ventas: l.ventas,
        comisiones: l.comisiones,
        sobreprecio: l.sobreprecio,
        porCompra: l.sinCompensar !== undefined,
        totalAPagar: l.totalAPagar,
        avance: l.avanceCuota,
        nivel: textoNivel(l),
        nivelAlcanzado: l.nivelAlcanzado,
        nivelCuota: l.nivelCuota,
        cuotas: l.cuotas,
        cuota: l.cuota,
        filas: conNotas(l.filas, periodo.notas?.[l.codigoVendedor]),
        provis: l.provis ?? null,
        porRevisar: l.porRevisar,
        cantidadVentas: l.vigentes,
        avisos: avisosDelReporte({ demo, periodo, porRevisar: l.porRevisar, porConfirmar: sinConfirmar(lineasDe.get(l.codigoVendedor) ?? []) }),
        liquidacion: l,
        pasos: explicarCalculo(l, lineasDe.get(l.codigoVendedor) ?? [], { porConfirmar: Boolean(periodo.config.porConfirmar) }),
        // Las excluidas van aparte: no suman en las ventas, la cuota ni la comisión.
        detalle: detalle.filter((d) => !d.excluida),
        excluidas: detalle.filter((d) => d.excluida),
      };
    }),
  };
}

/** Motivos de las ventas sin comisión de un vendedor, del más frecuente al menos: [[motivo, cantidad]]. */
function conteoSinComision(detalle) {
  const m = new Map();
  for (const d of detalle) if (d.sinComision) m.set(d.sinComision, (m.get(d.sinComision) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** El depósito en la tarjeta Provis, que va aparte del total a pagar. */
const fraseProvis = (v) => (v.liquidacion.provis?.deposito ? `Aparte del total, se depositan ${soles(v.liquidacion.provis.deposito)} en su tarjeta Provis, sin retención.` : null);

/** Cuántas ventas no llevan comisión y por qué, o null. Bajo el nivel 1 no la lleva ninguna y eso ya lo dice el nivel. */
function fraseSinComision(v) {
  const motivos = v.cuotas.length && !v.nivelCuota ? [] : conteoSinComision(v.detalle);
  if (!motivos.length) return null;
  const n = motivos.reduce((a, [, c]) => a + c, 0);
  return `${n === 1 ? '1 venta no lleva comisión' : `${n} ventas no llevan comisión`}: ${motivos.map(([m, c]) => `${minuscula(m)} (${c})`).join(', ')}.`;
}

/**
 * El cálculo de un vendedor en operaciones que se rehacen con una calculadora, para el papel que firma:
 *   textos   con qué comisión se pagan sus ventas y cuáles no la llevan
 *   cuentas  [{ terminos, resultado, final }], en el orden de la liquidación
 *   topes    conceptos en que se descuenta el máximo y no lo indicado
 */
export function cuentasDelVendedor(v) {
  const cuentas = [];
  for (const p of v.pasos) {
    // El sobreprecio solo se muestra si descuenta: su saldo ya figura en la liquidación.
    if (p.id === 'comisiones' || (p.id === 'sobreprecio' && !p.resultado.valor)) continue;
    for (const o of p.operaciones) cuentas.push({ terminos: o.terminos, resultado: o.resultado });
    // Sin nada que sumar ni restar, el total es igual a lo anterior y se muestra así.
    if (p.final && !p.operaciones.length) cuentas.push({ terminos: [p.parte].filter(Boolean), resultado: p.resultado });
    if (p.final) cuentas.at(-1).final = true;
  }
  const deVentas = (t) => (t.de === 'comisiones' ? { ...t, nombre: `${t.nombre} de ${ventas(v.cantidadVentas)}` } : t);
  return {
    textos: [...(v.cuotas.length ? explicarNivel(v.liquidacion) : [textoSinCuota(v.cuota)]), fraseSinComision(v), fraseProvis(v)].filter(Boolean),
    cuentas: cuentas.map((c) => ({ ...c, terminos: c.terminos.map(deVentas) })),
    topes: v.pasos.flatMap((p) => p.avisos.filter((a) => typeof a === 'object')),
  };
}

const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);

/** Notas que acompañan al reporte: cuotas proporcionales y niveles concedidos, con su motivo. */
export function notasDelReporte(reporte, formato) {
  const notas = [];
  for (const v of reporte.vendedores) {
    const c = v.cuota;
    if (c?.proporcional) {
      notas.push(`${v.nombre}: cuota proporcional a ${c.dias} de ${c.diasPeriodo} días${c.motivoDias ? ` (${minuscula(c.motivoDias)})` : ''}. El nivel 1 queda en ${formato(c.cuotas[0])}.`);
    }
    if (v.nivelCuota > v.nivelAlcanzado) {
      notas.push(`${v.nombre}: nivel ${v.nivelCuota} concedido por consideración${c.motivoNivel ? ` (${minuscula(c.motivoNivel.replace(/\.$/, ''))})` : ''}${c.autorizadoPor ? `. Confirmado por ${c.autorizadoPor}` : ''}.`);
    }
  }
  return notas;
}
