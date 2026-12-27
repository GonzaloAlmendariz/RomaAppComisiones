// Listas de precios ya aplicadas a un periodo: qué cambió cada una, para poder quitarla completa, y las que se
// guardan porque rigen después. Funciones puras.
//
// periodo.listasAplicadas  [{ id, lista, desde, archivo, fecha, productos, paquetes, codigos, rige, heredada }]
//   productos  { [código]: { antes, despues } }: el precio que ocupaba ese lugar y el que dejó la lista. antes es null
//              si no había ninguno, y nuevo: true si la lista agregó el producto. El lugar es el precio del inicio del periodo o el de una fecha
//   paquetes   { antes, despues }: los del periodo, solo si la lista los cambió
//   codigos    todos los productos que trae la lista, también los que no cambian. Falta en las que se aplicaron antes de anotarlo
//   rige       la fecha que dice la lista, si es anterior al periodo
//   heredada   true si se llevó desde un periodo anterior
// periodo.promociones      [{ titulo, lista, desde, filas }]: no cambian precios, solo se citan al revisar una venta
// datos.listasGuardadas    [{ id, nombre, desde, archivo, lista, vaciaNoPaga, filaElegida, decisiones }]
//   listas leídas que rigen en un periodo donde todavía no se aplican

import { alCierre, CAMPOS_VIGENCIA, cambiosDentroDelPeriodo, paquetesAlCierre } from './listasPrecios.js';
import { sinCeros } from './sieerp.js';

const DE_INICIO = [...CAMPOS_VIGENCIA, 'origen'];
const nulo = (v) => v ?? null;
const mismo = (a, b) => (!a || !b ? !a && !b : [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => nulo(a[k]) === nulo(b[k])));
const texto = (x) => JSON.stringify(x ?? []);
export const idDeLista = (desde, lista) => `${desde}|${lista}`;

/** Lo que tiene un producto en un lugar: su vigencia de esa fecha o los valores del inicio. */
function precioEn(producto, desde) {
  if (!producto) return null;
  if (desde) return producto.vigencias?.find((v) => v.desde === desde) ?? null;
  return Object.fromEntries(DE_INICIO.filter((c) => producto[c] !== undefined).map((c) => [c, producto[c]]));
}

function conPrecio(producto, desde, precio) {
  if (!desde) return { ...Object.fromEntries(Object.entries(producto).filter(([k]) => !DE_INICIO.includes(k))), ...precio };
  const { vigencias = [], ...resto } = producto;
  const quedan = [...vigencias.filter((v) => v.desde !== desde), ...(precio ? [precio] : [])].sort((a, b) => a.desde.localeCompare(b.desde));
  return quedan.length ? { ...resto, vigencias: quedan } : resto;
}

/** Lugar de los precios de una lista: null si rige desde el inicio del periodo. */
const lugarDe = (periodo, desde) => (desde > periodo.desde ? desde : null);

/**
 * Anota en el periodo lo que cambió una lista, para poder quitarla. Si la misma lista se aplica otra vez, conserva
 * lo que había antes de la primera.
 * @param antes   el periodo sin la lista
 * @param despues el periodo con sus productos y paquetes
 */
export function anotarLista(antes, despues, { lista, desde, archivo = '', fecha, codigos, rige, heredada }) {
  const lugar = lugarDe(despues, desde);
  const id = idDeLista(desde, lista);
  const previa = despues.listasAplicadas?.find((l) => l.id === id);
  const de = new Map((antes.productos ?? []).map((p) => [p.codigo, p]));
  const productos = { ...previa?.productos };
  for (const p of despues.productos) {
    const anterior = productos[p.codigo];
    // Un producto que agregó la lista tiene su precio como el del inicio, aunque ella rija desde otra fecha.
    if (!de.has(p.codigo) || anterior?.nuevo) { productos[p.codigo] = { nuevo: true, antes: null, despues: precioEn(p, null) }; continue; }
    const [a, d] = [precioEn(de.get(p.codigo), lugar), precioEn(p, lugar)];
    if (!mismo(a, d)) productos[p.codigo] = { antes: anterior && mismo(anterior.despues, a) ? anterior.antes : a, despues: d };
  }
  const cambianPaquetes = texto(antes.paquetes) !== texto(despues.paquetes);
  const paquetes = !cambianPaquetes ? previa?.paquetes
    : { antes: previa?.paquetes && texto(previa.paquetes.despues) === texto(antes.paquetes) ? previa.paquetes.antes : antes.paquetes ?? [], despues: despues.paquetes ?? [] };
  // Una versión con los mismos precios también se anota: dice qué lista rige y qué productos trae.
  if (!Object.keys(productos).length && !paquetes && (!codigos || heredada)) return despues;
  const registro = { id, lista, desde, archivo, fecha, productos, ...(paquetes ? { paquetes } : {}), ...(codigos ? { codigos } : {}), ...(rige ? { rige } : {}), ...(heredada ? { heredada } : {}) };
  return { ...despues, listasAplicadas: [...(despues.listasAplicadas ?? []).filter((l) => l.id !== id), registro] };
}

/**
 * Listas aplicadas al periodo, en orden: [{ id, lista, desde, inicio, productos }].
 * Las que se aplicaron antes de que la app lo anotara solo se reconocen si rigen desde una fecha del periodo.
 */
export function listasDelPeriodo(periodo) {
  const anotadas = (periodo.listasAplicadas ?? []).map((l) => ({ id: l.id, lista: l.lista || 'Lista sin nombre', desde: l.desde, inicio: !lugarDe(periodo, l.desde), productos: Object.keys(l.productos).length }));
  const con = new Set(anotadas.map((l) => l.id));
  const otras = cambiosDentroDelPeriodo(periodo.productos ?? []).filter((l) => !con.has(idDeLista(l.desde, l.clave))).map((l) => ({ id: idDeLista(l.desde, l.clave), lista: l.lista, desde: l.desde, inicio: false, productos: l.productos }));
  return [...anotadas, ...otras].sort((a, b) => a.desde.localeCompare(b.desde) || a.lista.localeCompare(b.lista));
}

/** Lo que se sabe de una lista que se aplicó antes de anotar: sus precios con fecha, y ninguno anterior. */
function sinAnotar(periodo, id) {
  const productos = {};
  for (const p of periodo.productos ?? []) for (const v of p.vigencias ?? []) if (idDeLista(v.desde, v.lista ?? '') === id) productos[p.codigo] = { antes: null, despues: v };
  const [desde] = id.split('|');
  return Object.keys(productos).length ? { id, desde, lista: id.slice(desde.length + 1), productos } : null;
}

/**
 * Quita una lista del periodo y devuelve los precios que había antes. Un precio que cambió después de aplicarla no
 * se toca: puede ser una corrección hecha a mano o el de otra lista.
 * @returns {{ periodo, cambian: number, agregados: number, conservan: { codigo, descripcion }[] }} agregados: productos que salen
 */
export function quitarLista(periodo, id) {
  const l = periodo.listasAplicadas?.find((x) => x.id === id) ?? sinAnotar(periodo, id);
  if (!l) return { periodo, cambian: 0, agregados: 0, conservan: [] };
  const lugar = lugarDe(periodo, l.desde);
  const conservan = [];
  let cambian = 0;
  let agregados = 0;
  const productos = periodo.productos.flatMap((p) => {
    const r = l.productos[p.codigo];
    if (!r) return [p];
    if (!mismo(precioEn(p, r.nuevo ? null : lugar), r.despues) || (r.nuevo && p.vigencias?.some((v) => v.desde !== lugar))) { conservan.push({ codigo: p.codigo, descripcion: p.descripcion }); return [p]; }
    if (r.nuevo) { agregados += 1; return []; }
    cambian += 1;
    return [conPrecio(p, lugar, r.antes)];
  });
  // Si otra lista cambió después los paquetes, solo salen los de esta.
  const paquetes = l.paquetes && texto(l.paquetes.despues) === texto(periodo.paquetes) ? l.paquetes.antes
    : (periodo.paquetes ?? []).filter((x) => !(x.lista === l.lista && x.desde === l.desde));
  const { listasAplicadas = [], promociones = [], paquetes: _, ...resto } = periodo;
  const quedan = { listasAplicadas: listasAplicadas.filter((x) => x.id !== id), promociones: promociones.filter((x) => !(x.lista === l.lista && x.desde === l.desde)), paquetes };
  return { periodo: { ...resto, productos, ...Object.fromEntries(Object.entries(quedan).filter(([, v]) => v.length)) }, cambian, agregados, conservan };
}

/**
 * Lleva a un periodo ya abierto un cambio de precios del anterior. Solo cambia lo que ese periodo heredó: un producto
 * que ya tiene otro precio lo conserva.
 * @returns {{ periodo, cambian: string[], conservan: string[] }} códigos de producto
 */
export function llevarAlSiguiente(antes, despues, siguiente) {
  const [de, a] = [antes, despues].map((p) => new Map((p.productos ?? []).map((x) => [x.codigo, alCierre(x)])));
  const cambian = [];
  const conservan = [];
  const productos = (siguiente.productos ?? []).map((p) => {
    const [x, y] = [de.get(p.codigo), a.get(p.codigo)];
    if (!x || !y) return p;
    const campos = CAMPOS_VIGENCIA.filter((c) => nulo(x[c]) !== nulo(y[c]));
    if (!campos.length || campos.every((c) => nulo(p[c]) === nulo(y[c]))) return p;
    if (!campos.every((c) => nulo(p[c]) === nulo(x[c]))) { conservan.push(p.codigo); return p; }
    cambian.push(p.codigo);
    return { ...p, ...Object.fromEntries(campos.map((c) => [c, y[c]])), ...(y.origen ? { origen: y.origen } : {}) };
  });
  const estan = new Set(productos.map((p) => p.codigo));
  for (const [codigo, p] of a) if (!de.has(codigo) && !estan.has(codigo)) { productos.push({ ...p }); cambian.push(codigo); }
  const heredados = (p) => paquetesAlCierre(p).map((x) => ({ ...x, desde: siguiente.desde }));
  const paquetes = texto(heredados(antes)) !== texto(heredados(despues)) && texto(siguiente.paquetes) === texto(heredados(antes)) ? heredados(despues) : siguiente.paquetes;
  return { periodo: { ...siguiente, productos, ...(paquetes ? { paquetes } : {}) }, cambian, conservan };
}

function quitarDelSiguiente(p, id) {
  const r = quitarLista(p, id);
  const conservan = new Set(r.conservan.map((x) => x.codigo));
  return { periodo: r.periodo, cambian: Object.keys(p.listasAplicadas.find((l) => l.id === id).productos).filter((c) => !conservan.has(c)), conservan: [...conservan] };
}

/** Periodos ya abiertos después de este, hasta el primero cerrado. */
export function siguientesAbiertos(datos, periodo) {
  const siguen = datos.periodos.filter((p) => p.desde > periodo.desde).sort((a, b) => a.desde.localeCompare(b.desde));
  const cerrado = siguen.findIndex((p) => p.estado === 'cerrado');
  return cerrado < 0 ? siguen : siguen.slice(0, cerrado);
}

/**
 * Lleva un cambio de precios a cada periodo abierto que sigue: [{ antes, periodo, cambian, conservan }].
 * quitar: la lista que se quita. Donde también está aplicada, se quita de ahí.
 */
export function llevarALosSiguientes(datos, antes, despues, { quitar = null } = {}) {
  let [a, d] = [antes, despues];
  return siguientesAbiertos(datos, antes).map((p) => {
    const suya = quitar && p.listasAplicadas?.find((l) => l.lista === quitar && l.desde === p.desde);
    const r = suya ? quitarDelSiguiente(p, suya.id) : llevarAlSiguiente(a, d, p);
    [a, d] = [p, r.periodo];
    return { antes: p, ...r };
  });
}

/* ───────── Precios corregidos a mano ───────── */

const ES_CORRECCION = new Set(['corregir-precio', 'completar-producto']);

/**
 * Precios que la persona corrigió en este periodo y que la lista cambiaría en el mismo lugar.
 * Una lista que rige desde otra fecha no los toca: agrega los suyos desde ese día.
 * @returns [{ codigo, descripcion, campos: { campo, corregido, lista }[] }]
 */
export function corregidosQueCambian(historial = [], periodo, productos, conLista, desde) {
  const lugar = lugarDe(periodo, desde);
  const nuevos = new Map(conLista.map((p) => [p.codigo, p]));
  const corregidos = new Map();
  for (const e of historial) {
    if (e.periodo !== periodo.id || !ES_CORRECCION.has(e.accion)) continue;
    for (const c of e.cambios ?? []) if (CAMPOS_VIGENCIA.includes(c.dato) && nulo(c.antes) !== null) corregidos.set(`${e.producto}|${c.dato}`, c.ahora);
  }
  return productos.flatMap((p) => {
    const [actual, nuevo] = [precioEn(p, lugar), precioEn(nuevos.get(p.codigo), lugar)];
    if (!actual || !nuevo) return [];
    const campos = CAMPOS_VIGENCIA.filter((c) => corregidos.has(`${p.codigo}|${c}`) && nulo(corregidos.get(`${p.codigo}|${c}`)) === nulo(actual[c]) && nulo(actual[c]) !== nulo(nuevo[c]))
      .map((campo) => ({ campo, corregido: nulo(actual[campo]), lista: nulo(nuevo[campo]) }));
    return campos.length ? [{ codigo: p.codigo, descripcion: p.descripcion, campos }] : [];
  });
}

/* ───────── Listas guardadas para otro periodo ───────── */

/** Listas guardadas que rigen en el periodo y todavía no se aplican. Un periodo cerrado no espera ninguna. */
export const listasPorAplicar = (datos, periodo) => (periodo.estado === 'cerrado' ? [] : datos.listasGuardadas ?? []).filter((l) => l.desde >= periodo.desde && l.desde <= periodo.hasta);

/** Listas guardadas para un periodo que todavía no se abre. */
export const listasEnEspera = (datos) => (datos.listasGuardadas ?? []).filter((l) => !datos.periodos.some((p) => l.desde >= p.desde && l.desde <= p.hasta));

/* ───────── Promociones ───────── */

/** Las promociones del comunicado que se pueden reconocer en una venta: las que dicen el código y el precio. */
export const promocionesDeLista = (leida, { lista, desde }) => (leida.promociones ?? []).filter((p) => !p.motivo)
  .map((p) => ({ titulo: p.titulo, lista, desde, filas: p.filas.filter((f) => f.codigo && f.p3 !== null).map(({ codigo, descripcion, p1, p2, p3 }) => ({ codigo, descripcion, p1, p2, p3 })) }))
  .filter((p) => p.filas.length);

/** Las del periodo con las de una lista. Aplicarla otra vez reemplaza las suyas. */
export const conPromociones = (periodo, nuevas, { lista, desde }) => {
  const promociones = [...(periodo.promociones ?? []).filter((p) => !(p.lista === lista && p.desde === desde)), ...nuevas];
  return promociones.length || periodo.promociones ? { ...periodo, promociones } : periodo;
};

/**
 * Promociones con las que coincide el precio de una venta por debajo de la lista: [{ titulo, lista, desde, precio }].
 * Solo informa: que la promoción valga para esa venta lo decide la persona.
 */
export function promocionesDeLaVenta(periodo, linea, { factor = 1 } = {}) {
  if (!(linea.precioVenta > 0)) return [];
  return (periodo.promociones ?? []).filter((p) => p.desde <= linea.fecha).flatMap((p) => {
    const f = p.filas.find((x) => sinCeros(x.codigo) === sinCeros(linea.codigoProducto));
    const precio = f && [f.p3, f.p2, f.p1].find((x) => x !== null && Math.abs(Math.round(x * factor) - linea.precioVenta) <= 1);
    return precio ? [{ titulo: p.titulo, lista: p.lista, desde: p.desde, precio }] : [];
  });
}
