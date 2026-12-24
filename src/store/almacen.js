// Dónde se guardan los datos. Hoy, la base de datos del navegador (IndexedDB); un servidor
// puede reemplazarla cumpliendo la misma interfaz:
//   leer()                                  → { datos, revision, guardado } o null si no hay nada
//   guardar(datos, { anterior, revision })  → { revision, guardado }; rechaza con ConflictoDeDatos
//                                             si otra ventana guardó después de esa revisión
//   restaurar(datos)                        → reemplaza unos datos ilegibles y aparta los que había
//   alCambiar(fn)                           → avisa cuando otra ventana guarda; devuelve la cancelación
//
// Cada periodo es una pieza aparte: corregir una venta escribe solo ese periodo.

import { VERSION_DATOS } from '../domain/listasPrecios.js';

const BASE = 'romaapp';
const PIEZAS = 'piezas';
const GENERAL = 'general';
const PREFIJO = 'periodo:';
const APARTADO = 'apartado';

export class ConflictoDeDatos extends Error {}

/** Lo guardado existe y no se puede usar. motivo: 'danado' | 'version'. */
export class DatosIlegibles extends Error {
  constructor(motivo) { super(`Datos ilegibles: ${motivo}`); this.motivo = motivo; }
}

/** Datos → { general, periodos: Map(id → periodo) }. */
export function separar(datos) {
  const { periodos, ...general } = datos;
  return { general, periodos: new Map(periodos.map((p) => [p.id, p])) };
}

export function unir(general, periodos) {
  return { ...general, periodos: [...periodos].sort((a, b) => a.id.localeCompare(b.id)) };
}

/** Qué periodos hay que escribir y cuáles borrar para pasar de «anterior» a «datos». */
export function diferencia(datos, anterior) {
  const antes = new Map((anterior?.periodos ?? []).map((p) => [p.id, p]));
  const ahora = new Set(datos.periodos.map((p) => p.id));
  return {
    escribir: datos.periodos.filter((p) => antes.get(p.id) !== p),
    borrar: [...antes.keys()].filter((id) => !ahora.has(id)),
  };
}

const pedido = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

function abrirBase() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(PIEZAS);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('La base de datos está ocupada por otra ventana.'));
  });
}

/** Piezas leídas → { datos, revision, guardado }, o null si no hay nada. Falla si lo que hay no se puede usar. */
export function armar(general, periodos) {
  if (!general && !periodos.length) return null;
  // Con ventas y sin la pieza general no se sigue: tomarlo por vacío terminaría borrándolas.
  if (!general?.datos || !periodos.length || !Array.isArray(general.datos.vendedores)) throw new DatosIlegibles('danado');
  if (general.datos.version > VERSION_DATOS) throw new DatosIlegibles('version');
  return { datos: unir(general.datos, periodos), revision: general.revision, guardado: general.guardado };
}

export async function crearAlmacenNavegador() {
  let base = null;
  const conectar = async () => {
    if (base) return base;
    const nueva = await abrirBase();
    const soltar = () => { if (base === nueva) base = null; };
    nueva.onversionchange = () => { nueva.close(); soltar(); };
    nueva.onclose = soltar;
    base = nueva;
    return base;
  };
  await conectar();
  const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('romaapp:datos');

  /**
   * Después de un disco lleno o de un cierre inesperado, el navegador deja inservible la conexión
   * aunque el problema ya no exista. Por eso el segundo intento usa una conexión nueva.
   */
  async function conReintento(fn) {
    try { return await fn(await conectar()); } catch (e) {
      if (e instanceof ConflictoDeDatos || e instanceof DatosIlegibles) throw e;
      base?.close();
      base = null;
      return fn(await conectar());
    }
  }

  /** Una sola transacción: queda escrito todo o nada. */
  const escribir = (bd, enTransaccion) => new Promise((ok, no) => {
    const t = bd.transaction(PIEZAS, 'readwrite', { durability: 'strict' });
    let conflicto = false;
    enTransaccion(t.objectStore(PIEZAS), () => { conflicto = true; t.abort(); });
    // «Guardado» es cierto solo cuando la escritura completa terminó.
    t.oncomplete = () => ok();
    t.onabort = () => no(conflicto ? new ConflictoDeDatos('Otra ventana guardó cambios después.') : t.error ?? new Error('No se pudo guardar.'));
  });

  return {
    leer: () => conReintento(async (bd) => {
      const piezas = bd.transaction(PIEZAS).objectStore(PIEZAS);
      return armar(...await Promise.all([
        pedido(piezas.get(GENERAL)),
        pedido(piezas.getAll(IDBKeyRange.bound(PREFIJO, `${PREFIJO}\uffff`))),
      ]));
    }),

    async guardar(datos, { anterior = null, revision = 0 } = {}) {
      const siguiente = { revision: revision + 1, guardado: new Date().toISOString() };
      await conReintento((bd) => escribir(bd, (piezas, rechazar) => {
        const previa = piezas.get(GENERAL);
        previa.onsuccess = () => {
          const hay = previa.result;
          // El primer intento sí llegó a escribirse, aunque el navegador informara una falla.
          if (hay?.revision === siguiente.revision && hay.guardado === siguiente.guardado) return;
          if (hay && hay.revision !== revision) { rechazar(); return; }
          // Si el almacén se borró con la app abierta, se escribe completo lo que hay en la ventana.
          const base = hay ? anterior : null;
          const { escribir: nuevos, borrar } = diferencia(datos, base);
          if (!base) piezas.clear();
          piezas.put({ datos: separar(datos).general, ...siguiente }, GENERAL);
          for (const p of nuevos) piezas.put(p, PREFIJO + p.id);
          for (const id of borrar) piezas.delete(PREFIJO + id);
        };
      }));
      canal?.postMessage(siguiente.revision);
      return siguiente;
    },

    /**
     * Reemplaza por una copia unos datos que no se pueden usar. Lo que había queda aparte, en una sola
     * pieza, por si después se puede rescatar algo.
     */
    async restaurar(datos) {
      const guardado = new Date().toISOString();
      let revision = 1;
      await conReintento((bd) => escribir(bd, (piezas) => {
        const [claves, valores] = [piezas.getAllKeys(), piezas.getAll()];
        valores.onsuccess = () => {
          const anteriores = claves.result.map((k, i) => [k, valores.result[i]]).filter(([k]) => k !== APARTADO);
          revision = (anteriores.find(([k]) => k === GENERAL)?.[1]?.revision || 0) + 1;
          piezas.clear();
          piezas.put({ guardado, anteriores }, APARTADO);
          piezas.put({ datos: separar(datos).general, revision, guardado }, GENERAL);
          for (const p of datos.periodos) piezas.put(p, PREFIJO + p.id);
        };
      }));
      canal?.postMessage(revision);
    },

    alCambiar(fn) {
      if (!canal) return () => {};
      const oir = (e) => fn(e.data);
      canal.addEventListener('message', oir);
      return () => canal.removeEventListener('message', oir);
    },
  };
}
