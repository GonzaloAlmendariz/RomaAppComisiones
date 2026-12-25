// Pagos de un Excel de comisiones ya hecho, para compararlos con los de la app. No cambia ningún dato.
//
// Ese Excel tiene una hoja por vendedor. En cada una, los periodos van uno debajo de otro: las ventas con sus
// columnas de trabajo (después de «Est»: precio real, dos comisiones, comisión, sobreprecio y observaciones) y
// al pie la liquidación, con el rótulo en una columna y el monto bajo la comisión.

import { ESTADO_LINEA } from './calculo.js';
import { periodoDeFecha } from './periodo.js';
import { CONCEPTO_PROVIS, CONCEPTOS_PREDETERMINADOS } from './reglas.js';
import { aFechaIso, sinCeros, TIPOS_DOC } from './sieerp.js';
import { textoNivel } from './reporte.js';
import { plural } from '../lib/formato.js';

const texto = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const esMonto = (v) => typeof v === 'number' && Number.isFinite(v);
const aCent = (v) => Math.round(v * 100);
const sumar = (xs) => xs.reduce((a, x) => a + x, 0);

const ROTULOS = new Map(CONCEPTOS_PREDETERMINADOS.filter((c) => c.etiquetaExcel).map((c) => [c.etiquetaExcel, c.codigo]));
/** Código del concepto de una fila del pie. La retención puede llevar otro porcentaje: «RET 40 %». */
const conceptoDe = (rotulo) => ROTULOS.get(rotulo.toUpperCase()) ?? (/^RET \d+ ?%$/i.test(rotulo) ? 'RETENCION' : null);
const INICIO_DEL_PIE = 'COMISIONES';
const FIN_DEL_PIE = 'TOTAL_A_PAGAR';

/** El valor que más se repite. */
function masFrecuente(valores) {
  const m = new Map();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Fila de encabezados de un bloque de ventas: { columna: índice }, o null. */
function encabezadoDe(fila) {
  const nombres = (fila ?? []).map(texto);
  if (!['Tdoc', 'NroDoc', 'Codigo', 'Est'].every((c) => nombres.includes(c))) return null;
  return Object.fromEntries(['Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Cantidad', 'cdVend', 'NOMBRE_VENDEDOR', 'Est'].map((c) => [c, nombres.indexOf(c)]));
}

/** Liquidaciones de una hoja, y los periodos con ventas que quedaron sin su «TOTAL A PAGAR». */
function leerHoja({ sheet, data }) {
  const pagos = [];
  let columnas = null;
  let ventas = [];
  const sinPie = new Set();
  const quedanSinPie = (vs) => vs.forEach((v) => sinPie.add(periodoDeFecha(v.fecha).id));
  let pie = null; // { rotulo: columna de los rótulos, montos, otros, marca }

  const cerrar = () => {
    // Un encabezado repetido en medio de un periodo no lo separa. Lo que hay antes y es de otro periodo quedó sin su pie.
    const ultimo = ventas.at(-1).bloque;
    const periodo = masFrecuente(ventas.filter((v) => v.bloque === ultimo).map((v) => periodoDeFecha(v.fecha).id));
    const suyas = ventas.filter((v) => v.bloque === ultimo || periodoDeFecha(v.fecha).id === periodo);
    quedanSinPie(ventas.filter((v) => !suyas.includes(v)));
    pagos.push({
      hoja: sheet, periodo, codigo: masFrecuente(suyas.map((v) => v.vendedor)), nombre: masFrecuente(suyas.map((v) => v.nombre)),
      nivel: pie.nivel, montos: pie.montos, otros: pie.otros, total: pie.montos[FIN_DEL_PIE], ventas: suyas,
    });
    ventas = [];
    pie = null;
  };

  let bloque = 0;
  for (const f of data) {
    if (!f) continue;
    const nuevas = encabezadoDe(f);
    if (nuevas) { columnas = nuevas; bloque += 1; pie = null; continue; }
    if (!columnas) continue;
    const [pv, com] = [columnas.Est + 1, columnas.Est + 4];

    if (!pie && TIPOS_DOC[texto(f[columnas.Tdoc])]) {
      const fecha = aFechaIso(f[columnas.Fecha]);
      const codigoProducto = texto(f[columnas.Codigo]);
      if (!fecha || !codigoProducto) continue;
      ventas.push({
        bloque, fecha, codigoProducto, tipoDoc: texto(f[columnas.Tdoc]), serie: texto(f[columnas.Serie]), numero: texto(f[columnas.NroDoc]),
        descripcion: texto(f[columnas['Descripcion del Articulo']]), cantidad: esMonto(f[columnas.Cantidad]) ? f[columnas.Cantidad] : null,
        vendedor: texto(f[columnas.cdVend]), nombre: texto(f[columnas.NOMBRE_VENDEDOR]),
        precioReal: esMonto(f[pv]) ? aCent(f[pv]) : null, comision: esMonto(f[com]) ? aCent(f[com]) : 0,
      });
      continue;
    }

    if (!pie) {
      const rotulo = ventas.length ? f.findIndex((c, i) => i < columnas.Est && conceptoDe(texto(c)) === INICIO_DEL_PIE) : -1;
      if (rotulo < 0) continue;
      pie = { rotulo, montos: {}, otros: 0, nivel: null };
    }
    const monto = esMonto(f[com]) ? aCent(f[com]) : null;
    const concepto = conceptoDe(texto(f[pie.rotulo]));
    if (concepto === INICIO_DEL_PIE) pie.nivel = Number(f.map((c) => /^CUOTA ([12])$/.exec(texto(c))?.[1]).find(Boolean)) || null;
    if (concepto) pie.montos[concepto] = monto ?? 0;
    // Un descuento con otro nombre, o sin nombre, también está en su total.
    else if (monto) pie.otros += monto;
    if (concepto === FIN_DEL_PIE) { if (monto === null) { quedanSinPie(ventas); pie = null; ventas = []; } else cerrar(); }
  }
  quedanSinPie(ventas);
  return { pagos, sinPie: [...sinPie], conVentas: Boolean(columnas) };
}

/**
 * @param {{ sheet: string, data: unknown[][] }[]} hojas
 * @returns {{ pagos: { hoja, periodo, codigo, nombre, nivel, montos, otros, total, ventas }[], sinLeer: { hoja, periodo }[], error?: string }}
 *   montos: por código de concepto, en céntimos y con el signo del Excel. otros: filas del pie con un nombre desconocido.
 *   sinLeer: cada hoja y periodo con ventas en los que falta el «TOTAL A PAGAR»
 */
export function leerPagosDeExcel(hojas) {
  const leidas = hojas.map((h) => ({ hoja: h.sheet, ...leerHoja(h) }));
  const pagos = leidas.flatMap((h) => h.pagos);
  const sinLeer = leidas.flatMap((h) => h.sinPie.map((periodo) => ({ hoja: h.hoja, periodo })));
  if (pagos.length) return { pagos, sinLeer };
  const error = leidas.some((h) => h.conVentas)
    ? 'El archivo tiene ventas, pero ninguna hoja termina en "TOTAL A PAGAR". Elige el Excel de comisiones con los pagos ya calculados.'
    : 'No es un Excel de comisiones. Elige el que tiene una hoja por vendedor, con sus ventas y "TOTAL A PAGAR" al pie.';
  return { pagos, sinLeer, error };
}

const claveVenta = (l) => [l.tipoDoc, sinCeros(l.serie), sinCeros(l.numero), sinCeros(l.codigoProducto)].join('|');

/**
 * Ventas que no pagan lo mismo: [{ tipo, venta, app, excel }], de la más distinta a la menos.
 * tipo: precio (otro precio real), comision, excluida, solo-app o solo-excel. app y excel: comisión en céntimos.
 */
function ventasDistintas(lineas, delExcel) {
  const porClave = new Map();
  for (const v of delExcel) porClave.set(claveVenta(v), [...(porClave.get(claveVenta(v)) ?? []), v]);
  const distintas = [];
  for (const l of lineas) {
    const candidatas = porClave.get(claveVenta(l)) ?? [];
    // Un producto puede repetirse en el documento: se prefiere la fila de la misma cantidad y comisión.
    const puntaje = (v) => (v.cantidad === l.cantidad ? 2 : 0) + (Math.abs(v.comision - l.comision) <= 1 ? 1 : 0);
    const igual = candidatas.toSorted((a, b) => puntaje(b) - puntaje(a))[0];
    if (igual) candidatas.splice(candidatas.indexOf(igual), 1);
    const excel = igual?.comision ?? null;
    if (Math.abs(l.comision - (excel ?? 0)) <= 1) continue;
    const otroPrecio = igual && igual.precioReal !== null && l.precioReal !== null && Math.abs(igual.precioReal - l.precioReal) > 1;
    distintas.push({ tipo: !igual ? 'solo-app' : l.estado === ESTADO_LINEA.EXCLUIDA ? 'excluida' : otroPrecio ? 'precio' : 'comision', venta: l, precioExcel: igual?.precioReal ?? null, app: l.comision, excel });
  }
  for (const v of [...porClave.values()].flat()) if (Math.abs(v.comision) > 1) distintas.push({ tipo: 'solo-excel', venta: v, precioExcel: v.precioReal, app: null, excel: v.comision });
  return distintas.sort((a, b) => Math.abs((b.app ?? 0) - (b.excel ?? 0)) - Math.abs((a.app ?? 0) - (a.excel ?? 0)));
}

const TEXTO_VENTAS = {
  precio: (n) => `${plural(n, 'venta', 'ventas')} con otro precio real`,
  comision: (n) => `${plural(n, 'venta', 'ventas')} con otra comisión`,
  excluida: (n) => (n === 1 ? '1 venta excluida en la app' : `${n} ventas excluidas en la app`),
  'solo-app': (n) => `${plural(n, 'venta', 'ventas')} que no ${n === 1 ? 'está' : 'están'} en el Excel`,
  'solo-excel': (n) => `${plural(n, 'venta', 'ventas')} que no ${n === 1 ? 'está' : 'están'} en la app`,
};

/** Hasta aquí, una diferencia sin otra causa sale de redondear cada venta. */
const REDONDEO = 100;

/** Por qué difieren dos pagos, de lo que más mueve el total a lo que menos: [{ texto, monto }]. */
function causasDe({ liq, pago, conceptos, distintas }) {
  const causas = [];
  const neto = 1 - (liq.filas.find((f) => f.tipo === 'porcentaje')?.porcentaje ?? 0) / 100;
  const nivelApp = liq.cuotas.length ? liq.nivelCuota : null;
  const deVentas = (xs) => sumar(xs.map((d) => (d.app ?? 0) - (d.excel ?? 0))) * neto;
  if (pago.nivel && nivelApp !== null && pago.nivel !== nivelApp && distintas.length) {
    // Con otro nivel cambian casi todas las ventas: la causa es una sola.
    causas.push({ texto: `${textoNivel(liq)} en la app y nivel ${pago.nivel} en el Excel`, monto: deVentas(distintas) });
  } else {
    for (const [tipo, frase] of Object.entries(TEXTO_VENTAS)) {
      const suyas = distintas.filter((d) => d.tipo === tipo);
      if (suyas.length) causas.push({ texto: frase(suyas.length), monto: deVentas(suyas) });
    }
  }
  const enSuma = sumar(pago.ventas.map((v) => v.comision));
  const comisiones = pago.montos[INICIO_DEL_PIE] ?? 0;
  if (Math.abs(enSuma - comisiones) > REDONDEO) causas.push({ texto: 'El TOTAL del Excel no es la suma de sus ventas', monto: (enSuma - comisiones) * neto });
  const subtotal = conceptos.findIndex((c) => c.tipo === 'subtotal');
  conceptos.forEach((c, i) => {
    if (['comisiones', 'subtotal', 'total'].includes(c.tipo)) return;
    // La retención se compara sobre el subtotal del Excel: así no se le atribuye la diferencia de otra fila.
    const app = c.tipo === 'porcentaje' ? -Math.round((pago.montos.SUBTOTAL ?? 0) * c.porcentaje / 100) : c.app;
    if (Math.abs(app - c.excel) <= 1) return;
    causas.push({ texto: c.codigo === CONCEPTO_PROVIS && c.excel > 0 ? 'El Excel suma la comisión Provis al pago' : c.codigo === 'OTROS' ? c.nombre : `Otro monto en "${c.nombre}"`, monto: (app - c.excel) * (i < subtotal ? neto : 1) });
  });
  return causas.sort((a, b) => Math.abs(b.monto) - Math.abs(a.monto));
}

/** Los conceptos de la app junto a los del Excel, y al final las filas del Excel que la app no tiene. */
function conceptosDe(liq, pago) {
  const filas = liq.filas.map((f) => ({ codigo: f.codigo, nombre: f.nombre, tipo: f.tipo, porcentaje: f.porcentaje, app: f.monto, excel: pago.montos[f.codigo] ?? 0 }));
  if (pago.otros) filas.splice(-1, 0, { codigo: 'OTROS', nombre: 'Otros montos del Excel', tipo: 'monto', app: 0, excel: pago.otros });
  return filas;
}

/**
 * Compara los pagos del periodo con los del Excel, de la mayor diferencia a la menor.
 * @returns {{ codigo, nombre, app, excel, diferencia, igual, causas, conceptos, distintas }[]}
 *   app o excel es null si el vendedor no está en ese lado. diferencia: app menos Excel
 */
export function compararPagos(periodo, calculo, pagos) {
  const porCodigo = new Map();
  for (const p of pagos) if (p.periodo === periodo.id) porCodigo.set(sinCeros(p.codigo), [...(porCodigo.get(sinCeros(p.codigo)) ?? []), p]);
  const soloUnLado = (codigo, datos, motivo) => ({ codigo, app: null, excel: null, ...datos, diferencia: null, igual: false, causas: [{ texto: motivo }], conceptos: [], distintas: [] });

  const filas = calculo.liquidaciones.map((liq) => {
    const [codigo, nombre, app] = [liq.codigoVendedor, liq.vendedor.nombre, liq.totalAPagar];
    const pago = porCodigo.get(sinCeros(codigo))?.shift();
    if (!pago) return soloUnLado(codigo, { nombre, app }, 'No está en el Excel');
    const diferencia = app - pago.total;
    const conceptos = conceptosDe(liq, pago);
    const distintas = ventasDistintas(calculo.lineas.filter((l) => l.codigoVendedor === codigo), pago.ventas);
    const causas = Math.abs(diferencia) <= 1 ? [] : causasDe({ liq, pago, conceptos, distintas });
    const igual = !causas.length && Math.abs(diferencia) <= REDONDEO;
    return { codigo, nombre, app, excel: pago.total, diferencia, igual, causas: igual || causas.length ? causas : [{ texto: 'Las filas del pie no suman el total del Excel' }], conceptos, distintas };
  });
  for (const pago of [...porCodigo.values()].flat()) {
    const repetido = filas.some((f) => sinCeros(f.codigo) === sinCeros(pago.codigo));
    filas.push(soloUnLado(repetido ? `${pago.codigo}, hoja ${pago.hoja}` : pago.codigo, { nombre: pago.nombre || pago.hoja, excel: pago.total }, repetido ? 'Está más de una vez en el Excel' : 'No tiene ventas en la app'));
  }
  const peso = (f) => (f.diferencia === null ? Infinity : f.igual ? -1 : Math.abs(f.diferencia));
  return filas.sort((a, b) => (peso(a) === peso(b) ? a.codigo.localeCompare(b.codigo) : peso(b) - peso(a)));
}

/** Los periodos que trae el Excel, del más reciente al más antiguo. */
export const periodosDelExcel = (pagos) => [...new Set(pagos.map((p) => p.periodo))].sort().reverse();

/** El resultado en una oración. */
export function resumenComparacion(filas) {
  const comparables = filas.filter((f) => f.diferencia !== null);
  const iguales = comparables.filter((f) => f.igual).length;
  const distintos = comparables.length - iguales;
  const faltan = filas.length - comparables.length;
  const partes = [];
  if (comparables.length) partes.push(!distintos ? `${comparables.length === 1 ? 'El pago coincide' : `Los ${comparables.length} pagos coinciden`}.` : `${iguales ? `${iguales} de ${comparables.length} pagos coinciden` : comparables.length === 1 ? 'El pago no coincide' : `Ninguno de los ${comparables.length} pagos coincide`}. ${distintos === 1 ? 'Hay 1 por comprobar' : `Hay ${distintos} por comprobar`}.`);
  if (faltan) partes.push(`${plural(faltan, 'vendedor está', 'vendedores están')} solo en la app o solo en el Excel.`);
  return partes.join(' ');
}
