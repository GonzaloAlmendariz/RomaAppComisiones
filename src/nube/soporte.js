// Lo que permite corregir una falla sin estar en la laptop: los Excel tal como se eligieron y un registro de errores.
// Todo se cifra aquí, espera en la laptop si no hay internet y se envía después.
import { abrirTexto, cerrarTexto, cifrarBytes, descifrarBytes } from './cripto.js';
import { SinConexion } from './servicio.js';

const POR_ENVIAR = 'archivo:';
const ERRORES = 'errores';
const TOPE_ARCHIVO = 23 * 1024 * 1024;
const TOPE_ERRORES = 50;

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

export function crearSoporte({ llave, deposito, servicio, soloLectura = false, version = '', laptop = '', pantalla = () => '', ahora = () => new Date().toISOString() }) {
  let turno = Promise.resolve();
  const enFila = (fn) => { turno = turno.then(fn).catch(() => {}); return turno; };

  async function enviar() {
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
      if (Date.parse(cuando) - Date.parse(anteriores.get(clave) ?? 0) < 3600000) return Promise.resolve();
      anteriores.set(clave, cuando);
      return enFila(async () => {
        const texto = await cerrarTexto(llave, JSON.stringify({ cuando, mensaje, pantalla: donde, version, laptop, lugares: lugaresDe(error?.stack) }), 'error');
        await deposito.enUna(async (t) => { t.poner(ERRORES, [...(await t.leer(ERRORES) ?? []), texto].slice(-TOPE_ERRORES)); });
        await enviar();
      });
    },
    errores: async () => Promise.all((await servicio.errores()).map(async (e) => JSON.parse(await abrirTexto(llave, e.contenido, 'error')))),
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
