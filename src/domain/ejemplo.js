// Archivos de ejemplo para el mes de práctica.
// Los de ventas tienen la forma del Excel de SIEERP: los últimos días del periodo, con ventas nuevas y una que cambió.
// El segundo trae además ventas del periodo siguiente y le falta una que ya estaba cargada.
// El tercero es un Excel de comisiones hecho a mano, con la marca "PR" en dos de sus ventas nuevas.
// El de comisiones sirve para practicar la comparación con un Excel ya hecho.

import { ESTADO_LINEA, rebajaDeEscalon } from './calculo.js';
import { porCantidad, sumar } from './dinero.js';
import { sumarDias } from './periodo.js';
import { CONCEPTO_PROVIS, CONCEPTOS_PREDETERMINADOS } from './reglas.js';
import { COLUMNAS_SIEERP } from './sieerp.js';

/** Las ventas nuevas del archivo llevan esta serie, que no existe en el mes de práctica. */
export const SERIE_EJEMPLO = 'B009';
export const ARCHIVOS_EJEMPLO = Object.freeze({ 1: 'Ventas de ejemplo.xlsx', 2: 'Ventas de dos periodos.xlsx', 3: 'Excel de comisiones de ejemplo.xlsx' });
const DIAS = 3;
const NUEVAS = 4;
const CON_PR = 2;
const COLUMNAS_DE_TRABAJO = ['PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];

const fila = (l) => Object.values(COLUMNAS_SIEERP).map((campo) => (campo === 'precioVenta' || campo === 'total' ? l[campo] / 100 : l[campo] ?? null));
const conPrecio = (l, precioVenta) => ({ ...l, precioVenta, total: Math.round(precioVenta * l.cantidad) });

/** Hojas del archivo «tipo» (ARCHIVOS_EJEMPLO), como las entrega el lector de Excel, o null si el periodo no tiene ventas. */
export function hojasDeEjemplo(periodo, tipo = '1') {
  const fechas = [...new Set(periodo.lineas.map((l) => l.fecha))].sort();
  const desde = fechas.slice(-DIAS)[0];
  const ultimas = periodo.lineas.filter((l) => l.fecha >= desde && !l.excluida);
  const modelos = ultimas.filter((l) => l.tipoDoc !== 'NC');
  if (!modelos.length) return null;
  const variado = tipo === '2';
  const falta = variado ? modelos.at(-1) : null;
  const recibidas = ultimas.filter((l) => l !== falta).map((l) => (l === modelos[0] ? conPrecio(l, l.precioVenta + 100) : l));
  const nuevas = Array.from({ length: NUEVAS }, (_, i) => ({ ...modelos[(i + 1) % modelos.length], tipoDoc: 'BV', serie: SERIE_EJEMPLO, numero: `000900${i + 1}`, fecha: variado && i >= NUEVAS / 2 ? sumarDias(periodo.hasta, i) : fechas.at(-1) }));
  if (tipo === '3') {
    const deTrabajo = (l) => COLUMNAS_DE_TRABAJO.map((c) => (c === 'OBS' && nuevas.indexOf(l) >= 0 && nuevas.indexOf(l) < CON_PR ? 'PR' : null));
    return [{ sheet: 'Ventas', data: [[...Object.keys(COLUMNAS_SIEERP), ...COLUMNAS_DE_TRABAJO], ...[...recibidas, ...nuevas].map((l) => [...fila(l), ...deTrabajo(l)])] }];
  }
  return [{ sheet: 'Ventas', data: [Object.keys(COLUMNAS_SIEERP), ...[...recibidas, ...nuevas].map(fila)] }];
}

export const ARCHIVO_EXCEL_ANTERIOR = 'Comisiones de ejemplo.xlsx';
const ETIQUETAS = Object.fromEntries(CONCEPTOS_PREDETERMINADOS.map((c) => [c.codigo, c.etiquetaExcel]));

/** Comisión que pagaría una venta con el nivel 1, para el vendedor al que ese Excel le paga sin llegar a la cuota. */
const conNivel1 = (l) => { const c = l.comision1 ?? 0; return porCantidad(c - rebajaDeEscalon(c, l.escalon, { p2: l.precioTienda, p3: l.precioPublico }), l.cantidad); };

/**
 * Un Excel de comisiones hecho a mano con los pagos de un periodo: una hoja por vendedor, con sus ventas y el pie.
 * Difiere de la app en lo que más se repite en uno real, para practicar la comparación: la comisión de una venta, las
 * ventas bajo el precio real sin comisión, un descuento, una venta marcada "PR" y un vendedor que cobró sin llegar a
 * su cuota.
 */
export function hojasDeExcelAnterior(calculo) {
  const encabezado = ['Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Cantidad', 'Nombres del Cliente', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];
  const [rotulo, marca, com] = ['Nombres del Cliente', 'NOMBRE_VENDEDOR', 'COM'].map((c) => encabezado.indexOf(c));
  const enSoles = (c) => (c === null || c === undefined ? null : c / 100);
  const bajoCuota = calculo.liquidaciones.find((l) => l.cuotas.length && !l.nivelCuota);
  return calculo.liquidaciones.map((liq, i) => {
    const suyas = calculo.lineas.filter((l) => l.codigoVendedor === liq.codigoVendedor && l.estado !== ESTADO_LINEA.EXCLUIDA);
    const normal = (l) => l.comision > 0 && !l.provis && !(l.sobreprecio < 0);
    const otra = i === 0 ? suyas.find(normal) : null;
    const conPR = i === 2 ? suyas.find(normal) : null;
    const comisionDe = (l) => {
      if (l === otra) return l.comision * 2;
      if (liq === bajoCuota && !l.provis) return conNivel1(l);
      return i === 0 && l.sobreprecio < 0 && l.tipoDoc !== 'NC' ? 0 : l.comision;
    };
    const cambio = sumar(suyas.map((l) => comisionDe(l) - l.comision));
    const alProvis = (monto) => (conPR ? Math.max(monto - conPR.comision, -(liq.filas.find((f) => f.codigo === CONCEPTO_PROVIS)?.maximo ?? Infinity)) : monto);
    // El pie se vuelve a sumar, como en un Excel, para que cuadre con las ventas y los descuentos cambiados.
    let acumulado = 0;
    let subtotal = 0;
    const pie = liq.filas.map((f) => {
      let { monto } = f;
      if (f.tipo === 'comisiones') monto += cambio;
      if (f.codigo === CONCEPTO_PROVIS) monto = alProvis(monto);
      if (f.codigo === 'CELULAR' && i === 1) monto -= 4000;
      if (f.tipo === 'porcentaje') monto = -Math.round((subtotal - Math.min(Math.max(0, subtotal), f.base > 0 ? f.descontado ?? 0 : liq.sinCompensar)) * f.porcentaje / 100);
      if (f.tipo === 'subtotal') { subtotal = acumulado; monto = acumulado; } else if (f.tipo === 'total') monto = acumulado; else acumulado += monto;
      const fila = encabezado.map(() => null);
      fila[rotulo] = ETIQUETAS[f.codigo] ?? 'XXX';
      fila[com] = monto / 100;
      if (f.tipo === 'comisiones') fila[marca] = liq.nivelCuota ? `CUOTA ${liq.nivelCuota}` : 'CUOTA X';
      return fila;
    });
    return {
      sheet: liq.vendedor.nombre,
      data: [encabezado, ...suyas.map((l) => [l.tipoDoc, l.serie, l.numero, l.fecha, l.codigoProducto, l.descripcion, l.cantidad, null, l.codigoVendedor, liq.vendedor.nombre, 'ok',
        enSoles(l.precioReal), enSoles(l.comision1), enSoles(l.comision2), comisionDe(l) / 100, enSoles(l.sobreprecio), l.provis || l === conPR ? 'PR' : null]), ...pie],
    };
  });
}
