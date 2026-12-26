// Carga de ventas: de las hojas del Excel de SIEERP a una comparación con lo que ya
// tiene el periodo, y de la comparación a los datos. Nada se aplica hasta confirmar.

import { conAusentesDecididas } from './decisionesDeCarga.js';
import { proponerColumnas } from './columnasPropias.js';
import { sumar } from './dinero.js';
import { conFilasPendientes } from './filasPendientes.js';
import { letraDe, reconocerColumnas, simple } from './formatos.js';
import { columnaDeObservaciones, decididaAntes, esMarcaPR, marcarDesdeExcel, sinMarcaPR } from './marcaProvis.js';
import { productosDelPeriodo, traeListaDePrecios } from './listasPrecios.js';
import { diasEntre, fechaEnPeriodo, hoyIso, periodoDeFecha, sumarDias } from './periodo.js';
import { recargoDe } from './reglas.js';
import { COLUMNAS_SIEERP, DATO_DE_COLUMNA, leerCargaSieerp, NECESARIAS_PARA_EL_PAGO, OBLIGATORIAS, sinCeros } from './sieerp.js';
import { productosSinRegistrar, vendedoresSinRegistrar } from './analisis.js';

/** Campos que cambian el cálculo: si varían, la venta vuelve a revisión. */
const CAMPOS_DE_CALCULO = ['fecha', 'cantidad', 'precioVenta', 'total', 'codigoVendedor', 'estadoSieerp'];
const CAMPOS_INFORMATIVOS = ['formaPago', 'puntoVenta', 'codigoCliente', 'observacionSieerp', 'refTipoDoc', 'refSerie', 'refNumero'];
/** Códigos que Excel puede convertir en número y dejar sin sus ceros a la izquierda. */
const CODIGOS = ['empresa', 'serie', 'numero', 'codigoProducto', 'codigoVendedor', 'codigoCliente', 'refSerie', 'refNumero'];
/** Si el archivo no trae este dato, queda el que ya estaba. */
const CONSERVA_SI_VACIO = Object.values(COLUMNAS_SIEERP).filter((c) => !CAMPOS_DE_CALCULO.includes(c));
/** Lo que la persona decidió sobre una venta: ninguna carga lo reemplaza. */
export const CAMPOS_PROPIOS = ['correccion', 'detalleCorreccion', 'excluida', 'revisada', 'revision', 'consulta', 'provis', 'noProvis', 'motivoDecision', 'clienteCuenta', 'precioExcel'];
/** De qué carga vino la venta y qué le cambió la última que la modificó. */
export const CAMPOS_DE_CARGA = ['carga', 'cambio', 'falta', 'version', 'previos', 'marcaExcel'];

const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').trim();
const falla = (mensaje) => ({ lineas: [], errores: [{ fila: 0, columna: '', mensaje }] });

const COLUMNA_POR_NOMBRE = new Map(Object.keys(COLUMNAS_SIEERP).map((c) => [simple(c), c]));
/** Columnas de SIEERP que hay en una fila: «Nro. Doc» y «Número de documento» son NroDoc. Las demás quedan en null. */
const reconocer = (fila) => reconocerColumnas('ventas', fila, COLUMNA_POR_NOMBRE);
const MINIMO_ENCABEZADO = 5;
const esEncabezado = (fila) => (fila ?? []).filter((c) => typeof c === 'string').length >= MINIMO_ENCABEZADO
  && new Set(reconocer(fila).campos.filter(Boolean)).size >= MINIMO_ENCABEZADO;

const lista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

export const ES_LISTA_DE_PRECIOS = 'Este archivo es una lista de precios. Aquí van las ventas de SIEERP. La lista se carga en Catálogo de productos, con "Cargar lista de precios".';

/** Qué es un archivo sin ventas de SIEERP, para decir dónde va. */
function archivoSinVentas(hojas) {
  if (!hojas.some(({ data }) => data.some((f) => f?.some((c) => texto(c))))) return falla('El archivo está vacío. Descarga otra vez las ventas de SIEERP.');
  if (traeListaDePrecios(hojas)) return falla(ES_LISTA_DE_PRECIOS);
  return falla('El archivo no tiene las columnas del Excel de ventas de SIEERP. Revisa que sea el que descargaste de SIEERP.');
}

const claveDocumento = (l) => [l.empresa, l.tipoDoc, l.serie, l.numero].map(sinCeros).join('|');
/** Una venta es la misma aunque Excel haya quitado los ceros a la izquierda de sus códigos. */
const claveDe = (l) => {
  if (!CLAVES.has(l)) CLAVES.set(l, `${claveDocumento(l)}|${sinCeros(l.codigoProducto)}`);
  return CLAVES.get(l);
};
/** Una venta no cambia después de leída: su clave se calcula una vez aunque se compare con muchos periodos. */
const CLAVES = new WeakMap();

/** Día de una carga en la hora de esta computadora: la carga guarda su instante. */
export const diaDeCarga = (cuando) => hoyIso(new Date(cuando));

/**
 * Ventas que figuran dos veces porque el archivo une descargas con fechas en común. El mismo producto anotado
 * dos veces en un documento viene en filas seguidas; una copia vuelve a aparecer después de otros documentos.
 * Con otros datos y una de las filas oculta, tampoco son dos anotaciones: la oculta es la versión que se reemplazó.
 * @param inicios primera venta de cada hoja: lo que se repite de una hoja a otra es copia
 * @param ocultas ventas de filas u hojas ocultas en Excel
 * @returns {{ repetidas: object[], distintas: object[], seguidas: number }}
 *   repetidas  copias idénticas de una venta que ya está en el archivo
 *   distintas  ventas que vuelven a aparecer con otros datos: { grupo, versiones }, con las filas de cada versión
 *   seguidas   filas idénticas que siguen a la primera en su documento: se cuentan
 */
export function buscarRepetidas(lineas, inicios = new Set(), ocultas = new Set()) {
  const grupos = new Map();
  let tramo = 0;
  let anterior = null;
  for (const l of lineas) {
    const doc = claveDocumento(l);
    if (doc !== anterior || inicios.has(l)) { tramo += 1; anterior = doc; }
    const clave = claveDe(l);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push({ l, tramo });
  }
  const repetidas = [];
  const distintas = [];
  let seguidas = 0;
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    const iguales = new Map();
    for (const x of grupo) {
      const { id: _, filaOrigen: __, marcaPR: ___, ...datos } = x.l;
      const k = JSON.stringify({ ...datos, ...Object.fromEntries(CODIGOS.map((c) => [c, sinCeros(datos[c])])) });
      if (!iguales.has(k)) iguales.set(k, new Map());
      const porTramo = iguales.get(k);
      porTramo.set(x.tramo, [...(porTramo.get(x.tramo) ?? []), x]);
    }
    const quedan = [];
    const apariciones = new Set(grupo.map((x) => x.tramo)).size;
    for (const porTramo of iguales.values()) {
      const tramos = [...porTramo.values()];
      // Entre copias iguales, la que lleva la marca de Provis: en la otra faltó ponerla.
      const conMarca = (t) => t.filter((x) => x.l.marcaPR).length;
      const vale = tramos.reduce((m, t) => (t.length > m.length || (t.length === m.length && conMarca(t) > conMarca(m)) ? t : m));
      seguidas += vale.length - 1;
      quedan.push({ filas: vale.map((x) => x.l), lugar: `${vale[0].tramo}|${ocultas.has(vale[0].l)}`, enTodas: porTramo.size === apariciones });
      for (const t of tramos) if (t !== vale) repetidas.push(...t.map((x) => x.l));
    }
    // Lo que figura igual en todas las apariciones del documento no está en duda, salvo que sea lo único con qué comparar.
    const lugares = (xs) => new Set(xs.map((x) => x.lugar)).size;
    const enDuda = quedan.filter((x) => !x.enTodas);
    const versiones = lugares(enDuda) > 1 ? enDuda : quedan;
    if (lugares(versiones) > 1) {
      const porLugar = new Map();
      for (const x of versiones) porLugar.set(x.lugar, [...(porLugar.get(x.lugar) ?? []), ...x.filas]);
      distintas.push({ grupo: claveDe(grupo[0].l), versiones: [...porLugar.values()] });
    }
  }
  return { repetidas, distintas, seguidas };
}

/**
 * Señala en cada venta a qué versión pertenece, para decidir después cuál vale.
 * @param lugares Map(venta → dónde está en el Excel)
 */
export function conVersiones(lineas, distintas, lugares = new Map()) {
  if (!distintas.length) return lineas;
  const version = new Map(distintas.flatMap(({ grupo, versiones }) => versiones.flatMap((filas, n) => filas.map((l) => [l, { grupo, n, ...(lugares.has(l) ? { lugar: lugares.get(l) } : {}) }]))));
  return lineas.map((l) => (version.has(l) ? { ...l, version: version.get(l) } : l));
}

/** Lee la tabla de ventas de una hoja. Si no se puede, devuelve { motivo }. */
function leerTabla({ data, filasOcultas, oculta }, encabezado, { columnas: propias = {}, conocidos } = {}) {
  const { campos, equivalentes, dudosas } = reconocer(data[encabezado]);
  // Un nombre que la persona ya explicó vale solo si la hoja no trae esa columna con su nombre.
  const recordadas = [];
  data[encabezado].forEach((c, i) => {
    const campo = campos[i] || typeof c !== 'string' ? null : propias[simple(c)];
    if (!campo || campos.includes(campo)) return;
    campos[i] = campo;
    recordadas.push({ nombre: texto(c), campo });
  });
  if (dudosas.length) return { motivo: dudosas.map((d) => `Hay más de una columna para "${d.campo}" (${DATO_DE_COLUMNA[d.campo] ?? 'dato opcional'}): ${lista(d.nombres.map((n) => `"${n}"`))}. Deja solo la correcta y vuelve a elegir el archivo.`).join(' ') };
  let columnas = campos;
  const presentes = new Set(columnas);
  const sobran = [...new Set(data[encabezado].map(texto).filter((c, i) => /[\p{L}\p{N}]/u.test(c) && !columnas[i]))];
  const faltan = [...OBLIGATORIAS, ...NECESARIAS_PARA_EL_PAGO].filter((c) => !presentes.has(c));
  if (faltan.length) {
    const libres = data[encabezado].flatMap((c, i) => (texto(c) && !columnas[i] ? [i] : []));
    const filas = data.slice(encabezado + 1);
    const propuesta = proponerColumnas(filas, columnas, libres, faltan, conocidos);
    const deEjemplo = (i) => [...new Set(filas.map((f) => f?.[i]).filter((v) => texto(v)).map((v) => (v instanceof Date ? v.toLocaleDateString('es-PE', { timeZone: 'UTC' }) : texto(v))))].slice(0, 3);
    return { faltan: libres.length >= faltan.length ? faltan : [], libres: libres.map((i) => ({ nombre: texto(data[encabezado][i]), ejemplos: deEjemplo(i) })),
      propuesta: Object.fromEntries(Object.entries(propuesta).map(([campo, i]) => [campo, texto(data[encabezado][i])])), motivo: `${faltan.length === 1 ? 'Falta la columna' : 'Faltan las columnas'} ${lista(faltan.map((c) => `"${c}" (${DATO_DE_COLUMNA[c]})`))}. `
      + `Si le cambiaste el nombre en Excel, vuelve a poner el de SIEERP. Si no, descarga el archivo otra vez.${sobran.length ? ` Columnas que no se reconocen: ${lista(sobran.slice(0, 12))}.` : ''}` };
  }
  const observaciones = (fila) => columnaDeObservaciones(fila.map((c) => simple(texto(c))), columnas.indexOf('Est'));
  let obs = observaciones(data[encabezado]);
  const conPR = new Set();
  const deFila = []; // columnas que rigen en cada fila, para señalar la celda de un error
  const filas = data.slice(encabezado + 1).map((f, i) => {
    // Al unir dos descargas, la segunda trae sus encabezados y puede tener otro orden.
    if (esEncabezado(f)) { columnas = reconocer(f).campos; obs = observaciones(f); return {}; }
    deFila[i] = columnas;
    if (obs >= 0 && esMarcaPR(f?.[obs])) conPR.add(encabezado + 2 + i);
    const o = {};
    // Si un encabezado se repite, vale la primera columna.
    columnas.forEach((c, i) => { if (c && !(c in o)) o[c] = f?.[i] ?? null; });
    return o;
  });
  const leido = filas.length ? leerCargaSieerp(filas, { primeraFila: encabezado + 2 }) : { lineas: [], errores: [] };
  if (!leido.lineas.length && !leido.errores.length) return { vacia: true, motivo: 'El archivo tiene los encabezados, pero ninguna venta.' };
  for (const l of leido.lineas) if (conPR.has(l.filaOrigen)) l.marcaPR = true;
  const errores = leido.errores.map((e) => {
    const lugar = deFila[e.fila - encabezado - 2]?.indexOf(e.columna) ?? -1;
    return lugar < 0 ? e : { ...e, celda: `${letraDe(lugar)}${e.fila}` };
  });
  return { lineas: leido.lineas, errores, equivalentes, recordadas, sobran, ocultas: leido.lineas.filter((l) => oculta || filasOcultas?.has(l.filaOrigen)) };
}

/** Dos tablas pueden traer el mismo documento: la aparición se numera otra vez entre todas. */
function numerar(lineas) {
  const vistas = new Map();
  for (const l of lineas) {
    const base = l.id.slice(0, l.id.lastIndexOf('|'));
    vistas.set(base, (vistas.get(base) ?? 0) + 1);
    l.id = `${base}|${vistas.get(base)}`;
  }
}

/**
 * Lee las ventas de uno o varios archivos. Sirve un archivo de todos los vendedores, uno por vendedor o un
 * libro con una hoja por vendedor. La tabla se busca por sus encabezados, en cualquier orden de columnas.
 * @param {{ archivo?: string, sheet?: string, data: unknown[][], oculta?: boolean, filasOcultas?: Set<number> }[]} hojas
 * @param {{ columnas?: Record<string, string>, conocidos?: { vendedores: string[], productos: string[] } }} [opciones]
 *   columnas   nombres de columna que la persona ya explicó: encabezado simple → dato
 *   conocidos  códigos registrados, para reconocer por su contenido una columna con otro nombre
 * @returns {{ lineas: object[], errores: object[], repetidas?: object[], distintas?: object[], seguidas?: number,
 *   equivalentes?: { nombre, campo }[], sobran?: string[], ocultas?: object[], tablas?: object[], sinLeer?: object[], inicios?: Set<object> }}
 *   equivalentes  columnas reconocidas con un nombre distinto del de SIEERP
 *   sobran        columnas que no se usan
 *   ocultas       ventas de filas u hojas ocultas en Excel, que también están en «lineas»
 *   inicios       primera venta de cada hoja, para buscarRepetidas
 *   lugares       Map(venta con otra versión → hoja y fila en que está)
 *   tablas        de dónde salieron las ventas: [{ archivo, hoja, ventas }]
 *   recordadas    columnas reconocidas porque la persona explicó antes su nombre: [{ nombre, campo }]
 *   fallas        archivos sin ninguna venta legible, si otros sí la tienen: [{ archivo, mensaje }]
 *   porReconocer  si a un archivo le faltan columnas y trae otras sin reconocer: { faltan, libres: { nombre, ejemplos }[], propuesta }
 *   sinLeer       hojas que parecen de ventas y no se pudieron leer: [{ archivo, hoja, motivo }]
 */
export function leerHojasSieerp(hojas, opciones = {}) {
  const archivos = [...new Set(hojas.map((h) => h.archivo))];
  const leidas = [];
  const sinLeer = [];
  const fallas = [];
  const sinReconocer = [];
  for (const archivo of archivos) {
    const propias = hojas.filter((h) => h.archivo === archivo);
    const conTabla = propias.map((hoja) => ({ hoja, encabezado: hoja.data.findIndex(esEncabezado) })).filter((t) => t.encabezado >= 0)
      .map(({ hoja, encabezado }) => ({ archivo, hoja: hoja.sheet, ...leerTabla(hoja, encabezado, opciones) }));
    const bien = conTabla.filter((t) => !t.motivo);
    if (bien.length) {
      leidas.push(...bien);
      sinLeer.push(...conTabla.filter((t) => t.motivo && !t.vacia));
    } else {
      const motivo = conTabla.length ? (conTabla.find((t) => !t.vacia) ?? conTabla[0]).motivo : archivoSinVentas(propias).errores[0].mensaje;
      sinReconocer.push(...conTabla.filter((t) => t.faltan?.length));
      fallas.push({ archivo, mensaje: motivo });
    }
  }
  const porReconocer = !sinReconocer.length ? {} : { porReconocer: {
    faltan: [...new Set(sinReconocer.flatMap((t) => t.faltan))],
    libres: [...new Map(sinReconocer.flatMap((t) => t.libres).map((c) => [simple(c.nombre), c])).values()],
    propuesta: Object.assign({}, ...sinReconocer.map((t) => t.propuesta)),
  } };
  // Un archivo que no se puede leer no detiene a los demás: se señala y se puede quitar.
  if (!leidas.length) return { lineas: [], fallas, ...porReconocer, errores: fallas.flatMap((f) => falla(archivos.length > 1 ? `${f.archivo}: ${f.mensaje}` : f.mensaje).errores) };

  const varias = leidas.length > 1;
  const lugar = (t) => [archivos.length > 1 && t.archivo, leidas.some((x) => x !== t && x.archivo === t.archivo) && t.hoja && `hoja ${t.hoja}`].filter(Boolean).join(', ');
  const errores = leidas.flatMap((t) => t.errores.map((e) => (varias ? { ...e, lugar: lugar(t), ...(e.fila ? {} : { mensaje: `${lugar(t)}: ${e.mensaje}` }) } : e)));
  const lineas = leidas.flatMap((t) => t.lineas);
  if (varias) numerar(lineas);
  const inicios = new Set(leidas.map((t) => t.lineas[0]).filter(Boolean));
  const ocultas = leidas.flatMap((t) => t.ocultas);
  const escondidas = new Set(ocultas);
  const revision = buscarRepetidas(lineas, inicios, escondidas);
  const enDuda = new Set(revision.distintas.flatMap((d) => d.versiones.flat()));
  const lugares = new Map();
  if (enDuda.size) {
    for (const t of leidas) {
      const donde = lugar(t);
      for (const l of t.lineas) if (enDuda.has(l)) lugares.set(l, `${donde ? `${donde}, ` : ''}fila ${l.filaOrigen}${escondidas.has(l) ? ', oculta' : ''}`);
    }
  }
  const unicos = (campo) => [...new Map(leidas.flatMap((t) => t[campo]).map((e) => [`${e.nombre}|${e.campo}`, e])).values()];
  return {
    lineas, errores, fallas, ...porReconocer, equivalentes: unicos('equivalentes'), recordadas: unicos('recordadas'), sobran: [...new Set(leidas.flatMap((t) => t.sobran))], ocultas,
    tablas: leidas.map((t) => ({ archivo: t.archivo, hoja: t.hoja, ventas: t.lineas.length, vendedores: [...new Map(t.lineas.map((l) => [sinCeros(l.codigoVendedor), l.nombreVendedor || l.codigoVendedor])).values()] })),
    sinLeer: sinLeer.map(({ archivo, hoja, motivo }) => ({ archivo, hoja, motivo })),
    inicios, lugares, ...revision,
  };
}

/** El Excel de trabajo con las comisiones calculadas a mano, que no es la descarga de SIEERP: tiene sus columnas. */
const COLUMNAS_DE_TRABAJO = ['pv', 'c1', 'c2', 'com', 'sp', 'obs'];
export const esExcelDeComisiones = ({ sobran = [] }) => COLUMNAS_DE_TRABAJO.filter((c) => sobran.some((s) => simple(s) === c)).length > 3;

/** Periodos a los que pertenecen las ventas, del que tiene más al que tiene menos: [{ id, ventas }]. */
export function periodosDeVentas(lineas) {
  const m = new Map();
  for (const l of lineas) {
    const { id } = periodoDeFecha(l.fecha);
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  return [...m].map(([id, ventas]) => ({ id, ventas })).sort((a, b) => b.ventas - a.ventas || b.id.localeCompare(a.id));
}

const difieren = (a, b, campos) => campos.filter((c) => (a[c] ?? '') !== (b[c] ?? ''));

/** Lo que cambia el pago. La forma de pago cuenta solo si cambia el recargo: de contado a depósito da lo mismo. */
function cambiosDeCalculo(a, b, recargos) {
  const campos = difieren(a, b, CAMPOS_DE_CALCULO);
  if (recargoDe(a.formaPago, recargos) !== recargoDe(b.formaPago, recargos)) campos.push('formaPago');
  return campos;
}

const SIN_PARES = new Map();
/**
 * Empareja las ventas de un mismo documento y producto. Cuando el producto se repite en el
 * documento, primero se juntan las idénticas, para que un cambio de orden no parezca un cambio de monto.
 */
function emparejar(existentes, recibidas) {
  if (!existentes.length) return SIN_PARES;
  // Una versión descartada no toma los datos nuevos de la que se eligió.
  const libres = [...existentes].sort((a, b) => Boolean(a.excluida) - Boolean(b.excluida));
  const pares = new Map();
  const mismoCodigo = (e, r) => e.codigoProducto === r.codigoProducto;
  const criterios = [(e, r) => mismoCodigo(e, r) && !difieren(e, r, CAMPOS_DE_CALCULO).length, mismoCodigo, () => true];
  for (const cumple of criterios) {
    for (const r of recibidas) {
      if (pares.has(r)) continue;
      const i = libres.findIndex((e) => cumple(e, r));
      if (i >= 0) pares.set(r, libres.splice(i, 1)[0]);
    }
  }
  return pares;
}

const GRUPOS = new WeakMap();
/** Las ventas por su clave. El mismo archivo se compara con varios periodos, y se agrupa una vez. */
function agrupar(lineas) {
  if (GRUPOS.has(lineas)) return GRUPOS.get(lineas);
  const m = new Map();
  GRUPOS.set(lineas, m);
  for (const l of lineas) {
    const b = claveDe(l);
    if (m.has(b)) m.get(b).push(l); else m.set(b, [l]);
  }
  return m;
}

const INDICES = new WeakMap();
/** Las ventas ya cargadas, por su clave: [{ p, previas }] en el orden de los periodos. Un archivo se compara con todos sobre el mismo índice. */
function ventasCargadas(periodos) {
  if (INDICES.has(periodos)) return INDICES.get(periodos);
  const m = new Map();
  for (const p of periodos) {
    for (const [clave, previas] of agrupar(p.lineas)) {
      if (m.has(clave)) m.get(clave).push({ p, previas }); else m.set(clave, [{ p, previas }]);
    }
  }
  INDICES.set(periodos, m);
  return m;
}

/** Cuántas ventas del archivo cambian el cálculo de otro periodo. El resultado se guarda para las comparaciones siguientes del mismo archivo. */
function cambianEn(otro, recibidas) {
  const { visto } = otro;
  if (visto?.recibidas.length === recibidas.length && visto.recibidas.every((x, i) => x === recibidas[i])) return visto.cambian;
  const pares = emparejar(otro.previas, recibidas);
  const cambian = recibidas.filter((x) => {
    const antes = pares.get(x);
    return !antes || cambiosDeCalculo(antes, sobre(antes, x), otro.p.config?.recargos).length;
  }).length;
  otro.visto = { recibidas, cambian };
  return cambian;
}

/** Código sin ceros → código registrado, o null si dos códigos solo difieren en los ceros. */
function indiceDeCodigos(codigos) {
  const m = new Map();
  for (const c of new Set(codigos)) m.set(sinCeros(c), m.has(sinCeros(c)) ? null : c);
  return m;
}

/** Devuelve a los códigos del archivo los ceros a la izquierda que perdieron, según lo que ya está registrado. */
export function reconocerCodigos(datos, periodo, lineas) {
  const indices = {
    codigoVendedor: indiceDeCodigos([...datos.vendedores.map((v) => v.codigo), ...periodo.lineas.map((l) => l.codigoVendedor)]),
    codigoProducto: indiceDeCodigos(productosDelPeriodo(datos, periodo).map((p) => p.codigo)),
    empresa: indiceDeCodigos(periodo.lineas.map((l) => l.empresa)),
  };
  let iguales = true;
  const conCeros = lineas.map((l) => {
    const cambios = Object.entries(indices).map(([campo, indice]) => [campo, indice.get(sinCeros(l[campo]))]).filter(([campo, c]) => c && c !== l[campo]);
    if (!cambios.length) return l;
    iguales = false;
    return { ...l, ...Object.fromEntries(cambios) };
  });
  return iguales ? lineas : conCeros;
}

/** La venta del archivo con la identidad de la que ya estaba: conserva sus ceros y no borra un dato con uno vacío. */
const PRECIO = ['precioVenta', 'total'];
function sobre(antes, recibida) {
  const l = { ...recibida, id: antes.id };
  for (const c of CODIGOS) if (l[c] !== antes[c] && antes[c] && sinCeros(l[c]) === sinCeros(antes[c])) l[c] = antes[c];
  for (const c of CONSERVA_SI_VACIO) if (!l[c] && antes[c]) l[c] = antes[c];
  // Se eligió el precio de su Excel sobre este mismo de SIEERP: sigue el elegido.
  if (antes.precioExcel && PRECIO.every((c) => l[c] === antes.precioExcel[c])) for (const c of PRECIO) l[c] = antes[c];
  return l;
}

/**
 * La comparación si se conserva el precio que vino de su Excel de comisiones. SIEERP trae otro, que queda anotado en
 * precioExcel para no preguntar otra vez mientras no cambie.
 */
export function conPrecioDeExcel(c) {
  const suyas = new Set(c.precioDeExcel);
  if (!suyas.size) return c;
  const [cambiadas, informativas] = [[], [...c.informativas]];
  for (const x of c.cambiadas) {
    if (!suyas.has(x)) { cambiadas.push(x); continue; }
    const despues = { ...x.despues, ...Object.fromEntries(PRECIO.map((k) => [k, x.antes[k]])), precioExcel: Object.fromEntries(PRECIO.map((k) => [k, x.despues[k]])), deExcel: true };
    const campos = x.campos.filter((k) => !PRECIO.includes(k));
    if (campos.length || x.regresa) cambiadas.push({ ...x, despues, campos }); else informativas.push(despues);
  }
  return { ...c, cambiadas, informativas };
}

/** Los datos de una venta que cuentan para el pago, para saber si ya los había tenido. */
const firma = (l) => JSON.stringify([...CAMPOS_DE_CALCULO, 'formaPago'].map((c) => l[c] ?? ''));

/** Lo que distingue una fila de un archivo: de qué venta es y sus datos de cálculo. */
export const textoDeVenta = (l) => `${claveDe(l)}|${firma(l)}`;

/** ¿La venta de un archivo ya está cargada con los mismos datos de cálculo? */
export function mismaVenta(periodos) {
  const cargadas = ventasCargadas(periodos);
  return (l) => Boolean(cargadas.get(claveDe(l))?.some(({ previas }) => previas.some((e) => !difieren(e, sobre(e, l), CAMPOS_DE_CALCULO).length)));
}

/** La venta vuelve a un dato que una carga ya había reemplazado: suele ser una descarga antigua, aunque el archivo se guardara hoy. */
function vuelveAtras(antes, despues, campos) {
  if (!campos.length) return false;
  if (antes.previos?.includes(firma(despues))) return true;
  const { cambio } = antes;
  return Boolean(cambio && !cambio.deshecha && campos.every((c) => cambio.campos.some((x) => x.campo === c && (x.antes ?? '') === (despues[c] ?? ''))));
}

const numeroDeId = (id) => Number(id.slice(id.lastIndexOf('|') + 1));
const DIAS_SIN_VENTAS = 2;

/**
 * Compara las ventas del archivo con las del periodo.
 * - nuevas: no estaban y su fecha es del periodo.
 * - cambiadas: estaban con otros datos: { antes, despues, campos }.
 * - informativas: estaban y solo cambia un dato que no afecta el pago.
 * - iguales: cantidad de ventas que ya estaban sin cambios en el pago.
 * - otrasFechas: no estaban y su fecha es de otro periodo.
 * - enOtroPeriodo: ya están cargadas en un periodo distinto; nunca se repiten.
 * - cambiadasEnOtro: las de enOtroPeriodo que ahora traen otros datos: [{ id, ventas }] por periodo.
 * - ausentes: estaban, son de las fechas y vendedores del archivo, y el archivo ya no las trae.
 *   No incluye las que ya se decidió conservar en una carga anterior.
 * - ausentesDecididas: las que se dejaron como estaban en una carga anterior y siguen sin figurar.
 * - decididas: { [id]: fecha de la carga en que se dejó como estaba }.
 * - figuranOtraVez: ids de las que se habían dejado como estaban y el archivo vuelve a traer.
 * - comparables: ventas cargadas de esas fechas y vendedores, para saber qué parte representan las ausentes.
 * - sinVendedor: vendedores con ventas en esas fechas que el archivo no menciona: [{ codigo, nombre, ventas }].
 * - deSinVendedor: las ventas de esos vendedores.
 * - reaparecen: estaban señaladas como ausentes y el archivo las trae sin cambios en el pago.
 * - versiones: Map(id → { grupo, n, lugar }) de las ventas que el archivo trae con datos distintos y sobre las que no se
 *   ha decidido. Pasan a Por revisar. soloVersion son las que ya estaban y no cambian en nada más.
 * - conMarca: ventas del periodo con la marca "PR" en el Excel que se pueden marcar como Provis. soloMarca son las que
 *   ya estaban y no cambian en nada más.
 * - marcaDecidida: ventas ya cargadas con esa marca que no son Provis en la app porque se decidió otra cosa.
 * - precioDeExcel: las de «cambiadas» cuyo precio vino de su Excel de comisiones y es otro en este archivo.
 * - rango: { desde, hasta } de las ventas del archivo que son de este periodo, o null.
 * - recuperadas: Map(venta nueva → la que se retiró al deshacer su carga, con lo que se había decidido).
 * - vendedores: códigos de los vendedores que trae el archivo.
 * - salto: días sin ventas entre lo cargado de esos vendedores y el archivo: { desde, hasta } o null.
 * @param sinCargar ventas que el archivo trae y no se cargan, por un dato ilegible o porque se dejaron fuera:
 *   [{ serie, numero, codigoProducto }]. No se cuentan como ausentes.
 */
export function compararCarga(datos, periodo, delArchivo, { sinCargar = [] } = {}) {
  const lineas = reconocerCodigos(datos, periodo, delArchivo);
  const recargos = periodo.config?.recargos;
  const cargadas = ventasCargadas(datos.periodos);
  const existentes = agrupar(periodo.lineas);
  const r = { nuevas: [], cambiadas: [], iguales: 0, otrasFechas: [], enOtroPeriodo: [], ausentes: [], informativas: [], recuperadas: new Map(), reaparecen: [], versiones: new Map(), soloVersion: [], conMarca: [], soloMarca: [], marcaDecidida: [] };
  const retiradas = agrupar(periodo.retiradas ?? []);
  const encontradas = new Set();
  const cambiadasEnOtro = new Map();
  const deAqui = [];

  for (const [clave, recibidas] of agrupar(lineas)) {
    const previas = existentes.get(clave) ?? [];
    const otro = cargadas.get(clave)?.find((x) => x.p.id !== periodo.id);
    if (!previas.length && otro) {
      r.enOtroPeriodo.push(...recibidas);
      const cambian = cambianEn(otro, recibidas);
      if (cambian) cambiadasEnOtro.set(otro.p.id, (cambiadasEnOtro.get(otro.p.id) ?? 0) + cambian);
      continue;
    }
    const pares = emparejar(previas, recibidas);
    let ultimo = Math.max(0, ...previas.map((l) => numeroDeId(l.id)));
    const decididas = emparejar(retiradas.get(clave) ?? [], recibidas.filter((x) => !pares.has(x)));
    const enDuda = [];
    let porDecidir = false;
    const variasVersiones = recibidas.some((x) => x.version);
    for (const recibida of recibidas) {
      const antes = pares.get(recibida);
      if (!antes) {
        const decidida = decididas.get(recibida);
        const llega = decidida ? { ...sobre(decidida, recibida), id: recibida.id } : recibida;
        const venta = previas.length ? { ...llega, id: `${recibida.id.slice(0, recibida.id.lastIndexOf('|'))}|${ultimo += 1}` } : llega;
        if (decidida) r.recuperadas.set(venta, decidida);
        (fechaEnPeriodo(venta.fecha, periodo) ? r.nuevas : r.otrasFechas).push(venta);
        if (fechaEnPeriodo(venta.fecha, periodo)) {
          deAqui.push(venta.fecha);
          if (seMarca(venta, decidida)) r.conMarca.push(venta);
        }
        if (recibida.version) { enDuda.push([venta.id, recibida.version]); porDecidir ||= fechaEnPeriodo(venta.fecha, periodo); }
        continue;
      }
      encontradas.add(antes.id);
      const despues = sobre(antes, recibida);
      const campos = cambiosDeCalculo(antes, despues, recargos);
      deAqui.push(despues.fecha);
      // Se excluyó por ausente, en la carga o al decidir sobre la señal: si vuelve a figurar, se incluye otra vez.
      // También si se descartó como versión y ahora es la única que trae SIEERP.
      const regresa = Boolean(antes.ausente || (antes.excluida && (antes.falta || (antes.version?.descartada && !variasVersiones))));
      if (seMarca(recibida, antes)) r.conMarca.push(despues);
      else if (recibida.marcaPR && !antes.provis && !antes.excluida) r.marcaDecidida.push(despues);
      if (recibida.version) {
        enDuda.push([antes.id, recibida.version, despues]);
        porDecidir ||= !antes.version || campos.length > 0 || regresa;
      }
      if (campos.length || regresa) r.cambiadas.push({ antes, despues, campos, regresa, vuelve: vuelveAtras(antes, despues, campos) });
      else {
        r.iguales += 1;
        if (antes.falta) r.reaparecen.push(despues);
        else if (difieren(antes, despues, CAMPOS_INFORMATIVOS).length) r.informativas.push(despues);
      }
    }
    if (porDecidir) {
      for (const [id, version, yaEstaba] of enDuda) {
        r.versiones.set(id, version);
        if (yaEstaba && ![...r.cambiadas.map((c) => c.despues), ...r.reaparecen].includes(yaEstaba)) r.soloVersion.push(yaEstaba);
      }
    }
  }
  const yaCambian = new Set([...r.nuevas, ...r.cambiadas.map((c) => c.despues), ...r.reaparecen, ...r.soloVersion]);
  r.soloMarca = r.conMarca.filter((l) => !yaCambian.has(l));
  r.cambiadasEnOtro = [...cambiadasEnOtro].map(([id, ventas]) => ({ id, ventas })).sort((a, b) => a.id.localeCompare(b.id));

  r.desde = lineas.reduce((m, l) => (m === null || l.fecha < m ? l.fecha : m), null);
  r.hasta = lineas.reduce((m, l) => (m === null || l.fecha > m ? l.fecha : m), null);
  deAqui.sort();
  r.rango = deAqui.length ? { desde: deAqui[0], hasta: deAqui.at(-1) } : null;
  // Un archivo de un solo vendedor no dice nada de las ventas de los demás.
  const deVendedor = (l) => `${sinCeros(l.empresa)}|${sinCeros(l.codigoVendedor)}`;
  const alcance = new Set(lineas.map(deVendedor));
  const enFechas = periodo.lineas.filter((l) => !l.excluida && l.fecha >= r.desde && l.fecha <= r.hasta);
  const conservada = (l) => l.falta && !l.falta.porConfirmar;
  const enArchivo = new Map();
  for (const x of sinCargar) enArchivo.set(sinCeros(x.numero), [...(enArchivo.get(sinCeros(x.numero)) ?? []), x]);
  const mismo = (a, b) => !a || sinCeros(a) === sinCeros(b);
  const figura = (l) => Boolean(enArchivo.get(sinCeros(l.numero))?.some((x) => mismo(x.serie, l.serie) && mismo(x.codigoProducto, l.codigoProducto)));
  const decididas = periodo.decidido?.ausentes ?? {};
  const sinFigurar = enFechas.filter((l) => !encontradas.has(l.id) && !conservada(l) && !figura(l));
  const pendientes = sinFigurar.filter((l) => !decididas[l.id]);
  r.decididas = decididas;
  r.figuranOtraVez = Object.keys(decididas).filter((id) => encontradas.has(id));
  r.comparables = enFechas.filter((l) => alcance.has(deVendedor(l))).length;
  r.ausentes = pendientes.filter((l) => alcance.has(deVendedor(l)));
  const vendedores = new Set(lineas.map((l) => sinCeros(l.codigoVendedor)));
  r.deSinVendedor = vendedores.size < 2 ? [] : pendientes.filter((l) => !vendedores.has(sinCeros(l.codigoVendedor)));
  r.ausentesDecididas = sinFigurar.filter((l) => decididas[l.id] && (vendedores.size > 1 || alcance.has(deVendedor(l))));
  r.sinVendedor = totalesPorVendedor(r.deSinVendedor)
    .map(({ codigo, nombre, ventas }) => ({ codigo, nombre, ventas }));

  // Si se carga un archivo por vendedor, los días sin ventas se cuentan desde las últimas de ese vendedor.
  const cargadoHasta = periodo.lineas.filter((l) => alcance.has(deVendedor(l))).reduce((m, l) => (l.fecha > m ? l.fecha : m), '');
  const faltan = cargadoHasta && r.desde ? diasEntre(cargadoHasta, r.desde) - 1 : 0;
  r.salto = faltan >= DIAS_SIN_VENTAS ? { desde: sumarDias(cargadoHasta, 1), hasta: sumarDias(r.desde, -1) } : null;

  r.vendedores = [...new Set(lineas.map((l) => l.codigoVendedor))].sort();
  r.precioDeExcel = r.cambiadas.filter((c) => c.antes.deExcel && !c.antes.excluida && c.campos.includes('precioVenta'));
  r.corregidas = r.cambiadas.filter((c) => c.antes.correccion).length;
  r.vendedoresNuevos = vendedoresSinRegistrar([...r.nuevas, ...r.cambiadas.map((c) => c.despues)], datos.vendedores);
  r.productosNuevos = productosSinRegistrar(r.nuevas, productosDelPeriodo(datos, periodo));
  return r;
}

/** La fila tiene la marca "PR" y nadie decidió otra cosa sobre la venta. */
const seMarca = (recibida, antes) => Boolean(recibida.marcaPR && !antes?.provis && !decididaAntes(antes));

/** Las ventas que una carga marca como Provis con las opciones elegidas. */
export const provisDeCarga = (c, { marcarProvis = false, incluirOtrasFechas = false } = {}) => (!marcarProvis ? []
  : [...c.conMarca, ...(incluirOtrasFechas ? c.otrasFechas.filter((l) => seMarca(l, c.recuperadas.get(l))) : [])]);

/** Ventas y monto por vendedor, para contrastar con el total que muestra SIEERP. */
export function totalesPorVendedor(lineas) {
  const m = new Map();
  for (const l of lineas) {
    const x = m.get(l.codigoVendedor) ?? { codigo: l.codigoVendedor, nombre: l.nombreVendedor, ventas: 0, montos: [] };
    x.ventas += 1;
    x.montos.push(l.total);
    m.set(l.codigoVendedor, x);
  }
  return [...m.values()].map(({ montos, ...x }) => ({ ...x, total: sumar(montos) })).sort((a, b) => a.codigo.localeCompare(b.codigo));
}

/** Qué se hace con las ventas cargadas antes que el archivo ya no trae. Nunca se excluyen sin que se elija. */
export const AUSENTES = Object.freeze({ CONSERVAR: 'conservar', REVISAR: 'revisar', EXCLUIR: 'excluir' });

const POCAS_AUSENTES = 5;
const PARTE_AUSENTE = 0.1;

/**
 * Con pocas ausentes, lo probable es que se anularan y se proponen para revisar. Si faltan muchas, o más de
 * la mitad de lo cargado en esas fechas, lo probable es que el archivo esté incompleto.
 */
export function tratoSugerido({ ausentes: { length: faltan }, comparables }) {
  const pocas = faltan <= comparables * PARTE_AUSENTE || (faltan <= POCAS_AUSENTES && faltan <= comparables / 2);
  return pocas ? AUSENTES.REVISAR : AUSENTES.CONSERVAR;
}

/**
 * Las ausentes que se tratan: si el archivo es de todos los vendedores, también las de los que no menciona. Con
 * «decidirOtraVez», también las que se dejaron como estaban en una carga anterior.
 */
export const ausentesDe = (c, { todosLosVendedores = false, decidirOtraVez = false } = {}) => (todosLosVendedores || decidirOtraVez
  ? [...c.ausentes, ...(todosLosVendedores ? c.deSinVendedor : []), ...(decidirOtraVez ? c.ausentesDecididas : [])] : c.ausentes);

/** Las que una carga cambiaría: al señalar, las que ya estaban señaladas quedan igual. */
const ausentesQueCambian = (c, { ausentes = AUSENTES.CONSERVAR, todosLosVendedores, decidirOtraVez } = {}) => (ausentes === AUSENTES.CONSERVAR ? []
  : ausentesDe(c, { todosLosVendedores, decidirOtraVez }).filter((l) => ausentes === AUSENTES.EXCLUIR || !l.falta));

/** Cantidad de ventas que cambian el cálculo o su estado con las opciones elegidas. No cuenta las informativas. */
export function ventasQueCambian(c, opciones = {}) {
  return c.nuevas.length + c.cambiadas.length + c.reaparecen.length + c.soloVersion.length + (opciones.marcarProvis ? c.soloMarca.length : 0) + (opciones.incluirOtrasFechas ? c.otrasFechas.length : 0) + ausentesQueCambian(c, opciones).length;
}

/** Lo que cambió desde la última vez que se decidió sobre la venta, aunque hayan llegado varias cargas. */
function cambiosSinConfirmar(cambio, campos, previa, despues) {
  const acumulados = new Map(cambio?.porConfirmar ? cambio.campos.map((c) => [c.campo, c.antes]) : []);
  for (const c of campos) if (!acumulados.has(c)) acumulados.set(c, previa[c] ?? null);
  const quedan = [...acumulados].map(([campo, antes]) => ({ campo, antes, despues: despues[campo] ?? null })).filter((c) => (c.antes ?? '') !== (c.despues ?? ''));
  // Si volvió a los datos ya revisados, se muestra el último cambio: la venta igual espera una confirmación.
  return quedan.length ? quedan : campos.map((campo) => ({ campo, antes: previa[campo] ?? null, despues: despues[campo] ?? null }));
}

export const propios = (l) => Object.fromEntries([...CAMPOS_PROPIOS, ...CAMPOS_DE_CARGA].filter((k) => l[k] !== undefined).map((k) => [k, l[k]]));

/** Días de carga que se conservan en el historial, sumando todos los periodos. */
export const TOPE_DIAS_DE_CARGA = 5;

/**
 * Las cargas más recientes de todos los periodos, de la última a la más antigua, con el periodo al que se
 * aplicaron. Los archivos de un mismo día cuentan como una sola carga: con uno por vendedor, cinco archivos no
 * llegan a una semana.
 */
export function cargasRecientes(periodos) {
  const todas = periodos.flatMap((p) => (p.cargas ?? []).map((c) => ({ ...c, periodo: p.id }))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const dias = new Set([...new Set(todas.map((c) => diaDeCarga(c.fecha)))].slice(0, TOPE_DIAS_DE_CARGA));
  return todas.filter((c) => dias.has(diaDeCarga(c.fecha)));
}

/** Las cargas agrupadas por día y periodo, en el mismo orden: [{ id, dia, periodo, cargas }]. */
export function cargasPorDia(cargas) {
  const m = new Map();
  for (const c of cargas) {
    const dia = diaDeCarga(c.fecha);
    const id = `${dia}|${c.periodo}`;
    if (!m.has(id)) m.set(id, { id, dia, periodo: c.periodo, cargas: [] });
    m.get(id).cargas.push(c);
  }
  return [...m.values()];
}

/** Retira los registros de carga más antiguos. Las ventas que trajeron y lo que se decidió sobre ellas no se tocan. */
function conCargasRecientes(periodos) {
  const quedan = new Set(cargasRecientes(periodos).map((c) => `${c.periodo}|${c.id}`));
  return periodos.map((p) => (p.cargas?.some((c) => !quedan.has(`${p.id}|${c.id}`))
    ? { ...p, cargas: p.cargas.filter((c) => quedan.has(`${p.id}|${c.id}`)) } : p));
}

/**
 * El archivo más reciente que se cargó en el periodo con ventas de alguno de esos vendedores. Se recuerdan todos,
 * aunque la carga ya no esté en el historial.
 */
export function ultimaDescarga(periodo, vendedores) {
  const conocidas = new Set((periodo.descargas ?? []).map((d) => d.id));
  return [...(periodo.descargas ?? []), ...(periodo.cargas ?? []).filter((c) => c.modificado && !conocidas.has(c.id))]
    .filter((d) => !d.vendedores || d.vendedores.some((v) => vendedores.includes(v)))
    .reduce((m, d) => (!m || d.modificado > m.modificado ? d : m), null);
}

/** Las cargas de un filtro: la que tiene ese identificador o todas las de ese día. */
export const cargasDelFiltro = (periodo, filtro) => (filtro ? (periodo.cargas ?? []).filter((c) => c.id === filtro || diaDeCarga(c.fecha) === filtro).map((c) => c.id) : []);

/** Una venta llegó, cambió o dejó de figurar con esa carga. */
export const esDeCarga = (linea, idCarga) => linea.carga === idCarga || linea.cambio?.carga === idCarga || linea.falta?.carga === idCarga || linea.version?.carga === idCarga || linea.marcaExcel === idCarga;

/** La venta con sus datos nuevos y lo que la persona había decidido. Si cambió el pago, vuelve a revisión. */
function conservarDecision(antes, { previa, despues, campos, regresa = false }, ahora) {
  const { revisada: marcada, excluida, falta, ...resto } = propios(antes);
  if (campos.includes('precioVenta')) delete resto.precioExcel;
  // La señal de ausente termina cuando la venta vuelve a figurar, y con ella vuelve la revisión que tenía.
  const revisada = marcada || falta?.revisada;
  return {
    ...despues, ...resto,
    ...(excluida && !regresa ? { excluida } : {}),
    ...(excluida === false ? { excluida } : {}),
    ...(revisada && !campos.length ? { revisada } : {}),
    ...(campos.length ? { previos: [...new Set([...(resto.previos ?? []), firma(previa)])] } : {}),
    ...(campos.length || regresa ? {
      cambio: {
        carga: ahora,
        campos: cambiosSinConfirmar(resto.cambio, campos, previa, despues),
        porConfirmar: Boolean(!(excluida && !regresa) && (revisada || resto.correccion || resto.cambio?.porConfirmar || (regresa && (falta || resto.version?.descartada)))),
      },
    } : {}),
  };
}

/** Señala las versiones de una venta: todas cuentan y esperan en Por revisar hasta que se decida. */
const conVersion = (l, version, ahora) => (version ? { ...l, version: { ...version, carga: ahora, porConfirmar: !l.excluida } } : l);

/** Señala una venta que el archivo ya no trae: sigue contando y espera en Por revisar hasta que se decida. */
function senalar(antes, ahora) {
  if (antes.falta) return antes;
  const { revisada, ...resto } = antes;
  return { ...resto, falta: { carga: ahora, porConfirmar: true, ...(revisada ? { revisada } : {}) } };
}

function excluirAusente({ falta, ...antes }) {
  return { ...antes, ...(falta?.revisada ? { revisada: true } : {}), excluida: true, ausente: true };
}

/** Lo que hace falta para devolver una venta a como estaba antes de una carga (deshacerCarga.js). */
function comoEstaba(antes, despues, detalle) {
  const ajenos = new Set([...CAMPOS_PROPIOS, ...CAMPOS_DE_CARGA, 'ausente', 'filaOrigen']);
  const datos = [...new Set([...Object.keys(antes), ...Object.keys(despues)])].filter((c) => !ajenos.has(c) && antes[c] !== despues[c]);
  return {
    datos: Object.fromEntries(datos.map((c) => [c, antes[c] ?? null])),
    ...(detalle ? { campos: detalle.campos ?? [], regresa: Boolean(detalle.regresa), ...(detalle.senal ? { senal: detalle.senal } : {}), propios: { ...propios(antes), ...(antes.ausente ? { ausente: true } : {}) } } : {}),
  };
}

/**
 * Aplica la comparación al periodo. Las correcciones y exclusiones hechas a mano se conservan;
 * una venta que cambió en SIEERP deja de figurar como revisada, y si ya se había revisado o corregido
 * vuelve a «Por revisar» con lo que cambió.
 * @param opciones.marcarProvis marcar como Provis las ventas que en el Excel tienen la marca "PR"
 * @param opciones.deComisiones es su Excel de comisiones: un precio puede venir corregido a mano
 * @param opciones.filas  filas del archivo que no se pudieron leer y quedan pendientes en este periodo (filasPendientes.js)
 * @param opciones.leidas las ventas que sí se leyeron: una fila pendiente que llega corregida sale de la lista
 * @param opciones.recordarAusentes la persona eligió dejar como están las ausentes: no se le preguntan otra vez
 */
export const aplicarCarga = (idPeriodo, comparacion, opciones = {}, ahora = new Date().toISOString()) => (datos) => {
  if (datos.periodos.find((p) => p.id === idPeriodo)?.estado === 'cerrado') return datos;
  const { incluirOtrasFechas = false, registrarVendedores = false, nombreVendedor = (n) => n, archivo = '', persona = '', modificado = null, grupo = null, deComisiones = false, filas = [], leidas = [] } = opciones;
  const actual = datos.periodos.find((p) => p.id === idPeriodo);
  const reemplazos = new Map();
  const detalle = new Map();
  for (const l of comparacion.informativas) reemplazos.set(l.id, (antes) => ({ ...l, ...propios(antes), ...(antes.deExcel ? { deExcel: true } : {}) }));
  for (const { antes: previa, despues, campos, regresa } of comparacion.cambiadas) {
    detalle.set(despues.id, { campos, regresa });
    reemplazos.set(despues.id, (antes) => conservarDecision(antes, { previa, despues, campos, regresa }, ahora));
  }
  for (const l of comparacion.reaparecen) {
    detalle.set(l.id, { senal: 'retirada' });
    reemplazos.set(l.id, (antes) => conservarDecision(antes, { previa: antes, despues: l, campos: [] }, ahora));
  }
  for (const l of comparacion.soloVersion) {
    if (!reemplazos.has(l.id)) reemplazos.set(l.id, (antes) => antes);
    detalle.set(l.id, { senal: 'version' });
  }
  const marcadas = new Set(provisDeCarga(comparacion, opciones).map((l) => l.id));
  if (opciones.marcarProvis) {
    for (const l of comparacion.soloMarca) {
      if (!reemplazos.has(l.id)) reemplazos.set(l.id, (antes) => antes);
      detalle.set(l.id, { senal: 'marca' });
    }
  }
  const ausentes = ausentesQueCambian(comparacion, opciones);
  const excluidas = opciones.ausentes === AUSENTES.EXCLUIR ? ausentes : [];
  const senaladas = opciones.ausentes === AUSENTES.REVISAR ? ausentes : [];
  for (const l of excluidas) reemplazos.set(l.id, excluirAusente);
  for (const l of senaladas) {
    detalle.set(l.id, { senal: 'puesta' });
    reemplazos.set(l.id, (antes) => senalar(antes, ahora));
  }
  const agregadas = [...comparacion.nuevas, ...(incluirOtrasFechas ? comparacion.otrasFechas : [])].map((recibida) => {
    const l = { ...sinMarcaPR(recibida) };
    const decidida = comparacion.recuperadas.get(recibida);
    const version = comparacion.versiones.get(l.id) ?? l.version;
    if (deComisiones) l.deExcel = true;
    if (!decidida) return conVersion({ ...l, carga: ahora }, version, ahora);
    const campos = cambiosDeCalculo(decidida, l, actual.config?.recargos);
    return conVersion({ ...conservarDecision(decidida, { previa: decidida, despues: l, campos }, ahora), carga: ahora }, version, ahora);
  });
  const usadas = new Set(agregadas.map((l) => l.id));
  const recuperadas = new Set([...comparacion.recuperadas].filter(([l]) => usadas.has(l.id)).map(([, decidida]) => decidida));
  const vendedoresNuevos = registrarVendedores
    ? comparacion.vendedoresNuevos.filter((v) => !datos.vendedores.some((x) => x.codigo === v.codigo)).map((v) => ({ codigo: v.codigo, nombre: nombreVendedor(v.nombre) || v.codigo, estado: 'activo' })) : [];

  // Se guarda solo lo que cambió, para poder deshacer la carga mientras siga en el historial.
  const previas = {};
  const lineas = actual.lineas.map((l) => {
    const cambiada = reemplazos.get(l.id)?.(l);
    if (!cambiada) return l;
    const nueva = conVersion(sinMarcaPR(cambiada), comparacion.versiones.get(l.id), ahora);
    if (deComisiones && detalle.get(l.id)?.campos?.length) nueva.deExcel = true;
    if (!nueva.ausente) previas[l.id] = comoEstaba(l, nueva, detalle.get(l.id));
    return nueva;
  });

  const conFilas = conFilasPendientes(actual, { nuevas: filas, leidas }, ahora);
  const quedan = new Set(conFilas.filasPendientes ?? []);
  const llegaron = (actual.filasPendientes ?? []).filter((f) => !quedan.has(f));

  const carga = {
    id: ahora, fecha: ahora, archivo, persona, ...(modificado ? { modificado } : {}),
    ...(grupo ? { grupo } : {}),
    vendedores: comparacion.vendedores,
    ...(incluirOtrasFechas || !comparacion.rango ? { desde: comparacion.desde, hasta: comparacion.hasta } : comparacion.rango),
    nuevas: agregadas.length, cambiadas: comparacion.cambiadas.length, iguales: comparacion.iguales,
    excluidas: excluidas.length, senaladas: senaladas.length, ...(marcadas.size ? { provis: marcadas.size } : {}),
    deshacer: { previas, ausentes: excluidas.map((l) => l.id), vendedores: vendedoresNuevos, ...(llegaron.length ? { filas: llegaron } : {}) },
  };
  return marcarDesdeExcel(idPeriodo, marcadas, ahora)({
    ...datos,
    vendedores: vendedoresNuevos.length ? [...datos.vendedores, ...vendedoresNuevos] : datos.vendedores,
    periodos: conCargasRecientes(datos.periodos.map((p) => (p.id !== idPeriodo ? p : conAusentesDecididas({
      ...conFilas,
      lineas: [...lineas, ...agregadas],
      cargas: [...(p.cargas ?? []), carga],
      ...(modificado ? { descargas: [...(p.descargas ?? []), { id: ahora, archivo, modificado, vendedores: comparacion.vendedores }] } : {}),
      ...(recuperadas.size ? { retiradas: p.retiradas.filter((l) => !recuperadas.has(l)) } : {}),
    }, {
      conservadas: opciones.recordarAusentes && opciones.ausentes === AUSENTES.CONSERVAR ? ausentesDe(comparacion, opciones) : [],
      figuran: [...comparacion.figuranOtraVez, ...ausentes.map((l) => l.id)],
    }, ahora)))),
    historial: [...(datos.historial ?? []), { fecha: ahora, accion: 'cargar-ventas', periodo: idPeriodo, archivo, persona, nuevas: carga.nuevas, cambiadas: carga.cambiadas, excluidas: carga.excluidas, senaladas: carga.senaladas, ...(carga.provis ? { provis: carga.provis } : {}) }],
  });
};
