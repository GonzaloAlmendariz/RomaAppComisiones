// Lo que permite corregir una falla sin estar en la laptop: los Excel tal como se eligieron y un registro de errores.
// Todo se cifra aquí, espera en la laptop si no hay internet y se envía después.
import { abrirTexto, cerrarTexto, cifrarBytes, descifrarBytes } from './cripto.js';
import { SinConexion } from './servicio.js';

const POR_ENVIAR = 'archivo:';
const ERRORES = 'errores';
const PROBLEMAS = 'problema:';
const TOPE_ARCHIVO = 23 * 1024 * 1024;
const TOPE_ERRORES = 50;
const RECIENTE = 30 * 60000;
export const TOPE_PROBLEMA = 2000;

/** Mensaje de un error sin datos de clientes: fuera los textos con espacios entre comillas, los correos y los números largos. */
export const sinDatos = (texto) => String(texto).slice(0, 600)
  .replace(/(["'“«`])[^"'”»`]*\s[^"'”»`]*["'”»`]/g, '(texto)').replace(/[^\s@]+@[^\s@]+/g, '(correo)').replace(/\d[\d.,-]{3,}/g, '(número)').slice(0, 300);
/** La pantalla, sin los códigos que van en la dirección. */
export const pantallaDe = (ruta) => ruta.split('/').map((p) => (/^[a-z-]*$/.test(p) ? p : '(código)')).join('/');
/** Archivo y línea de la app donde ocurrió. */
const lugaresDe = (pila) => [...String(pila ?? '').matchAll(/([\w.-]+\.js):(\d+):(\d+)/g)].slice(0, 6).map(([, a, l, c]) => `${a}:${l}:${c}`);

const idDe = async (bytes) => {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-');
};

export function crearSoporte({ llave, deposito, servicio, soloLectura = false, version = '', laptop = '', pantalla = () => '', idNuevo = () => crypto.randomUUID(), ahora = () => new Date().toISOString() }) {
  let turno = Promise.resolve();
  const enFila = (fn) => { turno = turno.then(fn).catch(() => {}); return turno; };

  /** Va primero y aparte de lo demás: un archivo pesado no debe retrasar lo que la persona escribió. */
  async function enviarProblemas() {
    for (const k of await deposito.enUna((t) => t.claves(PROBLEMAS))) {
      const contenido = await deposito.leer(k);
      // Uno rechazado sigue en la laptop, a la vista como pendiente, y no detiene a los demás.
      try { await servicio.enviar('/problemas', { id: k.slice(PROBLEMAS.length), contenido }); } catch (e) { if (e instanceof SinConexion || e.estado === 401) throw e; continue; }
      await deposito.quitar(k);
    }
  }

  async function enviar() {
    await enviarProblemas();
    const claves = await deposito.enUna((t) => t.claves(POR_ENVIAR));
    for (const k of claves) {
      const { ficha, bytes } = await deposito.leer(k);
      // Uno que el servidor rechaza no debe detener a los demás ni quedarse para siempre.
      try { await servicio.archivos.subir(k.slice(POR_ENVIAR.length), ficha, bytes); } catch (e) { if (e instanceof SinConexion || e.estado === 401) throw e; }
      await deposito.quitar(k);
    }
    const lista = (await deposito.leer(ERRORES) ?? []).slice(0, 10);
    if (!lista.length) return;
    await servicio.enviar('/errores', { lista });
    await deposito.enUna(async (t) => { t.poner(ERRORES, (await t.leer(ERRORES) ?? []).slice(lista.length)); });
  }

  const anteriores = new Map();
  let recientes = []; // Últimas fallas de esta ventana: acompañan al problema que se reporte.
  return {
    /** Guarda un Excel recién elegido, también si después no se puede leer. El mismo archivo no se repite. */
    conservar: (archivo) => (soloLectura || !archivo?.size || archivo.size > TOPE_ARCHIVO ? Promise.resolve() : enFila(async () => {
      const original = await archivo.arrayBuffer();
      const id = await idDe(original);
      const ficha = await cerrarTexto(llave, JSON.stringify({ nombre: archivo.name.slice(0, 200), pantalla: pantallaDe(pantalla()) }), 'ficha');
      await deposito.poner(POR_ENVIAR + id, { ficha, bytes: await cifrarBytes(llave, id, original) });
      await enviar();
    })),
    /** [{ id, fecha, nombre, pantalla }], del más reciente al más antiguo. */
    archivos: async () => Promise.all((await servicio.archivos.listar()).map(async ({ id, fecha, ficha }) => ({ id, fecha, ...JSON.parse(await abrirTexto(llave, ficha, 'ficha')) }))),
    abrirArchivo: async (id) => descifrarBytes(llave, id, await servicio.archivos.bajar(id)),

    /** Anota una falla. La misma, en la misma pantalla, se anota una vez por hora. */
    anotar(error) {
      const mensaje = sinDatos(error?.message ? `${error.name ?? 'Error'}: ${error.message}` : error);
      const donde = pantallaDe(pantalla());
      const clave = `${donde} ${mensaje}`;
      const cuando = ahora();
      recientes = [...recientes, { cuando, mensaje, lugares: lugaresDe(error?.stack) }].slice(-3);
      if (Date.parse(cuando) - Date.parse(anteriores.get(clave) ?? 0) < 3600000) return Promise.resolve();
      anteriores.set(clave, cuando);
      return enFila(async () => {
        const texto = await cerrarTexto(llave, JSON.stringify({ cuando, mensaje, pantalla: donde, version, laptop, lugares: lugaresDe(error?.stack) }), 'error');
        await deposito.enUna(async (t) => { t.poner(ERRORES, [...(await t.leer(ERRORES) ?? []), texto].slice(-TOPE_ERRORES)); });
        await enviar();
      });
    },
    errores: async () => Promise.all((await servicio.errores()).map(async (e) => JSON.parse(await abrirTexto(llave, e.contenido, 'error')))),
    /**
     * Guarda en la laptop lo que la persona escribió y lo envía. Falla solo si no se pudo guardar.
     * ruta: la dirección completa, para abrir lo mismo que ella veía. @returns true si llegó al servidor.
     */
    async reportar({ texto, impide = false, ruta }) {
      const id = idNuevo();
      const cuando = ahora();
      const fallas = recientes.filter((f) => Date.parse(cuando) - Date.parse(f.cuando) < RECIENTE);
      const contenido = await cerrarTexto(llave, JSON.stringify({ cuando, texto: texto.trim().slice(0, TOPE_PROBLEMA), impide, ruta: ruta.slice(0, 300), version, laptop, fallas }), 'problema');
      await deposito.poner(PROBLEMAS + id, contenido);
      // Sin esperar el turno de un Excel que se esté enviando. Si llega dos veces, el servidor guarda uno.
      await enviarProblemas().catch(() => {});
      return await deposito.leer(PROBLEMAS + id) === undefined;
    },
    /** [{ id, cuando, texto, impide, ruta, version, laptop, fallas, estado }], del más reciente al más antiguo. Sin conexión, solo los que faltan enviar. */
    async problemas() {
      const abrir = async (id, contenido, estado) => ({ id, ...JSON.parse(await abrirTexto(llave, contenido, 'problema')), estado });
      const claves = await deposito.enUna((t) => t.claves(PROBLEMAS));
      const locales = (await Promise.all(claves.map(async (k) => [k.slice(PROBLEMAS.length), await deposito.leer(k)]))).filter(([, c]) => c);
      let enviados = [];
      let sinConexion = false;
      try { enviados = await servicio.problemas(); } catch (e) { if (!(e instanceof SinConexion) && e.estado !== 401) throw e; sinConexion = true; }
      const ids = new Set(enviados.map((p) => p.id));
      const lista = await Promise.all([
        ...locales.filter(([id]) => !ids.has(id)).map(([id, c]) => abrir(id, c, 'pendiente')),
        ...enviados.map((p) => abrir(p.id, p.contenido, p.resuelto ? 'resuelto' : 'por-resolver')),
      ]);
      return { lista: lista.sort((a, b) => b.cuando.localeCompare(a.cuando)), sinConexion };
    },
    resolver: (id, resuelto) => servicio.enviar('/problemas/estado', { id, resuelto }),
    enviar: () => enFila(enviar),
  };
}

/** Anota lo que la app no esperaba: errores sin atender y los que ya se escriben en la consola. */
export function escucharErrores(soporte) {
  window.addEventListener('error', (e) => soporte.anotar(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => soporte.anotar(e.reason));
  const { error } = console;
  console.error = (...partes) => {
    error.apply(console, partes);
    const causa = partes.find((p) => p instanceof Error);
    if (causa && !(causa instanceof SinConexion)) soporte.anotar(causa);
  };
}
