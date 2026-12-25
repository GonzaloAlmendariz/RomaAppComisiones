// Copia automática: un archivo por día en una carpeta que la persona elige una vez.
// Los datos viven en el navegador de un solo equipo, así que la copia es lo que permite
// recuperarlos. Donde el navegador no da acceso a carpetas queda la copia descargada.
// En la misma carpeta quedan ordenados por periodo los Excel cargados y los reportes (domain/archivos.js).
//
// estado: 'sin-carpeta' | 'al-dia' | 'pendiente' | 'copiando' | 'sin-permiso' | 'error'

import { CARPETA_COPIAS, nombreLibre } from '../domain/archivos.js';
import { bytesDeCopia, esCopia, nombreAparte, nombreAutomatica, nombresPorQuitar, ordenarCopias } from '../domain/copia.js';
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
  if ((await archivo.getFile()).size !== bytes) throw new Error(`El archivo quedó incompleto: ${nombre}`);
}

async function nombresDe(carpeta) {
  const nombres = [];
  for await (const nombre of carpeta.keys()) nombres.push(nombre);
  return nombres;
}

async function mismoContenido(a, b) {
  if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a, b].map(async (f) => new Uint8Array(await f.arrayBuffer())));
  return x.every((v, i) => v === y[i]);
}

/** Distingue si cambiaron los borradores o el perfil, que no tienen revisión propia. */
function huellaDe(extras) {
  let h = 5381;
  for (const letra of JSON.stringify(extras ?? null)) h = (h * 33 + letra.codePointAt(0)) % 4294967296;
  return h;
}

/**
 * memoria: { leer, guardar }. leerDatos() → { datos, revision, extras } de lo que ya está guardado,
 * o null si no hay nada que copiar (por ejemplo, con datos de demostración). extras: { borradores, perfil }.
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
  // Quien elige la propia carpeta de copias no recibe otra dentro.
  const carpetaDeCopias = () => (guardada.carpeta.name === CARPETA_COPIAS ? guardada.carpeta : guardada.carpeta.getDirectoryHandle(CARPETA_COPIAS, { create: true }));

  /**
   * Antes las copias quedaban sueltas en la carpeta elegida. Cada una se escribe completa en su lugar nuevo
   * y solo entonces se quita la suelta. Si algo falla, se queda donde está y sigue en la lista.
   */
  async function ordenarSueltas(copias) {
    if (copias === guardada.carpeta) return;
    for (const nombre of (await nombresDe(guardada.carpeta)).filter(esCopia)) {
      try {
        const suelta = await (await guardada.carpeta.getFileHandle(nombre)).getFile();
        const ocupado = (await nombresDe(copias)).includes(nombre);
        await escribirArchivo(copias, ocupado ? nombreAparte('anterior', new Date(suelta.lastModified)) : nombre, [suelta]);
        await guardada.carpeta.removeEntry(nombre);
      } catch (e) { console.error(e); }
    }
  }

  /**
   * La carpeta puede traer una copia de hoy que no hizo esta app: por ejemplo, si los datos se perdieron
   * y se empezó de nuevo. Se conserva con otro nombre en lugar de escribir encima.
   */
  async function apartarAjena(copias, nombre, momento) {
    const { ultima } = guardada;
    if (ultima?.medio === 'carpeta' && hoyIso(new Date(ultima.fecha)) === hoyIso(momento)) return;
    if (!(await nombresDe(copias)).includes(nombre)) return;
    const ajena = await (await copias.getFileHandle(nombre)).getFile();
    if (ajena.size) await escribirArchivo(copias, nombreAparte('anterior', momento), [ajena]);
  }

  async function copiar() {
    clearTimeout(reloj);
    reloj = null;
    await releer().catch(() => {});
    if (!guardada.carpeta) { poner('sin-carpeta'); return; }
    try {
      if (!await permiso()) { poner('sin-permiso'); return; }
      const lo = leerDatos();
      if (!lo) { poner('al-dia'); return; }
      const huella = huellaDe(lo.extras);
      const { ultima } = guardada;
      if (ultima?.medio === 'carpeta' && ultima.revision === lo.revision && ultima.huella === huella) { poner('al-dia'); return; }
      poner('copiando');
      const momento = ahora();
      const nombre = nombreAutomatica(hoyIso(momento));
      const copias = await carpetaDeCopias();
      await ordenarSueltas(copias);
      await apartarAjena(copias, nombre, momento);
      await escribirArchivo(copias, nombre, bytesDeCopia(lo.datos, momento.toISOString(), lo.extras));
      await recordar({ ultima: { fecha: momento.toISOString(), revision: lo.revision, huella, medio: 'carpeta' } });
      const ahoraHay = leerDatos();
      poner(ahoraHay?.revision === lo.revision && huellaDe(ahoraHay.extras) === huella ? 'al-dia' : 'pendiente');
      // Quitar las más antiguas no debe convertir en falla una copia que ya se escribió.
      for (const n of nombresPorQuitar(await nombresDe(copias).catch(() => []))) await copias.removeEntry(n).catch(() => {});
    } catch (e) {
      console.error(e);
      poner('error');
    }
  }
  let turnoArchivos = Promise.resolve(); // aparte: un reporte no espera a que termine una copia
  const enTurno = (fn) => { const r = turno.then(fn); turno = r.catch(() => {}); return r; };

  return {
    estado: () => actual,
    suscribir: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
    async iniciar() {
      guardada = await memoria.leer() ?? {};
      await enTurno(copiar);
    },
    /** Los datos o un borrador cambiaron: la copia se escribe cuando pasa la espera sin otro cambio. */
    avisarCambio() {
      if (!guardada.carpeta || actual.estado === 'sin-permiso') return;
      if (actual.estado !== 'copiando') poner('pendiente');
      clearTimeout(reloj);
      reloj = setTimeout(() => enTurno(copiar), espera);
    },
    copiarAhora: () => enTurno(copiar),
    /** Al ocultar o cerrar la ventana no se espera más. Termina cuando la copia en curso está escrita. */
    apurar: () => Promise.all([reloj ? enTurno(copiar) : turno, turnoArchivos]),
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
      return ordenarCopias([...new Set([...await nombresDe(await carpetaDeCopias()), ...await nombresDe(guardada.carpeta)])]);
    },
    async abrir(nombre) {
      const copias = await carpetaDeCopias();
      const lugar = (await nombresDe(copias)).includes(nombre) ? copias : guardada.carpeta;
      return (await lugar.getFileHandle(nombre)).getFile();
    },
    /**
     * Pide permiso para la carpeta si hace falta. Va al inicio de una pulsación: el navegador no pregunta después.
     * @returns {Promise<boolean>} si se puede escribir en ella
     */
    async pedirPermiso() {
      await releer().catch(() => {});
      if (!guardada.carpeta) return false;
      return await permiso() || await guardada.carpeta.requestPermission?.({ mode: 'readwrite' }) === 'granted';
    },
    /**
     * Guarda un archivo dentro de la carpeta elegida, sin reemplazar otro del mismo nombre.
     * @param ruta       carpetas que lo contienen, desde la elegida: se crean si faltan
     * @param unico      si alguno termina en ese texto y es igual, no se guarda otra vez
     * @returns { nombre, ruta } con el nombre que quedó
     */
    guardarArchivo(ruta, nombre, contenido, { unico = null } = {}) {
      const guardar = async () => {
        let lugar = guardada.carpeta;
        for (const c of ruta) lugar = await lugar.getDirectoryHandle(c, { create: true });
        const existentes = await nombresDe(lugar);
        for (const n of unico ? existentes.filter((x) => x.endsWith(unico)) : []) {
          if (await mismoContenido(await (await lugar.getFileHandle(n)).getFile(), contenido)) return { nombre: n, ruta };
        }
        const libre = nombreLibre(nombre, existentes);
        try { await escribirArchivo(lugar, libre, [contenido]); } catch (e) { await lugar.removeEntry(libre).catch(() => {}); throw e; }
        return { nombre: libre, ruta };
      };
      const r = turnoArchivos.then(guardar);
      turnoArchivos = r.catch(() => {});
      return r;
    },
    /** Conserva lo actual antes de reemplazarlo, en un archivo que la copia del día no pisa. */
    async conservarActuales() {
      const lo = leerDatos();
      if (!lo || !guardada.carpeta) return null;
      if (!await permiso()) throw new Error('Falta el permiso para usar la carpeta.');
      const momento = ahora();
      const nombre = nombreAparte('antes de restaurar', momento);
      await enTurno(async () => escribirArchivo(await carpetaDeCopias(), nombre, bytesDeCopia(lo.datos, momento.toISOString(), lo.extras)));
      return nombre;
    },
  };
}
