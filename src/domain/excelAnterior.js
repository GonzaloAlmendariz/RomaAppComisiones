// Pagos de un Excel de comisiones ya hecho, para compararlos con los de la app. No cambia ningún dato.
//
// Ese Excel tiene una hoja por vendedor. En cada una, los periodos van uno debajo de otro: las ventas con sus
// columnas de trabajo (después de «Est»: precio real, dos comisiones, comisión, sobreprecio y observaciones) y
// al pie la liquidación, con el rótulo en una columna y el monto bajo la comisión.

import { columnaDeObservaciones, esMarcaPR } from './marcaProvis.js';
import { periodoDeFecha } from './periodo.js';
import { CONCEPTOS_PREDETERMINADOS } from './reglas.js';
import { aFechaIso, TIPOS_DOC } from './sieerp.js';

const texto = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const esMonto = (v) => typeof v === 'number' && Number.isFinite(v);
const aCent = (v) => Math.round(v * 100);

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
  const obs = columnaDeObservaciones(nombres.map((n) => n.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '')), nombres.indexOf('Est'));
  return Object.fromEntries([...['Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Cantidad', 'cdVend', 'NOMBRE_VENDEDOR', 'Est'].map((c) => [c, nombres.indexOf(c)]), ['obs', obs]]);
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
        precioReal: esMonto(f[pv]) ? aCent(f[pv]) : null, comision: esMonto(f[com]) ? aCent(f[com]) : 0, marcaPR: esMarcaPR(f[columnas.obs]),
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

/** Los periodos que trae el Excel, del más reciente al más antiguo. */
export const periodosDelExcel = (pagos) => [...new Set(pagos.map((p) => p.periodo))].sort().reverse();
