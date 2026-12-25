// Listas de precios por periodo (requerimiento, sección 8): logística define precios y
// comisiones que pueden cambiar cada mes. Cada periodo guarda su propia lista, que parte
// de la del periodo anterior; cambiarla no altera los periodos ya calculados.
//
// Dentro de un mismo periodo un producto puede tener varios precios: la lista 52 rige al
// inicio, la 53 desde una semana después y la 54 más adelante. Cada marca o tipo de producto
// tiene su propia lista y cambia en su propia fecha. Por eso cada producto guarda, además de
// los valores con que empieza el periodo, sus vigencias: [{ desde, lista, precioBase, ... }].
// Una venta usa la última vigencia que empezó en su fecha o antes.

import { aCentimos, lecturasDeNumero } from './dinero.js';
import { periodoPorId } from './periodo.js';
import { conArrastre, migrarReglas } from './reglas.js';
import { sinCeros } from './sieerp.js';

export const VERSION_DATOS = 4;

const CAMPOS_COMPARADOS = ['precioBase', 'precioTienda', 'precioMinimo', 'comision1', 'comision2', 'sinComision'];

// Datos que puede cambiar una lista con fecha de vigencia.
export const CAMPOS_VIGENCIA = ['precioBase', 'precioTienda', 'precioMinimo', 'comision1', 'comision2', 'sinComision'];

const porFecha = (a, b) => a.desde.localeCompare(b.desde);

/**
 * Precios y comisiones de un producto para la fecha de una venta. Si rige una lista posterior
 * al inicio del periodo, el resultado trae vigencia: { lista, desde }.
 */
export function preciosEnFecha(producto, fecha) {
  if (!producto?.vigencias?.length) return producto;
  let resultado = producto;
  for (const v of producto.vigencias) {
    if (v.desde > fecha) break;
    if (resultado === producto) resultado = { ...producto };
    for (const c of CAMPOS_VIGENCIA) if (v[c] !== undefined) resultado[c] = v[c];
    resultado.vigencia = { lista: v.lista ?? null, desde: v.desde };
  }
  return resultado;
}

/** El producto con los valores de su última vigencia, sin historial: así queda al cierre del periodo. */
export function alCierre(producto) {
  if (!producto?.vigencias?.length) return producto;
  const { vigencias: _, vigencia: __, ...resto } = preciosEnFecha(producto, '9999-12-31');
  return resto;
}

/** Quita una vigencia (por ejemplo, una lista aplicada por error). */
export function sinVigencia(producto, desde) {
  const vigencias = (producto.vigencias ?? []).filter((v) => v.desde !== desde);
  const { vigencias: _, ...resto } = producto;
  return vigencias.length ? { ...resto, vigencias } : resto;
}

/** Lista de productos que usa un periodo. */
export function productosDelPeriodo(datos, periodo) {
  return periodo?.productos ?? datos?.productos ?? [];
}

const conceptosAlDia = (periodo, config) => (periodo.cierre ? config : { ...config, conceptos: conArrastre(config.conceptos) });

/**
 * v1 → v2: la lista única pasa a cada periodo. v2 → v3: las reglas del cuestionario reemplazan a
 * las provisionales, y queda en el historial. v3 → v4: se agregan los montos que pasan de un periodo a otro;
 * un periodo cerrado conserva los conceptos con que se pagó. Idempotente.
 */
export function migrarDatos(datos) {
  if ((datos.version ?? 1) >= VERSION_DATOS) return datos;
  const { productos = [], ...resto } = datos;
  const cambianReglas = datos.periodos.some((p) => p.config && !p.config.recargos);
  return {
    ...resto,
    version: VERSION_DATOS,
    ...(cambianReglas ? { historial: [...(datos.historial ?? []), { accion: 'actualizar-reglas', origen: 'cuestionario', fecha: new Date().toISOString() }] } : {}),
    periodos: datos.periodos.map((p) => ({
      ...p,
      ...(p.config ? { config: conceptosAlDia(p, migrarReglas(p.config, p.montos)) } : {}),
      productos: p.productos ?? productos.map((x) => ({ ...x })),
    })),
  };
}

/** Periodo nuevo que parte de la configuración y la lista de precios del anterior. */
export function nuevoPeriodoDesde(anterior, idNuevo) {
  return {
    ...periodoPorId(idNuevo),
    estado: 'en-carga',
    config: { ...JSON.parse(JSON.stringify(anterior.config)), conceptos: conArrastre(anterior.config.conceptos).map((c) => ({ ...c })) },
    montos: {},
    lineas: [],
    // El periodo nuevo empieza con los precios con que terminó el anterior.
    productos: (anterior.productos ?? []).map((p) => ({ ...alCierre(p) })),
  };
}

const igual = (a, b) => (a ?? null) === (b ?? null);

/**
 * Diferencias entre la lista de un periodo y la del anterior.
 * @returns {{ nuevos: object[], retirados: object[], cambios: {codigo, descripcion, campos: {campo, antes, despues}[]}[], sinCambio: number }}
 */
export function compararListas(anteriores = [], actuales = []) {
  const antes = new Map(anteriores.map((p) => [p.codigo, p]));
  const ahora = new Map(actuales.map((p) => [p.codigo, p]));
  const cambios = [];
  let sinCambio = 0;
  for (const p of actuales) {
    const a = antes.get(p.codigo);
    if (!a) continue;
    const campos = CAMPOS_COMPARADOS.filter((c) => !igual(a[c], p[c])).map((c) => ({ campo: c, antes: a[c] ?? null, despues: p[c] ?? null }));
    if (campos.length) cambios.push({ codigo: p.codigo, descripcion: p.descripcion, campos });
    else sinCambio += 1;
  }
  return {
    nuevos: actuales.filter((p) => !antes.has(p.codigo)),
    retirados: anteriores.filter((p) => !ahora.has(p.codigo)),
    cambios,
    sinCambio,
  };
}

/* ───────── Lectura del archivo de logística ───────── */

const normalizar = (v) => String(v ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

const COLUMNAS = [
  ['codigo', /^codigos?$/],
  ['sap', /^sap$/],
  ['descripcion', /^(producto|descripcion.*|articulo)$/],
  ['formato', /^formato$/],
  ['p1', /^p1$/],
  ['p2', /^p2$/],
  ['p3', /^p3$/],
  ['c1', /^c1$/],
  ['c2', /^c2$/],
  ['comi', /^comi(sion)?$/],
];

/** Número de una celda, null si está vacía o solo tiene un guion, NaN si no se entiende. En un monto, «1,250» son miles. */
function numeroDe(v) {
  if (/^\s*[-–—]\s*$/.test(String(v ?? ''))) return null;
  return lecturasDeNumero(v).at(-1) ?? null;
}

const MONTOS = ['p1', 'p2', 'p3', 'c1', 'c2', 'comi'];

function codigoDe(v) {
  const t = String(v ?? '').trim();
  return t === '' || t === '0' ? null : t;
}

/**
 * Lee una lista de precios como la envía logística (un comunicado por proveedor).
 * @param filas filas del Excel como arreglos de celdas
 * @returns {{ titulo: string, detalle: string[], columnas: string[], items: object[], errores: {fila, mensaje}[] }}
 */
export function leerListaPrecios(filas) {
  const idxEncabezado = filas.findIndex((f) => Array.isArray(f) && f.some((c) => normalizar(c) === 'p1'));
  if (idxEncabezado < 0) {
    const deVentas = filas.some((f) => Array.isArray(f) && f.some((c) => normalizar(c) === 'tdoc'));
    return { titulo: '', detalle: [], columnas: [], items: [], errores: [{ fila: 0, mensaje: deVentas
      ? 'Este archivo tiene ventas de SIEERP. Se carga en "Carga de ventas".'
      : 'El archivo no tiene la columna P1. Revisa que sea la lista de precios que envió logística.' }] };
  }
  const encabezado = filas[idxEncabezado].map(normalizar);
  const col = {};
  for (const [campo, patron] of COLUMNAS) {
    const i = encabezado.findIndex((h) => patron.test(h));
    if (i >= 0) col[campo] = i;
  }
  // Sin el precio público, el mínimo pasaría a ser el precio real de cada producto.
  const falta = [['p3', 'P3 (precio público)'], ['descripcion', 'Producto o Descripción']].find(([c]) => col[c] === undefined)
    ?? (col.codigo === undefined && col.sap === undefined ? ['codigo', 'Código o SAP'] : null);
  if (falta) return { titulo: '', detalle: [], columnas: Object.keys(col), items: [], errores: [{ fila: 0, mensaje: `Falta la columna ${falta[1]}. Pide el archivo a logística otra vez o corrige el nombre de la columna en Excel.` }] };
  const textos = filas.slice(0, idxEncabezado).map((f) => (f ?? []).find((c) => c !== null && String(c).trim() !== '')).filter(Boolean).map((t) => String(t).replace(/\s+/g, ' ').trim());
  const items = [];
  const errores = [];
  for (let i = idxEncabezado + 1; i < filas.length; i += 1) {
    const f = filas[i] ?? [];
    const descripcion = col.descripcion !== undefined ? String(f[col.descripcion] ?? '').trim() : '';
    const p1 = numeroDe(f[col.p1]);
    if (!descripcion && p1 === null) continue;
    if (!descripcion || p1 === null) {
      // Notas al pie o títulos de sección. Con código y precio público es un producto al que le falta el P1.
      const conCodigo = [col.codigo, col.sap].some((c) => c !== undefined && codigoDe(f[c]));
      if (descripcion && conCodigo && numeroDe(f[col.p3])) errores.push({ fila: i + 1, mensaje: `"${descripcion}" no tiene precio mínimo (P1).` });
      continue;
    }
    const ilegible = MONTOS.find((c) => col[c] !== undefined && Number.isNaN(numeroDe(f[col[c]])));
    if (ilegible) { errores.push({ fila: i + 1, mensaje: `${ilegible.startsWith('p') ? `El precio ${ilegible.toUpperCase()}` : 'La comisión'} de "${descripcion}" no es un número: "${String(f[col[ilegible]]).trim()}".` }); continue; }
    const precio = (campo) => (col[campo] === undefined ? undefined : aCentimos(numeroDe(f[col[campo]])));
    if (precio('p3') === null) { errores.push({ fila: i + 1, mensaje: `"${descripcion}" no tiene precio público (P3).` }); continue; }
    const comision = precio;
    items.push({
      fila: i + 1,
      codigo: col.codigo === undefined ? null : codigoDe(f[col.codigo]),
      sap: col.sap === undefined ? null : codigoDe(f[col.sap]),
      descripcion,
      formato: col.formato === undefined ? null : String(f[col.formato] ?? '').trim() || null,
      p1: precio('p1'), p2: precio('p2'), p3: precio('p3'),
      comision1: col.comi !== undefined ? comision('comi') : comision('c1'),
      comision2: col.comi !== undefined ? null : comision('c2'),
      traeComisiones: col.comi !== undefined || col.c1 !== undefined || col.c2 !== undefined,
    });
  }
  // Un producto repetido con precios distintos no dice cuál vale: no se aplica ninguno.
  const porProducto = new Map();
  for (const it of items) {
    const clave = it.codigo ? `c${sinCeros(it.codigo)}` : it.sap ? `s${sinCeros(it.sap)}` : null;
    if (clave) porProducto.set(clave, [...(porProducto.get(clave) ?? []), it]);
  }
  const montos = (it) => [it.p1, it.p2, it.p3, it.comision1, it.comision2].join('|');
  const descartados = new Set();
  for (const grupo of porProducto.values()) {
    if (grupo.every((it) => montos(it) === montos(grupo[0]))) { grupo.slice(1).forEach((it) => descartados.add(it)); continue; }
    grupo.forEach((it) => descartados.add(it));
    errores.push({ fila: grupo[1].fila, mensaje: `"${grupo[1].descripcion}" figura también en la fila ${grupo[0].fila} con otro precio o comisión.` });
  }
  return {
    titulo: textos[0] ?? 'Lista de precios',
    detalle: textos.slice(1),
    comunicado: datosDelComunicado(textos),
    columnas: Object.keys(col),
    items: items.filter((it) => !descartados.has(it)),
    errores: errores.sort((a, b) => a.fila - b.fila),
  };
}

/** Lee la hoja del archivo que tiene precios. Con precios en varias hojas no se sabe cuál rige, y se pide una sola. */
export function leerHojasDePrecios(hojas) {
  const conPrecios = hojas.filter(({ data }) => data.some((f) => f?.some((c) => normalizar(c) === 'p1')));
  if (conPrecios.length > 1) {
    return { titulo: '', detalle: [], columnas: [], items: [], errores: [{ fila: 0, mensaje: `El archivo tiene precios en ${conPrecios.length} hojas. Guarda cada hoja en un Excel aparte y aplícalas una por una.` }] };
  }
  return leerListaPrecios(conPrecios[0]?.data ?? hojas.flatMap(({ data }) => data));
}

/* ───────── Datos del comunicado: número, lista que reemplaza y fecha de vigencia ───────── */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');

function mesDe(texto) {
  const t = normalizar(texto);
  if (t === 'septiembre') return 9;
  const i = MESES.findIndex((m) => m === t || (t.length >= 3 && m.startsWith(t)));
  return i < 0 ? null : i + 1;
}

/**
 * Lee lo que dicen los textos del comunicado (y el nombre del archivo):
 * «COMUNICADO N°61 - 2026», «REEMPLAZA AL COMUNICADO 51 / VIGENTE DESDE EL 11 SETIEMBRE».
 * @returns {{ numero: string|null, anio: number|null, reemplaza: string|null, vigente: {dia, mes, anio}|null }}
 */
export function datosDelComunicado(textos = [], nombreArchivo = '') {
  const todo = [...textos, nombreArchivo].map((t) => normalizar(t).replace(/\s+/g, ' ')).join(' | ');
  const num = /comunicado\s*n?\s*[°º.]?\s*(\d+)(?:\s*-\s*(\d{4}))?/.exec(todo);
  const reemplaza = /reemplaza\s+(?:al?\s+)?(?:comunicado|lista)?\s*n?\s*[°º.]?\s*(\d+)/.exec(todo);
  const vig = /vigente\s+(?:desde\s+)?(?:el\s+)?(\d{1,2})\s+(?:de\s+)?([a-z]+)(?:\s+(?:de(?:l)?\s+)?(\d{4}))?/.exec(todo);
  const mes = vig ? mesDe(vig[2]) : null;
  const anio = num?.[2] ? Number(num[2]) : null;
  return {
    numero: num ? num[1] : null,
    anio,
    reemplaza: reemplaza ? reemplaza[1] : null,
    vigente: vig && mes ? { dia: Number(vig[1]), mes, anio: vig[3] ? Number(vig[3]) : anio } : null,
  };
}

/**
 * Fecha ISO de vigencia más probable para un periodo: si el comunicado no dice el año,
 * se toma el que deja la fecha más cerca del periodo.
 */
export function fechaDeVigencia(vigente, periodo) {
  if (!vigente) return null;
  const candidatos = vigente.anio
    ? [vigente.anio]
    : [...new Set([Number(periodo.desde.slice(0, 4)), Number(periodo.hasta.slice(0, 4))])];
  const fechas = candidatos.map((a) => `${a}-${dos(vigente.mes)}-${dos(vigente.dia)}`);
  const distancia = (f) => {
    if (f < periodo.desde) return Date.parse(periodo.desde) - Date.parse(f);
    if (f > periodo.hasta) return Date.parse(f) - Date.parse(periodo.hasta);
    return 0;
  };
  return fechas.sort((a, b) => distancia(a) - distancia(b))[0];
}

/**
 * Aplica una lista de logística a los productos de un periodo.
 * Empareja por código; si la fila no trae código, por código SAP. Los productos que no
 * están en el archivo quedan igual (cada archivo cubre una marca o línea).
 *
 * Los tres precios de la lista se guardan: P3 (público) es el precio base, P2 el de tienda y
 * P1 (contado al por mayor) el precio mínimo. El escalón en que se vende decide la comisión.
 *
 * Si la lista rige desde una fecha posterior al inicio del periodo, no reemplaza los precios:
 * los agrega como vigencia, y las ventas anteriores a esa fecha conservan los que tenían.
 * @param opciones { origen: string, desde?: 'AAAA-MM-DD', inicioPeriodo?: 'AAAA-MM-DD' }
 */
export function aplicarListaPrecios(productos, lista, { origen = '', desde = null, inicioPeriodo = null } = {}) {
  const conFecha = Boolean(desde && inicioPeriodo && desde > inicioPeriodo);
  const porCodigo = new Map(productos.map((p) => [p.codigo, p]));
  // Excel puede quitar los ceros a la izquierda del código. Si dos productos solo difieren en los ceros, no se adivina.
  const porCodigoSinCeros = new Map();
  for (const p of productos) porCodigoSinCeros.set(sinCeros(p.codigo), porCodigoSinCeros.has(sinCeros(p.codigo)) ? null : p);
  const porSap = new Map(productos.filter((p) => p.sap).map((p) => [String(p.sap), p]));
  const resultado = new Map(productos.map((p) => [p.codigo, p]));
  const actualizados = [];
  const nuevos = [];
  const sinEmparejar = [];

  for (const item of lista.items) {
    const existente = (item.codigo && (porCodigo.get(item.codigo) ?? porCodigoSinCeros.get(sinCeros(item.codigo)))) || (item.sap && porSap.get(String(item.sap))) || null;
    const precios = {
      precioBase: item.p3 ?? item.p2 ?? item.p1 ?? null,
      precioTienda: item.p2 ?? null,
      precioMinimo: item.p1 ?? null,
    };
    const comisiones = item.traeComisiones
      ? { comision1: item.comision1 ?? null, comision2: item.comision2 ?? null, sinComision: false }
      : {};
    if (existente && conFecha) {
      const vigencia = { desde, lista: origen, ...precios, ...comisiones };
      const vigencias = [...(existente.vigencias ?? []).filter((v) => v.desde !== desde), vigencia].sort(porFecha);
      resultado.set(existente.codigo, { ...existente, vigencias, ...(item.sap ? { sap: String(item.sap) } : {}) });
      actualizados.push(existente.codigo);
    } else if (existente) {
      resultado.set(existente.codigo, {
        ...existente,
        ...precios,
        ...comisiones,
        ...(item.sap ? { sap: String(item.sap) } : {}),
        origen,
      });
      actualizados.push(existente.codigo);
    } else if (item.codigo) {
      const nuevo = {
        codigo: item.codigo,
        descripcion: item.descripcion,
        unidad: 'UND',
        linea: '',
        marca: '',
        ...precios,
        comision1: null,
        comision2: null,
        sinComision: false,
        ...comisiones,
        ...(item.sap ? { sap: String(item.sap) } : {}),
        origen,
      };
      resultado.set(item.codigo, nuevo);
      nuevos.push(item.codigo);
    } else {
      sinEmparejar.push(item);
    }
  }
  return { productos: [...resultado.values()], actualizados, nuevos, sinEmparejar };
}

/**
 * Listas con fecha que rigen dentro del periodo, agrupadas por lista y fecha, en orden.
 * @returns {{ lista: string, desde: string, productos: number }[]}
 */
export function cambiosDentroDelPeriodo(productos) {
  const m = new Map();
  for (const p of productos) {
    for (const v of p.vigencias ?? []) {
      const clave = `${v.desde}|${v.lista ?? ''}`;
      const g = m.get(clave) ?? { lista: v.lista || 'Lista sin nombre', desde: v.desde, productos: 0 };
      g.productos += 1;
      m.set(clave, g);
    }
  }
  return [...m.values()].sort((a, b) => porFecha(a, b) || a.lista.localeCompare(b.lista));
}

/** Resumen en palabras de un cambio de lista: «3 productos cambiaron y 2 son nuevos». */
export function resumenCambios({ cambios, nuevos }) {
  const partes = [];
  if (cambios) partes.push(`${cambios} ${cambios === 1 ? 'producto cambió' : 'productos cambiaron'}`);
  if (nuevos) partes.push(`${nuevos} ${nuevos === 1 ? 'es nuevo' : 'son nuevos'}`);
  return partes.length ? partes.join(' y ') : 'no hubo cambios';
}
