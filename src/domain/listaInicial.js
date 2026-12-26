// Lista de precios inicial a partir del Excel de comisiones: 1 hoja por vendedor y, en cada
// hoja, un bloque por periodo con las ventas y, al pie, el nivel de cuota con que se pagó.
//
// De cada producto se toma lo más frecuente en su periodo más reciente:
//   precioBase   precio real (columna PV) sin el recargo de tarjeta o Cálidda
//   comision1    lo que se pagó por unidad en los bloques de cuota 1
//   comision2    lo que se pagó por unidad en los bloques de cuota 2
// Un dato con pocas ventas o muy repartido entre varios valores queda por confirmar.

import { recargoDe, RECARGOS_PREDETERMINADOS } from './reglas.js';
import { periodoDeFecha } from './periodo.js';
import { aFechaIso, esProducto, TIPOS_DOC } from './sieerp.js';

export const ORIGEN_INICIAL = 'el Excel de comisiones';
const MINIMO_VENTAS = 3;
const MINIMO_COINCIDENCIA = 0.6;
const RECARGOS = [1.05, 1.08];

const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').trim();
const esMonto = (v) => typeof v === 'number' && Number.isFinite(v);
const aCent = (v) => Math.round(v * 100);
const exacto = (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

/** Precio real del Excel sin el recargo de la forma de pago. */
export function precioSinRecargo(pv, formaPago) {
  if (!recargoDe(formaPago, RECARGOS_PREDETERMINADOS)) return aCent(pv);
  // El recargo fue 1,05 o 1,08: es el que deja un precio de lista con céntimos exactos.
  const f = RECARGOS.find((x) => exacto(pv / x));
  return aCent(f ? pv / f : exacto(pv) ? pv : pv / RECARGOS[0]);
}

function contar(m, periodo, valor) {
  if (!m.has(periodo)) m.set(periodo, new Map());
  const c = m.get(periodo);
  c.set(valor, (c.get(valor) ?? 0) + 1);
}

/** Valor más frecuente del último periodo con ventas suficientes, o del último: { valor, ventas, total } o null. */
function masReciente(m) {
  const cantidad = (p) => [...m.get(p).values()].reduce((s, x) => s + x, 0);
  const periodos = [...m.keys()].sort().reverse();
  const periodo = periodos.find((p) => cantidad(p) >= MINIMO_VENTAS) ?? periodos[0];
  if (!periodo) return null;
  const c = [...m.get(periodo)].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  return { valor: c[0][0], ventas: c[0][1], total: cantidad(periodo) };
}

const repartido = (d) => d !== null && d.ventas / d.total < MINIMO_COINCIDENCIA;

/**
 * @param {{ data: unknown[][] }[]} hojas
 * @param {{ hasta?: string }} opciones  último día del periodo: un precio de ventas posteriores no es el suyo
 * @returns {{ productos: object[], ventas: number, desde?: string, hasta?: string, error?: string, ajeno?: boolean }}
 *   «ajeno»: no tiene ninguna hoja de comisiones, así que puede ser otro archivo
 *   cada producto con la forma de la lista de precios, más «porConfirmar» y «ventasDeBase»
 */
export function leerListaInicial(hojas, { hasta: limite } = {}) {
  const acumulado = new Map();
  let ventas = 0;
  let posteriores = 0;
  let desde = null;
  let hasta = null;

  for (const { data } of hojas) {
    const fila = data.findIndex((f) => f?.some((c) => texto(c) === 'Tdoc') && f.some((c) => texto(c) === 'Est'));
    if (fila < 0) continue;
    const enc = data[fila].map(texto);
    const i = Object.fromEntries(['Tdoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Unidad', 'FPago', 'Linea', 'Marca', 'Est'].map((c) => [c, enc.indexOf(c)]));
    // Las columnas de trabajo van siempre después de Est; en algunas hojas no llevan encabezado.
    const [pv, c1, c2, obs] = [1, 2, 3, 6].map((n) => i.Est + n);

    let bloque = [];
    const cerrarBloque = (nivel) => {
      for (const { p, periodo, monto } of bloque) if (nivel) contar(p.comisiones[nivel], periodo, monto);
      bloque = [];
    };
    for (const f of data.slice(fila + 1)) {
      if (!f) continue;
      const tipo = texto(f[i.Tdoc]);
      if (!TIPOS_DOC[tipo]) {
        const nivel = f.map((c) => /^CUOTA ([12])$/.exec(texto(c))?.[1]).find(Boolean);
        if (nivel) cerrarBloque(nivel);
        else if (tipo === 'Tdoc') cerrarBloque(null);
        continue;
      }
      const fecha = aFechaIso(f[i.Fecha]);
      const codigo = texto(f[i.Codigo]);
      if (!fecha || !codigo) continue;
      if (limite && fecha > limite) { posteriores += 1; continue; }
      ventas += 1;
      if (!desde || fecha < desde) desde = fecha;
      if (!hasta || fecha > hasta) hasta = fecha;
      if (tipo === 'NC' || !esProducto(codigo)) continue;
      const periodo = periodoDeFecha(fecha).id;
      if (!acumulado.has(codigo)) acumulado.set(codigo, { fecha: '', precios: new Map(), comisiones: { 1: new Map(), 2: new Map(), provis: new Map() } });
      const p = acumulado.get(codigo);
      if (fecha >= p.fecha) {
        Object.assign(p, { fecha, descripcion: texto(f[i['Descripcion del Articulo']]), unidad: texto(f[i.Unidad]), linea: texto(f[i.Linea]), marca: texto(f[i.Marca]) });
      }
      if (!esMonto(f[pv]) || f[pv] <= 0) continue;
      contar(p.precios, periodo, precioSinRecargo(f[pv], f[i.FPago]));
      // Las ventas marcadas PR son ventas Provis: su comisión no depende del nivel y va aparte.
      const comision = (esMonto(f[c1]) ? f[c1] : 0) + (esMonto(f[c2]) ? f[c2] : 0);
      if (!/^PR\b/i.test(texto(f[obs]))) bloque.push({ p, periodo, monto: aCent(comision) });
      else if (aCent(comision) > 0) contar(p.comisiones.provis, periodo, aCent(comision));
    }
  }
  if (!ventas && posteriores) return { productos: [], ventas: 0, error: 'El Excel solo tiene ventas posteriores a este periodo. Elige uno que incluya sus ventas o las de periodos anteriores.' };
  if (!ventas) return { productos: [], ventas: 0, ajeno: true, error: 'El archivo no es el Excel de comisiones ni una lista de precios. El primero tiene una hoja por vendedor. La segunda, las columnas Código, P1, P2 y P3.' };

  const productos = [];
  for (const [codigo, p] of acumulado) {
    const precio = masReciente(p.precios);
    const n1 = masReciente(p.comisiones[1]);
    const n2 = masReciente(p.comisiones[2]);
    if (!precio) continue;
    // Una comisión que se pagó en cero es un dato: el producto no comisiona en ese nivel.
    const [comision1, comision2] = [n1, n2].map((n) => n?.valor || null);
    const sinComision = Boolean(n1 || n2) && !comision1 && !comision2;
    // Si solo se vendió con el nivel 2, falta saber cuánto paga el nivel 1.
    const faltaNivel1 = !n1 && comision2 !== null;
    // Una venta Provis usa la Comisión 1; la suya solo se guarda si es otra.
    const nProvis = masReciente(p.comisiones.provis);
    const comisionProvis = nProvis && nProvis.valor !== comision1 ? nProvis.valor : null;
    productos.push({
      codigo, descripcion: p.descripcion, unidad: p.unidad, marca: p.marca, linea: p.linea,
      precioBase: precio.valor, precioMinimo: null, comision1, comision2, sinComision, ...(comisionProvis ? { comisionProvis } : {}),
      origen: ORIGEN_INICIAL, ventasDeBase: precio.total,
      ...(precio.total < MINIMO_VENTAS || repartido(precio) || repartido(n1) || repartido(n2) || repartido(nProvis) || faltaNivel1 ? { porConfirmar: true } : {}),
    });
  }
  productos.sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'));
  return { productos, ventas, desde, hasta };
}

const CAMPOS = ['precioBase', 'comision1', 'comision2', 'comisionProvis'];

/**
 * Suma la lista inicial a la del periodo. Agrega los productos que faltan y llena los datos
 * vacíos; un precio o una comisión que ya está en la lista no se reemplaza.
 */
export function completarLista(actuales, iniciales) {
  const porCodigo = new Map(iniciales.map((p) => [p.codigo, p]));
  const completados = [];
  const productos = actuales.map((a) => {
    const n = porCodigo.get(a.codigo);
    porCodigo.delete(a.codigo);
    if (!n) return a;
    // Las dos comisiones van juntas: si ya hay una, la otra está vacía a propósito.
    const sinComision = !a.sinComision && (a.comision1 ?? null) === null && (a.comision2 ?? null) === null;
    const llenar = CAMPOS.filter((c) => (a[c] ?? null) === null && (n[c] ?? null) !== null && (c === 'precioBase' || c === 'comisionProvis' || sinComision));
    if (!llenar.length && !(sinComision && n.sinComision)) return a;
    completados.push(a.codigo);
    return { ...a, ...Object.fromEntries(llenar.map((c) => [c, n[c]])), ...(sinComision && n.sinComision ? { sinComision: true } : {}), ...(n.porConfirmar ? { porConfirmar: true, ventasDeBase: n.ventasDeBase } : {}) };
  });
  const nuevos = [...porCodigo.values()];
  return { productos: [...productos, ...nuevos], nuevos, completados: completados.length, sinCambio: actuales.length - completados.length };
}
