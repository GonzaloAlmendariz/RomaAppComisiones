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
import { FORMATOS, letraDe, reconocerColumnas } from './formatos.js';
import { periodoPorId, sumarDias } from './periodo.js';
import { conArrastre, migrarReglas, sinAjustes } from './reglas.js';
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

/**
 * Cambia precios o comisiones de un solo producto, en uno de los precios del periodo.
 * - Corregir: los montos estaban mal desde que se registraron. Se reemplazan en ese precio y las ventas que lo
 *   usan se vuelven a calcular. Un monto que un cambio posterior no menciona también toma el valor corregido.
 * - Nuevo: los montos cambian desde una fecha. Las ventas anteriores conservan los que tenían.
 * @param valores { precioBase, precioTienda, precioMinimo, comision1, comision2, sinComision }
 * @param opciones { desde: fecha del precio que se corrige o del nuevo, null si es el del inicio; nuevo; lista }
 */
export function cambiarPrecio(producto, valores, { desde = null, nuevo = false, lista = '' } = {}) {
  const actual = desde ? preciosEnFecha(producto, desde) : producto;
  const distinto = (c) => (c === 'sinComision' ? Boolean(actual[c]) !== Boolean(valores[c]) : !igual(actual[c], valores[c]));
  const campos = Object.fromEntries(CAMPOS_VIGENCIA.filter(distinto).map((c) => [c, valores[c] ?? (c === 'sinComision' ? false : null)]));
  if (!desde) return { ...producto, ...campos };
  const vigencias = producto.vigencias ?? [];
  if (!nuevo) return { ...producto, vigencias: vigencias.map((v) => (v.desde === desde ? { ...v, ...campos } : v)) };
  return { ...producto, vigencias: [...vigencias.filter((v) => v.desde !== desde), { desde, lista, ...campos }].sort(porFecha) };
}

/** Último día en que rige cada precio del producto: null si llega al final del periodo. */
export function precioRigeHasta(producto, desde) {
  const siguiente = (producto?.vigencias ?? []).find((v) => v.desde > (desde ?? ''));
  return siguiente ? sumarDias(siguiente.desde, -1) : null;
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
    config: { ...JSON.parse(JSON.stringify(anterior.config)), conceptos: conArrastre(sinAjustes(anterior.config.conceptos)).map((c) => ({ ...c })) },
    montos: {},
    // De qué periodo vienen las cuotas, para pedir que se confirmen (cuotasPorConfirmar.js).
    ...(Object.keys(anterior.config.cuotas ?? {}).length && anterior.id ? { cuotasDe: anterior.id } : {}),
    lineas: [],
    // El periodo nuevo empieza con los precios con que terminó el anterior.
    productos: (anterior.productos ?? []).map((p) => ({ ...alCierre(p) })),
    ...(paquetesAlCierre(anterior).length ? { paquetes: paquetesAlCierre(anterior).map((p) => ({ ...p, desde: periodoPorId(idNuevo).desde })) } : {}),
    // El comunicado no dice hasta cuándo valen sus promociones: se citan también en el periodo que sigue.
    ...(anterior.promociones?.some((p) => !p.heredada) ? { promociones: anterior.promociones.filter((p) => !p.heredada).map((p) => ({ ...p, heredada: true })) } : {}),
  };
}

/* ───────── Paquetes: varios productos que se venden juntos con una sola comisión ───────── */

export const paquetesAlCierre = (periodo) => (periodo.paquetes ?? []).filter((p) => !p.hasta);

/**
 * Paquetes que rigen en la fecha de una venta.
 * @returns [{ id, lista, desde, hasta?, comision1, comision2, productos: [{ codigo, precioBase, precioTienda, precioMinimo }] }]
 */
export const paquetesEnFecha = (periodo, fecha) => (periodo.paquetes ?? []).filter((p) => p.desde <= fecha && (!p.hasta || fecha <= p.hasta));

/**
 * Los paquetes de un periodo después de aplicar una lista. Los anteriores que comparten un producto con ella
 * dejan de regir desde su fecha; los de otras marcas siguen.
 * @param resultado lo que devuelve aplicarListaPrecios
 */
export function paquetesConLista(previos = [], resultado, { origen = '', desde }) {
  const enLista = new Set([...resultado.actualizados, ...resultado.nuevos, ...resultado.paquetes.flatMap((p) => p.productos.map((x) => x.codigo))]);
  const siguen = previos.flatMap((p) => {
    if ((p.hasta && p.hasta < desde) || !p.productos.some((x) => enLista.has(x.codigo))) return [p];
    return p.desde < desde ? [{ ...p, hasta: sumarDias(desde, -1) }] : [];
  });
  return [...siguen, ...resultado.paquetes.map((p) => ({ id: `${desde}|${p.productos.map((x) => x.codigo).sort().join('+')}`, lista: origen, desde, ...p }))];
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

const PRECIOS = ['p1', 'p2', 'p3'];

/** Un encabezado de lista de precios: dos precios, o uno junto al código o al nombre del producto. */
export function esListaDePrecios(fila) {
  if (!Array.isArray(fila)) return false;
  const campos = new Set(reconocerColumnas('precios', fila).campos);
  const precios = PRECIOS.filter((c) => campos.has(c)).length;
  return precios > 1 || (precios === 1 && ['codigo', 'sap', 'descripcion'].some((c) => campos.has(c)));
}

/**
 * Columnas de la lista: { campo: posición }. Con celdas combinadas, «Código» y «Producto» pueden estar en la
 * fila de arriba de «P1»: un encabezado vacío toma el de esa fila.
 */
function columnasDePrecios(filas, i) {
  const largo = Math.max(filas[i].length, filas[i - 1]?.length ?? 0);
  const encabezado = Array.from({ length: largo }, (_, c) => (String(filas[i][c] ?? '').trim() ? filas[i][c] : filas[i - 1]?.[c] ?? null));
  const { campos, equivalentes, dudosas } = reconocerColumnas('precios', encabezado);
  const col = {};
  campos.forEach((campo, c) => { if (campo && !(campo in col)) col[campo] = c; });
  return { col, encabezado, equivalentes, dudosas };
}

const nombreDeColumna = (campo) => { const c = FORMATOS.precios.columnas.find((x) => x.campo === campo); return c.dato ? `"${c.columna}" (${c.dato.toLowerCase()})` : `"${c.columna}"`; };
const enLista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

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

/** Título de una promoción o combo: sus precios valen solo dentro del paquete. */
const esTituloDePromocion = (t) => /^[^a-z]*(promocion|promo|combo|paquete|pack|oferta)(es|s)?\b/.test(normalizar(t));
const VENTA_EN_PAQUETE = /se vende(n)? (solo )?(todo )?el paquete|no (se vende )?por separado/;

/** Encabezado de los productos que forman un paquete: código y descripción, sin precios. */
function esEncabezadoDeComponentes(fila) {
  if (!Array.isArray(fila)) return false;
  const campos = new Set(reconocerColumnas('precios', fila).campos);
  return ['codigo', 'sap', 'descripcion'].filter((c) => campos.has(c)).length > 1 && !PRECIOS.some((c) => campos.has(c));
}

/**
 * Separa la hoja en bloques. Cada encabezado abre uno con sus propias columnas: un comunicado puede traer varias
 * promociones antes de la lista, y cada una con un orden distinto.
 * @returns [{ inicio, encabezado, promocion: string|null, filas: { i, f }[] }]
 */
function bloquesDe(filas) {
  const bloques = [];
  let titulo = null; // promoción anunciada después de los últimos datos
  let actual = null;
  filas.forEach((fila, i) => {
    const f = fila ?? [];
    if (esListaDePrecios(f)) {
      actual = { inicio: i, promocion: titulo, componentes: false, filas: [], ...columnasDePrecios(filas, i) };
      bloques.push(actual);
      return;
    }
    // En un encabezado de dos filas, la de arriba trae «Código» y «Producto» y la de abajo, los precios.
    if (esEncabezadoDeComponentes(f) && !esListaDePrecios(filas[i + 1])) { if (actual) actual.componentes = true; return; }
    const textos = f.filter((c) => typeof c === 'string' && c.trim());
    const numeros = f.filter((c) => typeof c === 'number');
    const anuncio = !numeros.length && textos.length === 1 && esTituloDePromocion(textos[0]) ? textos[0].replace(/\s+/g, ' ').trim() : null;
    if (anuncio) {
      titulo = anuncio;
      // Una promoción sin encabezado propio sigue con las columnas del bloque en que está.
      if (actual) { actual = { ...actual, inicio: i, promocion: titulo, componentes: false, filas: [] }; bloques.push(actual); }
      return;
    }
    if (!actual) return;
    if (textos.some((t) => VENTA_EN_PAQUETE.test(normalizar(t)))) actual.promocion ??= 'Paquete';
    if (numeros.length) titulo = null;
    if (!actual.componentes) actual.filas.push({ i, f });
  });
  return bloques.filter((b) => b.filas.length || !b.promocion);
}

/** Un código SAP lleva cifras y no tiene espacios. Lo demás es una marca o una nota escrita en esa columna. */
const sapDe = (v) => { const t = codigoDe(v); return t && /\d/.test(t) && !/\s/.test(t) ? t : null; };

/** Dato al que se parece un encabezado que no se usa: «P1 NUEVO» → p1. Uno anterior o una diferencia no compite con el vigente. */
function campoParecido(encabezado) {
  const t = normalizar(encabezado);
  if (/%|\b(anterior|antes|antigu[oa]|dif|diferencia|var|variacion)\b/.test(t)) return null;
  const nombrados = new Set([...t.matchAll(/\b([pc][123])\b/g)].map((m) => m[1]));
  if (/\bprecio minimo\b/.test(t)) nombrados.add('p1');
  if (/\bprecio (de )?tienda\b/.test(t)) nombrados.add('p2');
  if (/\bprecio publico\b/.test(t)) nombrados.add('p3');
  if (/\bcom(i|ision|isiones)?\b/.test(t)) nombrados.add(/\b2\b/.test(t) ? 'c2' : 'c1');
  return nombrados.size === 1 ? [...nombrados][0] : null;
}

const NOMBRA_MONTO = /\b([pc]\d|precios?|com|comi|comision(es)?|oferta)\b/;

/**
 * Columnas de montos que la lectura no usa. Si una trae otros valores para un dato que sí se lee, no se sabe
 * cuál rige y se dice en `enConflicto`; las demás van en `sinUsar`.
 */
function columnasSinUsar({ col, encabezado, filas }) {
  const usadas = new Set(Object.values(col));
  const posicion = { ...col, c1: col.comi ?? col.c1 };
  const enConflicto = new Map();
  const sinUsar = [];
  const revisar = (c, campo, nombre) => {
    const valores = filas.map(({ f }) => [numeroDe(f[c]), campo && posicion[campo] !== undefined ? numeroDe(f[posicion[campo]]) : null]);
    if (!valores.some(([v]) => Number.isFinite(v))) return;
    if (!campo || posicion[campo] === undefined) sinUsar.push(nombre);
    else if (valores.some(([v, usado]) => Number.isFinite(v) && v !== usado)) enConflicto.set(campo, [...(enConflicto.get(campo) ?? []), c]);
  };
  encabezado.forEach((celda, c) => {
    if (typeof celda !== 'string' || (usadas.has(c) && c !== col.c1)) return;
    if (c === posicion.c1 || !NOMBRA_MONTO.test(normalizar(celda))) return;
    revisar(c, campoParecido(celda), celda.replace(/\s+/g, ' ').trim());
  });
  const rotulo = (c) => `"${encabezado[c].replace(/\s+/g, ' ').trim()}" (columna ${letraDe(c)})`;
  return { sinUsar, enConflicto: [...enConflicto].map(([campo, cs]) => ({ campo, nombres: [posicion[campo], ...cs].map(rotulo) })) };
}

/** Lo que impide leer un bloque, o null. */
function impedimentoDe({ col, encabezado, dudosas, enConflicto }) {
  if (dudosas.length) return dudosas.map((d) => `Hay más de una columna para ${nombreDeColumna(d.campo)}: ${enLista(d.nombres.map((n) => `"${n}"`))}. Deja solo la correcta y vuelve a elegir el archivo.`).join(' ');
  // Sin el precio público, el mínimo pasaría a ser el precio real de cada producto.
  const faltan = ['p1', 'p3', 'descripcion'].filter((c) => col[c] === undefined);
  if (col.codigo === undefined && col.sap === undefined) faltan.unshift('codigo');
  if (!faltan.length) {
    return enConflicto.length ? `${enConflicto.map((d) => `Hay más de una columna con montos para ${nombreDeColumna(d.campo)}: ${enLista(d.nombres)}.`).join(' ')} Deja en el Excel solo las que rigen, con los nombres P1, P2, P3, C1 y C2, y vuelve a elegirlo.` : null;
  }
  const usadas = new Set(Object.values(col));
  const sobran = encabezado.filter((c, i) => typeof c === 'string' && c.trim() && !usadas.has(i)).map((c) => `"${c.replace(/\s+/g, ' ').trim()}"`);
  return `${faltan.length === 1 ? 'Falta la columna' : 'Faltan las columnas'} ${enLista(faltan.map(nombreDeColumna))}. Corrige el nombre en Excel o pide el archivo a logística otra vez.${sobran.length ? ` Columnas que no se reconocen: ${enLista(sobran.slice(0, 12))}.` : ''}`;
}

/** La fila del total lleva una nota en lugar del nombre: «*SE VENDE TODO EL PAQUETE». */
const esNotaDePaquete = (f) => f.some((c) => typeof c === 'string' && VENTA_EN_PAQUETE.test(normalizar(c)));

/** Productos y precios de un bloque que no se aplica, para mostrarlos. */
function resumenDeBloque({ col, filas, promocion }) {
  const monto = (f, c) => { const n = col[c] === undefined ? null : numeroDe(f[col[c]]); return n === null || Number.isNaN(n) ? null : aCentimos(n); };
  return {
    titulo: promocion,
    filas: filas.map(({ i, f }) => ({
      fila: i + 1, codigo: col.codigo === undefined || esNotaDePaquete(f) ? null : codigoDe(f[col.codigo]),
      descripcion: col.descripcion === undefined ? '' : esNotaDePaquete(f) ? 'Paquete completo' : String(f[col.descripcion] ?? '').replace(/\s+/g, ' ').trim(),
      p1: monto(f, 'p1'), p2: monto(f, 'p2'), p3: monto(f, 'p3'),
    })).filter((x) => x.descripcion && x.p3 !== null),
  };
}

/** Los productos de un bloque, y las filas que no se pueden aplicar. */
function productosDeBloque({ col, filas }, combinadas) {
  // Un código SAP es de un solo producto: el que abarca varias filas no identifica a ninguno.
  const sapCompartido = combinadas.map((r) => r.split(':').map(posicionDe)).filter(([a, b]) => a && b && a[1] < b[1] && a[0] <= col.sap && col.sap <= b[0]);
  const items = [];
  const errores = [];
  for (const { i, f } of filas) {
    const suCodigo = col.codigo === undefined ? null : codigoDe(f[col.codigo]);
    const celda = (campo) => (col[campo] === undefined ? {} : { celda: `${letraDe(col[campo])}${i + 1}` });
    const descripcion = String(f[col.descripcion] ?? '').trim();
    const p1 = numeroDe(f[col.p1]);
    if (!descripcion && p1 === null) continue;
    if (!descripcion || p1 === null) {
      // Notas al pie o títulos de sección. Con código y precio público es un producto al que le falta el P1.
      const conCodigo = [col.codigo, col.sap].some((c) => c !== undefined && codigoDe(f[c]));
      if (descripcion && conCodigo && numeroDe(f[col.p3])) errores.push({ fila: i + 1, codigo: suCodigo, ...celda('p1'), mensaje: `"${descripcion}" no tiene precio mínimo (P1).` });
      continue;
    }
    const ilegible = MONTOS.find((c) => col[c] !== undefined && Number.isNaN(numeroDe(f[col[c]])));
    if (ilegible) { errores.push({ fila: i + 1, codigo: suCodigo, ...celda(ilegible), mensaje: `${ilegible.startsWith('p') ? `El precio ${ilegible.toUpperCase()}` : 'La comisión'} de "${descripcion}" no es un número: "${String(f[col[ilegible]]).trim()}". Escribe solo la cifra, por ejemplo 27.90.` }); continue; }
    const monto = (campo) => (col[campo] === undefined ? undefined : aCentimos(numeroDe(f[col[campo]])));
    if (monto('p3') === null) { errores.push({ fila: i + 1, codigo: suCodigo, ...celda('p3'), mensaje: `"${descripcion}" no tiene precio público (P3).` }); continue; }
    const comisiones = [monto(col.comi !== undefined ? 'comi' : 'c1'), monto('c2')];
    items.push({
      fila: i + 1,
      codigo: suCodigo,
      sap: col.sap === undefined || sapCompartido.some(([a, b]) => i >= a[1] && i <= b[1]) ? null : sapDe(f[col.sap]),
      descripcion,
      formato: col.formato === undefined ? null : String(f[col.formato] ?? '').trim() || null,
      p1: monto('p1'), p2: monto('p2'), p3: monto('p3'),
      comision1: comisiones[0] ?? null,
      comision2: comisiones[1] ?? null,
      traeComisiones: comisiones.some((c) => c !== null && c !== undefined),
      // La lista tiene la columna de comisión y la celda está vacía: el producto no la paga.
      comisionVacia: comisiones.some((c) => c === null) && comisiones.every((c) => c === null || c === undefined),
    });
  }
  return { items, errores };
}

/**
 * Lee una lista de precios como la envía logística (un comunicado por proveedor).
 * @param filas filas del Excel como arreglos de celdas, con las combinadas ya repetidas (conCombinadas)
 * @param combinadas rangos combinados de la hoja: ["H16:H17"]
 * @returns {{ titulo: string, detalle: string[], columnas: string[], equivalentes: {nombre, campo}[], items: object[],
 *   errores: {fila, celda?, mensaje}[], promociones: { titulo, motivo?, filas: object[] }[], repetidos: object[][], paquetes: object[], conComision: boolean }}
 *   promociones  bloques que no se aplican: sus precios valen solo dentro del paquete, o no dicen de qué producto son
 *   paquetes     filas que comparten una celda de comisión: se vende todo junto con una sola comisión: [{ comision1, comision2, filas: items }]
 *   repetidos    productos que figuran en varias filas con otro precio o comisión: un grupo de items por producto
 *   sinUsar      columnas de montos que no se reconocen, y por eso no se aplican
 *   conComision  si la lista tiene alguna columna de comisión
 */
export function leerListaPrecios(filas, combinadas = []) {
  const sinLista = (mensaje, mas = {}) => ({ titulo: '', detalle: [], columnas: [], items: [], errores: [{ fila: 0, mensaje }], promociones: [], ...mas });
  const bloques = bloquesDe(filas);
  if (!bloques.length) {
    const deVentas = filas.some((f) => Array.isArray(f) && f.some((c) => normalizar(c) === 'tdoc'));
    return sinLista(deVentas
      ? 'Este archivo tiene ventas de SIEERP. Se carga en "Carga de ventas".'
      : 'El archivo no tiene las columnas de una lista de precios: Código, Producto, P1 y P3. Revisa que sea el que envió logística.');
  }
  const deLista = bloques.filter((b) => !b.promocion).map((b) => ({ ...b, ...columnasSinUsar(b) })).map((b) => ({ ...b, impedimento: impedimentoDe(b) }));
  const legibles = deLista.filter((b) => !b.impedimento);
  const promociones = [...bloques.filter((b) => b.promocion).map(resumenDeBloque), ...(legibles.length ? deLista.filter((b) => b.impedimento && b.filas.length).map((b) => ({ ...resumenDeBloque(b), titulo: `Filas desde la ${b.inicio + 1}`, motivo: b.impedimento })) : [])];
  if (!deLista.length) return sinLista('El archivo solo tiene promociones, y sus precios valen dentro del paquete. No hay una lista de precios por producto.', { promociones });
  if (!legibles.length) return sinLista(deLista[0].impedimento, { promociones });

  const textos = filas.slice(0, bloques[0].inicio).map((f) => (f ?? []).find((c) => c !== null && String(c).trim() !== '')).filter(Boolean)
    .map((t) => String(t).replace(/\s+/g, ' ').trim()).filter((t) => !esTituloDePromocion(t));
  const items = legibles.map((b) => productosDeBloque(b, combinadas));
  const errores = items.flatMap((x) => x.errores);
  const { paquetes, sueltos: leidos } = separarPaquetes(items.map((x, i) => ({ col: legibles[i].col, items: x.items })), combinadas, errores);
  // Un producto repetido con precios distintos no se aplica hasta que se elija la fila que rige.
  const repetidos = [];
  const porProducto = new Map();
  for (const it of leidos) {
    const clave = it.codigo ? `c${sinCeros(it.codigo)}` : it.sap ? `s${sinCeros(it.sap)}` : null;
    if (clave) porProducto.set(clave, [...(porProducto.get(clave) ?? []), it]);
  }
  const montos = (it) => [it.p1, it.p2, it.p3, it.comision1, it.comision2].join('|');
  const descartados = new Set();
  for (const grupo of porProducto.values()) {
    if (grupo.every((it) => montos(it) === montos(grupo[0]))) { grupo.slice(1).forEach((it) => descartados.add(it)); continue; }
    grupo.forEach((it) => descartados.add(it));
    repetidos.push(grupo);
  }
  return {
    titulo: textos[0] ?? 'Lista de precios',
    detalle: textos.slice(1),
    comunicado: datosDelComunicado(textos),
    columnas: Object.keys(legibles[0].col),
    equivalentes: [...new Map(legibles.flatMap((b) => b.equivalentes).map((e) => [`${e.nombre}|${e.campo}`, e])).values()],
    sinUsar: [...new Set(legibles.flatMap((b) => b.sinUsar))],
    conComision: legibles.some(({ col }) => ['comi', 'c1', 'c2'].some((c) => col[c] !== undefined)),
    promociones: promociones.filter((p) => p.filas.length),
    repetidos,
    paquetes,
    items: leidos.filter((it) => !descartados.has(it)),
    errores: errores.sort((a, b) => a.fila - b.fila),
  };
}

/** Posición de una referencia de Excel: «H161» → [7, 160]. */
function posicionDe(referencia) {
  const [, letras, fila] = /^([A-Z]+)(\d+)$/.exec(referencia) ?? [];
  return letras ? [[...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1, Number(fila) - 1] : null;
}

/**
 * Separa los productos que se venden en paquete: sus filas comparten una sola celda de comisión, que es la del
 * paquete completo. Si el producto figura también solo, ese es su precio. Si no, queda el del paquete.
 */
function separarPaquetes(bloques, combinadas, errores) {
  const paquetes = [];
  const enPaquete = new Set();
  for (const { col, items } of bloques) {
    const columna = col.comi ?? col.c1;
    for (const rango of combinadas) {
      const [a, b] = rango.split(':').map(posicionDe);
      if (columna === undefined || !a || !b || a[0] > columna || b[0] < columna) continue;
      const dentro = (fila) => fila > a[1] && fila <= b[1] + 1;
      const filas = items.filter((it) => dentro(it.fila));
      if (filas.length < 2 || !filas[0].traeComisiones) continue;
      filas.forEach((it) => enPaquete.add(it));
      if (errores.some((e) => dentro(e.fila))) errores.push({ fila: filas[0].fila, mensaje: `El paquete de las filas ${a[1] + 1} a ${b[1] + 1} no se aplica porque una de ellas tiene un error.` });
      else paquetes.push({ comision1: filas[0].comision1, comision2: filas[0].comision2, filas });
    }
  }
  const clave = (it) => (it.codigo ? `c${sinCeros(it.codigo)}` : `s${sinCeros(it.sap)}`);
  const todos = bloques.flatMap((b) => b.items);
  const sueltos = todos.filter((it) => !enPaquete.has(it));
  const conPrecio = new Set(sueltos.map(clave));
  const soloEnPaquete = new Map();
  for (const it of paquetes.flatMap((p) => p.filas)) if (!conPrecio.has(clave(it))) soloEnPaquete.set(clave(it), [...(soloEnPaquete.get(clave(it)) ?? []), it]);
  // Con precios distintos en dos paquetes no se sabe cuánto cuesta solo.
  const propios = [...soloEnPaquete.values()].filter((g) => g.every((it) => it.p3 === g[0].p3 && it.p2 === g[0].p2 && it.p1 === g[0].p1))
    .map(([it]) => ({ ...it, comision1: null, comision2: null, traeComisiones: false, comisionVacia: false }));
  return { paquetes, sueltos: [...sueltos, ...propios].sort((a, b) => a.fila - b.fila) };
}

/** Repite en cada fila el valor de una celda combinada hacia abajo. */
export function conCombinadas(data, combinadas = []) {
  const filas = data.map((f) => (f ? [...f] : f));
  for (const rango of combinadas) {
    const [a, b] = rango.split(':').map(posicionDe);
    if (!a || !b || a[0] !== b[0]) continue;
    const valor = filas[a[1]]?.[a[0]] ?? null;
    if (valor === null) continue;
    for (let i = a[1] + 1; i <= b[1]; i += 1) if (filas[i]) filas[i][a[0]] ??= valor;
  }
  return filas;
}

/** Si alguna hoja tiene el encabezado de una lista de precios. */
export const traeListaDePrecios = (hojas) => hojas.some(({ data }) => data.some(esListaDePrecios));

/** Lee la hoja del archivo que tiene precios. Con precios en varias hojas no se sabe cuál rige, y se pide una sola. */
export function leerHojasDePrecios(hojas) {
  const conPrecios = hojas.filter(({ data }) => data.some(esListaDePrecios));
  if (conPrecios.length > 1) {
    return { titulo: '', detalle: [], columnas: [], items: [], errores: [{ fila: 0, mensaje: `El archivo tiene precios en ${conPrecios.length} hojas. Guarda cada hoja en un Excel aparte y aplícalas una por una.` }] };
  }
  if (!conPrecios.length && !hojas.some(({ data }) => data.some((f) => f?.some((c) => String(c ?? '').trim())))) {
    return { titulo: '', detalle: [], columnas: [], items: [], errores: [{ fila: 0, mensaje: 'El archivo está vacío. Pide a logística la lista de precios otra vez.' }] };
  }
  if (!conPrecios.length) return leerListaPrecios(hojas.flatMap(({ data }) => data));
  const [{ data, combinadas, filasOcultas }] = conPrecios;
  const lista = leerListaPrecios(conCombinadas(data, combinadas), combinadas);
  return { ...lista, ocultas: [...lista.items, ...(lista.repetidos ?? []).flat()].filter((it) => filasOcultas?.has(it.fila)) };
}

/* ───────── Datos del comunicado: número, lista que reemplaza y fecha de vigencia ───────── */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');

function mesDe(texto) {
  const t = normalizar(texto);
  if (t.length >= 3 && 'septiembre'.startsWith(t)) return 9;
  const i = MESES.findIndex((m) => m === t || (t.length >= 3 && m.startsWith(t)));
  return i < 0 ? null : i + 1;
}

// Lo que anuncia una vigencia, y las palabras que pueden ir entre ese anuncio y la fecha. «Hasta» no es una de ellas:
// el último día no dice desde cuándo rige.
const ANUNCIO = String.raw`\b(?:vigentes?|vigencia|rigen?|regiran?|valid[oa]s?|validez|aplican?|desde|a partir)\b`;
const ENLACE = String.raw`(?:[\s:;,.()|–-]|\b(?:desde|a partir|del?|el|la|los|las|dia|fecha|inicio|precios?|lista|es|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b)*`;
const DIA = String.raw`(\d{1,2})(?:ro|ero|er|°|º)?`;
const FECHAS = [
  // 2026-09-11
  [new RegExp(`${ANUNCIO}${ENLACE}(\\d{4})-(\\d{1,2})-(\\d{1,2})(?!\\d)`, 'g'), ([, a, m, d]) => [d, Number(m), a]],
  // 11/09/2026, 11-09-26, 11/09
  [new RegExp(`${ANUNCIO}${ENLACE}(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}|\\d{2}))?(?![\\d/.-]*\\d)`, 'g'), ([, d, m, a]) => [d, Number(m), a]],
  // 11 de setiembre del 2026, 11-set-26, 1ro de octubre, del 11 al 30 de setiembre
  [new RegExp(`${ANUNCIO}${ENLACE}${DIA}(?:\\s+al\\s+\\d{1,2})?[\\s/.-]*(?:de\\s+)?([a-z]{3,})\\.?(?:[\\s/.,-]*(?:del?\\s+)?(\\d{4}|(?<=[/-])\\d{2})(?!\\d))?`, 'g'), ([, d, m, a]) => [d, mesDe(m), a]],
];

/** Fechas de inicio distintas que anuncian los textos: [{ dia, mes, anio }]. El año es null si no lo dicen. */
function fechasAnunciadas(texto) {
  const halladas = [];
  for (const [forma, leer] of FECHAS) {
    for (const m of texto.replace(/\bprimero\b/g, '1').matchAll(forma)) {
      const [d, mes, a] = leer(m);
      const dia = Number(d);
      const anio = a ? Number(a.length === 2 ? `20${a}` : a) : null;
      if (!mes || mes > 12 || dia < 1 || dia > new Date(Date.UTC(anio ?? 2024, mes, 0)).getUTCDate()) continue;
      const misma = halladas.find((x) => x.dia === dia && x.mes === mes && (!x.anio || !anio || x.anio === anio));
      if (misma) misma.anio ??= anio; else halladas.push({ dia, mes, anio });
    }
  }
  return halladas;
}

/**
 * Lee lo que dicen los textos del comunicado (y el nombre del archivo):
 * «COMUNICADO N°61 - 2026», «REEMPLAZA AL COMUNICADO 51 / VIGENTE DESDE EL 11 SETIEMBRE».
 * Si no anuncian una fecha de inicio, o anuncian dos distintas, vigente es null y hay que preguntarla.
 * @returns {{ numero: string|null, anio: number|null, reemplaza: string|null, vigente: {dia, mes, anio}|null }}
 */
export function datosDelComunicado(textos = [], nombreArchivo = '') {
  const todo = [...textos, nombreArchivo].map((t) => normalizar(t).replace(/\s+/g, ' ')).join(' | ');
  const reemplaza = /reemplaza\s+(?:al?\s+(?:la\s+)?)?(?:comunicado|lista)?\s*n?\s*[°º.]?\s*(\d+)/.exec(todo);
  // El comunicado que reemplaza también trae su número: no es el de este.
  const num = /comunicado\s*n?\s*[°º.]?\s*(\d+)(?:\s*-\s*(\d{4}))?/.exec(reemplaza ? todo.replace(reemplaza[0], '') : todo);
  const fechas = fechasAnunciadas(todo);
  const anio = num?.[2] ? Number(num[2]) : null;
  return {
    numero: num ? num[1] : null,
    anio,
    reemplaza: reemplaza ? reemplaza[1] : null,
    vigente: fechas.length === 1 ? { ...fechas[0], anio: fechas[0].anio ?? anio } : null,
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
 * Si la lista no trae P2, el producto conserva el registrado, siempre que quede entre los P1 y P3 nuevos.
 * Fuera de ellos ya no corresponde a esos precios: queda sin P2 y se avisa.
 *
 * COMI es la Comisión 1: la 2 conserva su monto. Una celda de comisión vacía dice que el producto no la paga.
 * Si la lista no tiene columnas de comisión, el producto conserva las suyas.
 *
 * Si la lista rige desde una fecha posterior al inicio del periodo, no reemplaza los precios:
 * los agrega como vigencia, y las ventas anteriores a esa fecha conservan los que tenían.
 * @param opciones { origen: string, desde?: 'AAAA-MM-DD', inicioPeriodo?: 'AAAA-MM-DD', vaciaNoPaga?: boolean }
 *   vaciaNoPaga  con false, una celda vacía conserva la comisión registrada
 *   sinAplicar   Set de códigos que la persona dejó fuera: conservan su precio
 *   vendidos     códigos de las ventas ya cargadas, para reconocer uno que perdió los ceros en el Excel
 * @returns además de los productos:
 *   paquetes            de la lista, con el código registrado de cada producto. paquetesSinCodigo no se pueden aplicar
 *   sinComisionNueva    productos que dejan de pagar comisión: [{ codigo, descripcion, comision1, comision2 }]
 *   tiendaConservada    productos que conservan su P2 porque la lista no lo trae: [{ codigo, descripcion, monto }]
 *   tiendaRetirada      productos que quedan sin P2, porque el registrado no está entre los precios nuevos: igual
 *   comisionConservada  códigos que conservan su comisión porque la lista no la trae
 *   comisionParcial     productos a los que la lista cambia una sola: [{ codigo, descripcion, conservada, monto }]
 */
export function aplicarListaPrecios(productos, lista, { origen = '', desde = null, inicioPeriodo = null, vaciaNoPaga = true, sinAplicar = new Set(), vendidos = [] } = {}) {
  // Un producto nuevo toma el código con que figura en las ventas ya cargadas, aunque el Excel le haya quitado los ceros.
  const comoSeVendio = new Map();
  for (const c of vendidos) comoSeVendio.set(sinCeros(c), comoSeVendio.has(sinCeros(c)) && comoSeVendio.get(sinCeros(c)) !== c ? null : c);
  const codigoNuevo = (c) => comoSeVendio.get(sinCeros(c)) ?? c;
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
  const comisionConservada = [];
  const comisionParcial = [];
  const sinComisionNueva = [];
  const tiendaConservada = [];
  const tiendaRetirada = [];
  const registrado = (item) => (item.codigo && (porCodigo.get(item.codigo) ?? porCodigoSinCeros.get(sinCeros(item.codigo)))) || (item.sap && porSap.get(String(item.sap))) || null;

  for (const item of lista.items) {
    const existente = registrado(item);
    const codigo = existente?.codigo ?? (item.codigo && codigoNuevo(item.codigo));
    if (sinAplicar.has(codigo)) continue;
    const precios = {
      precioBase: item.p3 ?? item.p2 ?? item.p1 ?? null,
      precioTienda: item.p2 ?? null,
      precioMinimo: item.p1 ?? null,
    };
    const comisiones = item.traeComisiones
      ? { ...(item.comision1 == null ? {} : { comision1: item.comision1 }), ...(item.comision2 == null ? {} : { comision2: item.comision2 }), sinComision: false }
      : item.comisionVacia && vaciaNoPaga ? { sinComision: true } : {};
    const vigente = existente && preciosEnFecha(existente, conFecha ? desde : inicioPeriodo ?? '');
    const tienda = vigente?.precioTienda ?? null;
    if (precios.precioTienda === null && tienda !== null) {
      const cabe = tienda >= (precios.precioMinimo ?? 0) && tienda <= precios.precioBase;
      if (cabe) precios.precioTienda = tienda;
      (cabe ? tiendaConservada : tiendaRetirada).push({ codigo: existente.codigo, descripcion: existente.descripcion, monto: tienda });
    }
    if (existente && comisiones.sinComision) {
      const { comision1 = null, comision2 = null } = vigente;
      if (!vigente.sinComision && (comision1 || comision2)) sinComisionNueva.push({ codigo: existente.codigo, descripcion: existente.descripcion, comision1, comision2 });
    } else if (existente && !item.traeComisiones) comisionConservada.push(existente.codigo);
    else if (existente) {
      const conservada = ['comision1', 'comision2'].find((c) => item[c] == null && vigente[c] != null);
      if (conservada) comisionParcial.push({ codigo: existente.codigo, descripcion: existente.descripcion, conservada, monto: vigente[conservada] });
    }
    if (existente && conFecha) {
      // Dos listas pueden regir desde el mismo día: la segunda no quita lo que no menciona.
      const vigencia = { ...existente.vigencias?.find((v) => v.desde === desde), desde, lista: origen, ...precios, ...comisiones };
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
    } else if (codigo) {
      const nuevo = {
        codigo,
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
      resultado.set(codigo, nuevo);
      nuevos.push(codigo);
    } else {
      sinEmparejar.push(item);
    }
  }
  const paquetes = [];
  const paquetesSinCodigo = [];
  for (const { comision1, comision2, filas } of lista.paquetes ?? []) {
    const componentes = filas.map((it) => ({ codigo: registrado(it)?.codigo ?? (it.codigo && codigoNuevo(it.codigo)), precioBase: it.p3, precioTienda: it.p2 ?? null, precioMinimo: it.p1 ?? null }));
    if (componentes.every((c) => c.codigo)) paquetes.push({ comision1, comision2, productos: componentes }); else paquetesSinCodigo.push({ comision1, filas });
  }
  return { productos: [...resultado.values()], paquetes, paquetesSinCodigo, actualizados, nuevos, sinEmparejar, comisionConservada, comisionParcial, sinComisionNueva, tiendaConservada, tiendaRetirada };
}

/**
 * Listas con fecha que rigen dentro del periodo, agrupadas por lista y fecha, en orden.
 * @returns {{ clave: string, lista: string, desde: string, productos: number }[]} clave: el nombre como está guardado
 */
export function cambiosDentroDelPeriodo(productos) {
  const m = new Map();
  for (const p of productos) {
    for (const v of p.vigencias ?? []) {
      const clave = `${v.desde}|${v.lista ?? ''}`;
      const g = m.get(clave) ?? { clave: v.lista ?? '', lista: v.lista || 'Lista sin nombre', desde: v.desde, productos: 0 };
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
