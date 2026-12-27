// Varias listas de precios vigentes a la vez. Cada lista tiene sus productos, su grupo y sus versiones: una versión
// nueva reemplaza a la anterior de la misma lista y no toca las demás. Funciones puras.
//
// datos.listasPrecios  [{ id, nombre, grupo, versiones }]
//   nombre     de la lista, por ejemplo «Liquidación 1»
//   grupo      de GRUPOS o escrito a mano. Vacío si falta elegirlo
//   versiones  nombres de lo aplicado, por ejemplo «Lista 97». Un nombre pertenece a una sola lista
//
// Lo aplicado en cada periodo (listasAplicadas.js) sigue siendo la única fuente de fechas y productos: aquí solo se
// anota a qué lista pertenece. Lo que se aplicó sin anotarlo se muestra como una lista propia, sin grupo.

import { ORIGEN_INICIAL } from './listaInicial.js';
import { listasDelPeriodo } from './listasAplicadas.js';
import { productosDelPeriodo } from './listasPrecios.js';
import { sumarDias } from './periodo.js';
import { sinCeros } from './sieerp.js';

export const GRUPOS = ['Liquidación', 'Importados', 'Exclusivos', 'General'];
export const SIN_GRUPO = 'Sin grupo';

const llano = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const mismoNombre = (a, b) => llano(a) === llano(b);

/**
 * Cada versión aplicada, una sola vez aunque siga en los periodos siguientes, por fecha. Si dos rigen desde el mismo
 * día, primero la que se aplicó antes: la última es la que vale.
 * @returns [{ nombre, desde, archivo, codigos: Set, sinFecha }] sinFecha: solo se sabe que ya regía ese día
 */
export function versionesAplicadas(datos) {
  const versiones = new Map();
  const vistas = new Set();
  for (const p of datos.periodos ?? []) {
    const anotadas = new Map((p.listasAplicadas ?? []).map((l) => [l.id, l]));
    const productos = productosDelPeriodo(datos, p);
    const delPeriodo = [];
    for (const l of listasDelPeriodo({ ...p, productos })) {
      const a = anotadas.get(l.id);
      // La que se llevó desde el periodo anterior no es otra versión.
      if (vistas.has(l.lista) && (a?.heredada || (a && !a.codigos && l.inicio))) continue;
      const codigos = a ? a.codigos ?? Object.keys(a.productos) : productos.filter((x) => x.vigencias?.some((v) => v.desde === l.desde && (v.lista || 'Lista sin nombre') === l.lista)).map((x) => x.codigo);
      delPeriodo.push({ nombre: l.lista, desde: a?.rige ?? l.desde, archivo: a?.archivo ?? '', codigos: new Set(codigos), lugar: a ? p.listasAplicadas.indexOf(a) : -1 });
    }
    delPeriodo.sort((a, b) => a.lugar - b.lugar);
    delPeriodo.forEach(({ lugar: _, ...v }) => { versiones.set(`${v.desde}|${v.nombre}`, v); vistas.add(v.nombre); });
    const deInicio = new Map();
    for (const x of productos) if (x.origen && x.origen !== ORIGEN_INICIAL && !vistas.has(x.origen)) deInicio.set(x.origen, [...(deInicio.get(x.origen) ?? []), x.codigo]);
    for (const [nombre, codigos] of deInicio) { versiones.set(`${p.desde}|${nombre}`, { nombre, desde: p.desde, archivo: '', codigos: new Set(codigos), sinFecha: true }); vistas.add(nombre); }
  }
  return [...versiones.values()].sort((a, b) => a.desde.localeCompare(b.desde));
}

/**
 * Listas de precios con sus versiones, ordenadas por grupo y nombre.
 * @returns [{ id, nombre, grupo, suelta, versiones: [{ nombre, desde, hasta, archivo, codigos, entran, salen, sinFecha }] }]
 *   suelta   se aplicó sin decir a qué lista pertenece
 *   hasta    último día antes de la versión que la reemplaza, o null si nada la reemplaza
 *   entran y salen  códigos frente a la versión anterior
 */
export function listasDePrecios(datos) {
  const listas = new Map((datos.listasPrecios ?? []).map((l) => [l.id, { ...l, suelta: false, versiones: [] }]));
  const dueña = (nombre) => (datos.listasPrecios ?? []).find((l) => l.versiones.some((v) => mismoNombre(v, nombre)));
  for (const v of versionesAplicadas(datos)) {
    const id = dueña(v.nombre)?.id ?? `suelta|${v.nombre}`;
    if (!listas.has(id)) listas.set(id, { id, nombre: v.nombre, grupo: '', suelta: true, versiones: [] });
    listas.get(id).versiones.push(v);
  }
  const lugar = (g) => (GRUPOS.includes(g) ? GRUPOS.indexOf(g) : g ? GRUPOS.length : GRUPOS.length + 1);
  return [...listas.values()].filter((l) => l.versiones.length).map((l) => ({
    ...l,
    versiones: l.versiones.map((v, i, todas) => {
      const previa = todas[i - 1]?.codigos;
      const siguiente = todas.slice(i + 1).find((x) => x.desde > v.desde);
      return { ...v, hasta: siguiente ? sumarDias(siguiente.desde, -1) : null,
        entran: previa ? [...v.codigos].filter((c) => !previa.has(c)) : [], salen: previa ? [...previa].filter((c) => !v.codigos.has(c)) : [] };
    }),
  })).sort((a, b) => lugar(a.grupo) - lugar(b.grupo) || a.grupo.localeCompare(b.grupo, 'es') || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}

/** La versión de una lista que rige en una fecha, o null si todavía ninguna. */
export const versionEnFecha = (lista, fecha) => lista.versiones.filter((v) => v.desde <= fecha).at(-1) ?? null;

/** Las listas por grupo: [{ grupo, listas }]. */
export function porGrupo(listas) {
  const m = new Map();
  for (const l of listas) m.set(l.grupo || SIN_GRUPO, [...(m.get(l.grupo || SIN_GRUPO) ?? []), l]);
  return [...m].map(([grupo, suyas]) => ({ grupo, listas: suyas }));
}

/**
 * Qué lista rige el precio de cada producto en una fecha del periodo.
 * @returns Map código → { version, desde, lista, salio }
 *   version  nombre de lo aplicado, o null si el precio se escribió a mano o no se sabe de dónde vino
 *   lista    la de listasDePrecios a la que pertenece, o null
 *   salio    la versión vigente de esa lista ya no trae el producto: conserva el último precio que tuvo en ella
 */
export function listaQueRige(datos, periodo, fecha = periodo.hasta, listas = listasDePrecios(datos)) {
  const estado = new Map();
  for (const p of datos.periodos ?? []) {
    if (p.desde > periodo.desde) break;
    for (const x of productosDelPeriodo(datos, p)) {
      const previo = estado.get(x.codigo);
      // Lo que el periodo heredó del anterior conserva su lista y su fecha.
      const a = p.listasAplicadas?.find((l) => l.lista === x.origen && !l.heredada && l.productos[x.codigo]);
      let actual = previo && !(a && a.desde === p.desde) && (!x.origen || x.origen === previo.origen || x.origen === previo.version) ? previo : null;
      if (!actual) {
        actual = { version: x.origen ?? null, desde: a?.rige ?? a?.desde ?? p.desde };
      }
      for (const v of x.vigencias ?? []) if (v.desde <= (p.id === periodo.id ? fecha : p.hasta)) actual = { version: v.lista || null, desde: v.desde };
      estado.set(x.codigo, { version: actual.version, desde: actual.desde, origen: x.origen });
    }
  }
  const deVersion = new Map(listas.flatMap((l) => l.versiones.map((v) => [v.nombre, l])));
  const vigentes = new Map(listas.map((l) => [l.id, versionEnFecha(l, fecha)]));
  const presentes = new Set(productosDelPeriodo(datos, periodo).map((x) => x.codigo));
  return new Map([...estado].filter(([codigo]) => presentes.has(codigo)).map(([codigo, { version, desde }]) => {
    const lista = deVersion.get(version) ?? null;
    const vigente = lista && vigentes.get(lista.id);
    return [codigo, { version, desde, lista, salio: Boolean(vigente && !vigente.codigos.has(codigo)) }];
  }));
}

/* ───────── Al cargar una versión ───────── */

const PALABRAS = [['Liquidación', /liquidaci|remate|saldo/], ['Importados', /importad/], ['Exclusivos', /exclusiv/], ['General', /general/]];
export const grupoDelTitulo = (texto) => PALABRAS.find(([, re]) => re.test(llano(texto)))?.[0] ?? '';

/** Nombre para una lista nueva de un grupo: «Liquidación 2» si ya hay otra. */
export function nombreNuevo(listas, grupo) {
  if (!grupo) return '';
  const usados = new Set(listas.map((l) => llano(l.nombre)));
  for (let n = 1; ; n += 1) if (!usados.has(llano(`${grupo} ${n}`))) return `${grupo} ${n}`;
}

export const idNuevo = (datos) => `lista-${Math.max(0, ...(datos.listasPrecios ?? []).map((l) => Number(l.id.split('-')[1]) || 0)) + 1}`;

/** La mitad de los productos en común, contando los de las dos. Una lista corta dentro de una larga no coincide. */
const COINCIDEN = 0.5;

/**
 * A qué lista parece pertenecer un archivo: la que dice reemplazar, la del mismo nombre o la que tiene sus productos.
 * @returns {{ lista, motivo: 'reemplaza'|'nombre'|'productos', comunes, total } | null} null: parece una lista nueva
 */
export function listaQueActualiza(listas, { codigos, nombre, reemplaza }) {
  const con = (n) => listas.find((l) => l.versiones.some((v) => mismoNombre(v.nombre, n)));
  const anterior = reemplaza && con(`Lista ${reemplaza}`);
  if (anterior) return { lista: anterior, motivo: 'reemplaza', version: `Lista ${reemplaza}` };
  if (nombre && con(nombre)) return { lista: con(nombre), motivo: 'nombre' };
  const suyos = new Set([...codigos].map(sinCeros));
  const [mejor] = listas.map((lista) => {
    const previos = new Set([...lista.versiones.at(-1).codigos].map(sinCeros));
    const comunes = [...suyos].filter((c) => previos.has(c)).length;
    return { lista, motivo: 'productos', comunes, total: previos.size, parte: comunes / (suyos.size + previos.size - comunes || 1) };
  }).sort((a, b) => b.parte - a.parte);
  return mejor?.parte >= COINCIDEN ? mejor : null;
}

/** Otra lista que ya usa ese nombre de versión, o null. */
export const usaEseNombre = (listas, nombre, id) => listas.find((l) => l.id !== id && l.versiones.some((v) => mismoNombre(v.nombre, nombre))) ?? null;

/**
 * Productos del archivo cuyo precio rige hoy otra lista: [{ lista, version, codigos }]. Hay que decidir cuál vale.
 * Uno que ya salió de esa lista no cuenta: la nueva es la única que lo trae.
 */
export function enOtraLista(rigen, codigos, id) {
  const m = new Map();
  for (const c of codigos) {
    const r = rigen.get(c);
    if (!r?.lista || r.lista.id === id || r.salio) continue;
    const g = m.get(r.lista.id) ?? { lista: r.lista, version: r.version, codigos: [] };
    g.codigos.push(c);
    m.set(r.lista.id, g);
  }
  return [...m.values()];
}

/**
 * Productos que la lista traía y la versión nueva no, si su precio todavía sale de ella: códigos.
 */
export function salenDeLista(lista, rigen, codigos, fecha) {
  const previa = lista && versionEnFecha(lista, fecha);
  const trae = new Set(codigos);
  return previa ? [...previa.codigos].filter((c) => !trae.has(c) && rigen.get(c)?.lista?.id === lista.id) : [];
}

/** Anota la lista y sus versiones. Una versión que estaba en otra lista pasa a esta. */
export function conLista(datos, { id, nombre, grupo = '', versiones = [] }) {
  const suya = (v) => versiones.some((n) => mismoNombre(n, v));
  const otras = (datos.listasPrecios ?? []).filter((l) => l.id !== id).map((l) => (l.versiones.some(suya) ? { ...l, versiones: l.versiones.filter((v) => !suya(v)) } : l));
  const previas = (datos.listasPrecios ?? []).find((l) => l.id === id)?.versiones ?? [];
  return { ...datos, listasPrecios: [...otras, { id, nombre: nombre.trim(), grupo: grupo.trim(), versiones: [...previas.filter((v) => !suya(v)), ...versiones] }] };
}
