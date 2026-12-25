// Copia de los datos: un archivo que se descarga y se vuelve a abrir. Función pura, con
// la forma comprobada antes de reemplazar nada.

import { calcularPeriodo } from './calculo.js';
import { migrarDatos, VERSION_DATOS } from './listasPrecios.js';
import { diasEntre, hoyIso } from './periodo.js';

const APP = 'romaapp';

/**
 * El texto de la copia en partes, una por periodo: escribirlo de una vez detendría la pantalla.
 * extras: { borradores, perfil }, lo que la persona escribió y no forma parte de los datos.
 */
export function* partesDeCopia(datos, ahora = new Date().toISOString(), extras = {}) {
  const { periodos, ...general } = datos;
  yield `${JSON.stringify({ app: APP, version: VERSION_DATOS, creada: ahora, borradores: extras.borradores, perfil: extras.perfil }).slice(0, -1)},"datos":${JSON.stringify(general).slice(0, -1)},"periodos":[`;
  for (const [i, p] of periodos.entries()) yield (i ? ',' : '') + JSON.stringify(p);
  yield ']}}';
}

const TROZO = 512 * 1024;
const cederTurno = () => new Promise((r) => { setTimeout(r, 0); });

/** Los navegadores sin compresión escriben la copia como texto. Las dos formas se abren igual. */
export const COMPRIME = typeof CompressionStream !== 'undefined';

/** El contenido del archivo de copia, comprimido, en trozos cortos y con un respiro entre uno y otro. */
export async function* bytesDeCopia(datos, ahora, extras) {
  async function* origen() {
    for (const parte of partesDeCopia(datos, ahora, extras)) {
      const bytes = new TextEncoder().encode(parte);
      for (let i = 0; i < bytes.length; i += TROZO) { yield bytes.subarray(i, i + TROZO); await cederTurno(); }
    }
  }
  if (!COMPRIME) { yield* origen(); return; }
  const fuente = origen();
  const lector = new ReadableStream({
    async pull(c) { const { done, value } = await fuente.next(); if (done) c.close(); else c.enqueue(value); },
  }).pipeThrough(new CompressionStream('gzip')).getReader();
  for (let r = await lector.read(); !r.done; r = await lector.read()) yield r.value;
}

/** Lee un archivo de copia, comprimido o no: lo dice su contenido, no su nombre. Devuelve lo mismo que leerCopia. */
export async function abrirCopia(archivo) {
  try {
    const [a, b] = new Uint8Array(await archivo.slice(0, 2).arrayBuffer());
    if (a !== 0x1f || b !== 0x8b) return leerCopia(await archivo.text());
  } catch { return DANADA; }
  try {
    return leerCopia(await new Response(archivo.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  } catch { return DANADA; }
}

export const crearCopia = (datos, ahora, extras) => [...partesDeCopia(datos, ahora, extras)].join('');

const esPeriodo = (p) => p && /^\d{4}-\d{2}$/.test(p.id) && typeof p.desde === 'string' && typeof p.hasta === 'string'
  && Array.isArray(p.lineas) && p.lineas.every((l) => l && typeof l.id === 'string' && typeof l.fecha === 'string' && Number.isFinite(l.cantidad) && Number.isFinite(l.precioVenta) && Number.isFinite(l.total))
  && Array.isArray(p.config?.conceptos) && p.config.cuotas && typeof p.config.cuotas === 'object';

/** Los datos sirven si con ellos se puede calcular cada periodo y todos los montos salen completos. */
function seCalcula(datos) {
  return datos.vendedores.every((v) => typeof v?.codigo === 'string' && typeof v.nombre === 'string')
    && (datos.locales ?? []).every((l) => typeof l?.id === 'string' && typeof l.nombre === 'string' && Array.isArray(l.puntos))
    && datos.vendedores.every((v) => v.locales === undefined || Array.isArray(v.locales))
    && new Set(datos.periodos.map((p) => p.id)).size === datos.periodos.length
    && datos.periodos.every((p) => calcularPeriodo(datos, p).liquidaciones.every((l) => Number.isFinite(l.ventas) && Number.isFinite(l.totalAPagar)));
}

const DANADA = { error: 'La copia está incompleta o dañada. Elige la de otra fecha.' };

const esObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Las copias anteriores no traen borradores ni perfil. Uno mal escrito se omite: los datos valen igual. */
function extrasDe({ borradores, perfil }) {
  const validos = Object.entries(esObjeto(borradores) ? borradores : {}).filter(([clave, e]) => {
    try { return JSON.parse(clave).length === 4 && esObjeto(e.valor) && typeof e.fecha === 'string'; } catch { return false; }
  });
  return {
    borradores: Object.fromEntries(validos),
    perfil: typeof perfil?.nombre === 'string' ? { nombre: perfil.nombre, cargo: perfil.cargo } : null,
  };
}

/** @returns {{ datos?: object, creada?: string, borradores?: object, perfil?: object|null, error?: string }} */
export function leerCopia(texto) {
  let c;
  try { c = JSON.parse(texto); } catch { return { error: 'El archivo no es una copia de los datos de esta app.' }; }
  if (c?.app !== APP || !c.datos) return { error: 'El archivo no es una copia de los datos de esta app.' };
  if (c.version > VERSION_DATOS) return { error: 'La copia se hizo con una versión más reciente de la app. Actualiza la app y vuelve a intentarlo.' };
  const { periodos, vendedores } = c.datos;
  if (!Array.isArray(periodos) || !periodos.length || !periodos.every(esPeriodo) || !Array.isArray(vendedores)) {
    return DANADA;
  }
  // Se prueba antes de reemplazar nada: una copia dañada dejaría la app sin poder abrir.
  try {
    const datos = migrarDatos(c.datos);
    return seCalcula(datos) ? { datos, creada: c.creada, ...extrasDe(c) } : DANADA;
  } catch { return DANADA; }
}

/** Cifras que permiten comparar una copia con los datos actuales antes de restaurarla. */
export function resumenDatos(datos) {
  const lineas = datos.periodos.flatMap((p) => p.lineas);
  return {
    demo: Boolean(datos.demo),
    periodos: datos.periodos.length,
    ventas: lineas.length,
    corregidas: lineas.filter((l) => l.correccion).length,
    vendedores: datos.vendedores.length,
  };
}

/** Copias diarias que se conservan. De los meses anteriores queda además la última de cada uno. */
export const COPIAS_CONSERVADAS = 30;
/** Días sin copia, con cambios nuevos, desde los que se recuerda hacerla. */
export const DIAS_SIN_COPIA = 7;

const AUTOMATICA = /^Copia de comisiones (\d{4}-\d{2}-\d{2})\.json(?:\.gz)?$/;
const APARTE = /^Copia (antes de restaurar|anterior) (\d{4}-\d{2}-\d{2}) (\d{2}-\d{2}-\d{2})\.json(?:\.gz)?$/;

const EXTENSION = COMPRIME ? '.json.gz' : '.json';
export const nombreAutomatica = (dia) => `Copia de comisiones ${dia}${EXTENSION}`;
/** tipo: 'antes de restaurar' (los datos que se reemplazan) o 'anterior' (la copia de hoy que ya estaba en la carpeta). */
export function nombreAparte(tipo, momento) {
  const dos = (n) => String(n).padStart(2, '0');
  return `Copia ${tipo} ${hoyIso(momento)} ${[momento.getHours(), momento.getMinutes(), momento.getSeconds()].map(dos).join('-')}${EXTENSION}`;
}

/** Una copia de esta app, por su nombre. */
export const esCopia = (nombre) => AUTOMATICA.test(nombre) || APARTE.test(nombre);

/** Solo las automáticas: los demás archivos de la carpeta no se tocan. */
export function nombresPorQuitar(nombres) {
  const mes = (n) => AUTOMATICA.exec(n)[1].slice(0, 7);
  return nombres.filter((n) => AUTOMATICA.test(n)).sort().reverse()
    .filter((n, i, todos) => i >= COPIAS_CONSERVADAS && mes(n) === mes(todos[i - 1]));
}

/** [{ nombre, dia, hora?, tipo? }] de la más reciente a la más antigua. En un mismo día, primero la automática. */
export function ordenarCopias(nombres) {
  const hay = new Set(nombres);
  return nombres.flatMap((nombre) => {
    const [, diaria] = AUTOMATICA.exec(nombre) ?? [];
    // El día en que la app empezó a comprimir puede tener los dos archivos: el comprimido es el último.
    if (diaria) return [{ nombre, dia: diaria, hora: null, tipo: hay.has(`${nombre}.gz`) ? 'sin comprimir' : null }];
    const [, tipo, dia, hora] = APARTE.exec(nombre) ?? [];
    return dia ? [{ nombre, dia, hora, tipo }] : [];
  }).sort((a, b) => b.dia.localeCompare(a.dia) || Boolean(a.hora) - Boolean(b.hora) || Boolean(a.tipo) - Boolean(b.tipo) || (b.hora ?? '').localeCompare(a.hora ?? ''));
}

/**
 * Qué recordar sobre la copia: 'permiso', 'error', 'nunca', 'atrasada' o null.
 * copia: { estado, ultima }; revision: la de los datos guardados.
 */
export function avisoDeCopia({ datos, copia, revision, ahora = new Date() }) {
  if (datos.demo || !datos.periodos.some((p) => p.lineas.length)) return null;
  if (copia.estado === 'sin-permiso') return 'permiso';
  if (copia.estado === 'error') return 'error';
  if (copia.estado !== 'sin-carpeta') return null;
  if (!copia.ultima) return 'nunca';
  if (copia.ultima.revision === revision) return null;
  return diasEntre(hoyIso(new Date(copia.ultima.fecha)), hoyIso(ahora)) >= DIAS_SIN_COPIA ? 'atrasada' : null;
}
