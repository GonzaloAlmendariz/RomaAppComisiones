// Copia automática: un archivo por día en una carpeta que la persona elige una vez.
// Los datos viven en el navegador de un solo equipo, así que la copia es lo que permite
// recuperarlos. Donde el navegador no da acceso a carpetas queda la copia descargada.
//
// estado: 'sin-carpeta' | 'al-dia' | 'pendiente' | 'copiando' | 'sin-permiso' | 'error'

import { bytesDeCopia, nombreAparte, nombreAutomatica, nombresPorQuitar, ordenarCopias } from '../domain/copia.js';
import { hoyIso } from '../domain/periodo.js';

const BASE = 'romaapp-copias';
const ESTADO = 'estado';
const CLAVE = 'actual';
/** Espera desde el último cambio: junta varias correcciones seguidas en una sola escritura. */
const ESPERA = 20000;

const pedido = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Recuerda la carpeta elegida y la última copia. Aparte de los datos: restaurarlos no la cambia. */
export async function crearMemoriaCopias() {
  const abrir = indexedDB.open(BASE, 1);
  abrir.onupgradeneeded = () => abrir.result.createObjectStore(ESTADO);
  const base = await pedido(abrir);
  base.onversionchange = () => base.close();
  return {
    leer: () => pedido(base.transaction(ESTADO).objectStore(ESTADO).get(CLAVE)),
    guardar: (v) => pedido(base.transaction(ESTADO, 'readwrite').objectStore(ESTADO).put(v, CLAVE)),
  };
}

/** partes: trozos o archivos que se escriben en orden. */
async function escribirArchivo(carpeta, nombre, partes) {
  const archivo = await carpeta.getFileHandle(nombre, { create: true });
  const salida = await archivo.createWritable();
  let bytes = 0;
  // El archivo anterior se reemplaza al cerrar, cuando el nuevo está completo.
  try {
    for await (const parte of partes) {
      const trozo = new Blob([parte]);
      bytes += trozo.size;
      await salida.write(trozo);
    }
    await salida.close();
  } catch (e) {
    await salida.abort?.().catch(() => {});
    throw e;
  }
  // Un disco externo o una carpeta en la nube pueden aceptar el archivo y dejarlo incompleto.
  if ((await archivo.getFile()).size !== bytes) throw new Error(`La copia quedó incompleta: ${nombre}`);
}

async function nombresDe(carpeta) {
  const nombres = [];
  for await (const nombre of carpeta.keys()) nombres.push(nombre);
  return nombres;
}

/**
 * memoria: { leer, guardar }. leerDatos() → { datos, revision } de lo que ya está guardado,
 * o null si no hay nada que copiar (por ejemplo, con datos de demostración).
 */
export function crearCopias({ memoria, leerDatos, elegirCarpeta = null, ahora = () => new Date(), espera = ESPERA }) {
  const oyentes = new Set();
  let guardada = {}; // { carpeta, ultima: { fecha, revision, medio } }
  let reloj = null;
  let turno = Promise.resolve();
  let actual = { estado: 'sin-carpeta', carpeta: null, ultima: null, disponible: Boolean(elegirCarpeta) };

  const poner = (estado) => {
    actual = { ...actual, estado, carpeta: guardada.carpeta?.name ?? null, ultima: guardada.ultima ?? null };
    oyentes.forEach((f) => f());
  };
  // Se vuelve a leer antes de escribir: otra ventana pudo elegir la carpeta o hacer la copia del día.
  const releer = async () => { guardada = { ...guardada, ...await memoria.leer() }; };
  const recordar = async (cambios) => { await releer(); guardada = { ...guardada, ...cambios }; await memoria.guardar(guardada); };
  const permiso = async () => (await guardada.carpeta.queryPermission?.({ mode: 'readwrite' }) ?? 'granted') === 'granted';

  /**
   * La carpeta puede traer una copia de hoy que no hizo esta app: por ejemplo, si los datos se perdieron
   * y se empezó de nuevo. Se conserva con otro nombre en lugar de escribir encima.
   */
  async function apartarAjena(nombre, momento) {
    const { ultima } = guardada;
    if (ultima?.medio === 'carpeta' && hoyIso(new Date(ultima.fecha)) === hoyIso(momento)) return;
    if (!(await nombresDe(guardada.carpeta)).includes(nombre)) return;
    const ajena = await (await guardada.carpeta.getFileHandle(nombre)).getFile();
    if (ajena.size) await escribirArchivo(guardada.carpeta, nombreAparte('anterior', momento), [ajena]);
  }

  async function copiar() {
    clearTimeout(reloj);
    reloj = null;
    await releer().catch(() => {});
    if (!guardada.carpeta) { poner('sin-carpeta'); return; }
    try {
      if (!await permiso()) { poner('sin-permiso'); return; }
      const lo = leerDatos();
      if (!lo || lo.revision === guardada.ultima?.revision && guardada.ultima.medio === 'carpeta') { poner('al-dia'); return; }
      poner('copiando');
      const momento = ahora();
      const nombre = nombreAutomatica(hoyIso(momento));
      await apartarAjena(nombre, momento);
      await escribirArchivo(guardada.carpeta, nombre, bytesDeCopia(lo.datos, momento.toISOString()));
      await recordar({ ultima: { fecha: momento.toISOString(), revision: lo.revision, medio: 'carpeta' } });
      poner(leerDatos()?.revision === lo.revision ? 'al-dia' : 'pendiente');
      // Quitar las más antiguas no debe convertir en falla una copia que ya se escribió.
      for (const n of nombresPorQuitar(await nombresDe(guardada.carpeta).catch(() => []))) await guardada.carpeta.removeEntry(n).catch(() => {});
    } catch (e) {
      console.error(e);
      poner('error');
    }
  }
  const enTurno = (fn) => { const r = turno.then(fn); turno = r.catch(() => {}); return r; };

  return {
    estado: () => actual,
    suscribir: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
    async iniciar() {
      guardada = await memoria.leer() ?? {};
      await enTurno(copiar);
    },
    /** Los datos cambiaron: la copia se escribe cuando pasa la espera sin otro cambio. */
    avisarCambio() {
      if (!guardada.carpeta || actual.estado === 'sin-permiso') return;
      if (actual.estado !== 'copiando') poner('pendiente');
      clearTimeout(reloj);
      reloj = setTimeout(() => enTurno(copiar), espera);
    },
    copiarAhora: () => enTurno(copiar),
    /** Al ocultar o cerrar la ventana no se espera más. Termina cuando la copia en curso está escrita. */
    apurar: () => (reloj ? enTurno(copiar) : turno),
    /** Requiere una pulsación. Devuelve false si la persona cerró el selector. */
    async elegir() {
      let carpeta;
      try { carpeta = await elegirCarpeta(); } catch (e) {
        if (e?.name === 'AbortError') return false;
        throw e;
      }
      await enTurno(async () => {
        const misma = await guardada.carpeta?.isSameEntry?.(carpeta).catch(() => false);
        await recordar({ carpeta, ultima: guardada.ultima?.medio === 'carpeta' && !misma ? null : guardada.ultima });
        await copiar();
      });
      return true;
    },
    /** Requiere una pulsación: el navegador vuelve a preguntar por la carpeta. */
    async permitir() {
      await guardada.carpeta?.requestPermission?.({ mode: 'readwrite' });
      await enTurno(copiar);
    },
    anotarDescarga: () => enTurno(async () => {
      await recordar({ ultima: { fecha: ahora().toISOString(), revision: leerDatos()?.revision ?? 0, medio: 'descarga' } });
      poner(actual.estado);
    }),
    /** Copias que hay en la carpeta, de la más reciente a la más antigua. */
    async listar() {
      if (!guardada.carpeta || !await permiso()) return [];
      return ordenarCopias(await nombresDe(guardada.carpeta));
    },
    abrir: async (nombre) => (await guardada.carpeta.getFileHandle(nombre)).getFile(),
    /** Conserva lo actual antes de reemplazarlo, en un archivo que la copia del día no pisa. */
    async conservarActuales() {
      const lo = leerDatos();
      if (!lo || !guardada.carpeta) return null;
      if (!await permiso()) throw new Error('Falta el permiso para usar la carpeta.');
      const momento = ahora();
      const nombre = nombreAparte('antes de restaurar', momento);
      await enTurno(() => escribirArchivo(guardada.carpeta, nombre, bytesDeCopia(lo.datos, momento.toISOString())));
      return nombre;
    },
  };
}
