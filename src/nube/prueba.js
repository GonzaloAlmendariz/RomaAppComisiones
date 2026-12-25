// Piezas para probar la versión web en Node: el servidor real sobre SQLite en memoria y laptops simuladas.
import { DatabaseSync } from 'node:sqlite';
import { atender, huella } from '../../servidor/src/api.js';
import { crearNucleo } from '../../servidor/src/nucleo.js';
import { crearAlmacenNube } from './almacenNube.js';
import { crearAdministrador } from './administrador.js';
import { conCodigo, crearCodigo } from './cripto.js';
import { crearCuenta } from './cuenta.js';
import { crearServicio } from './servicio.js';

export const ORIGEN = 'https://comisiones.prueba';

export function sqlite() {
  const bd = new DatabaseSync(':memory:');
  const exec = (q, ...v) => {
    const s = bd.prepare(q);
    const valores = v.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x));
    const filas = s.columns().length ? s.all(...valores) : (s.run(...valores), []);
    return { toArray: () => filas };
  };
  const transaccion = (fn) => { bd.exec('BEGIN'); try { const r = fn(); bd.exec('COMMIT'); return r; } catch (e) { bd.exec('ROLLBACK'); throw e; } };
  return { exec, transaccion };
}

export async function crearServidor() {
  const reloj = { ahora: Date.parse('2026-10-01T14:00:00Z') };
  const { exec, transaccion } = sqlite();
  const codigo = crearCodigo();
  const nucleo = crearNucleo({ exec }, { ahora: () => reloj.ahora, transaccion });
  const servidor = { codigo, reloj, exec, nucleo, env: { ADMIN_HASH: await huella((await conCodigo(codigo)).prueba) } };
  servidor.administrador = crearAdministrador({ servicio: crearLaptop(servidor, { red: '10.0.0.9' }).servicio, codigo });
  return servidor;
}

/** Depósito en memoria con la interfaz de deposito.js. Las transacciones van de una en una. */
export function depositoDePrueba() {
  const mapa = new Map();
  let turno = Promise.resolve();
  const enUna = (fn) => {
    const r = turno.then(async () => {
      const cambios = new Map(mapa);
      const v = await fn({
        leer: async (k) => cambios.get(k), poner: (k, x) => { cambios.set(k, x); }, quitar: (k) => { cambios.delete(k); },
        claves: async (p) => [...cambios.keys()].filter((k) => k.startsWith(p)).sort(),
      });
      mapa.clear();
      for (const [k, x] of cambios) mapa.set(k, x);
      return v;
    });
    turno = r.catch(() => {});
    return r;
  };
  return { mapa, enUna, leer: (k) => enUna((t) => t.leer(k)), poner: (k, v) => enUna((t) => t.poner(k, v)), quitar: (k) => enUna((t) => t.quitar(k)) };
}

/** Una laptop: sus cookies, su depósito y su red, que se puede cortar. */
export function crearLaptop(servidor, { red = '10.0.0.1' } = {}) {
  const cookies = new Map();
  const deposito = depositoDePrueba();
  const laptop = { cookies, deposito, conectada: true, perderRespuesta: null };
  const buscar = async (ruta, { signal, credentials, cache, ...o }) => {
    if (!laptop.conectada) throw new TypeError('Failed to fetch');
    const headers = new Headers(o.headers);
    headers.set('origin', ORIGEN);
    headers.set('cf-connecting-ip', red);
    headers.set('cookie', [...cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    const r = await atender(new Request(ORIGEN + ruta, { ...o, headers }), servidor.nucleo, servidor.env);
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) cookies.set(k, v); else cookies.delete(k); }
    if (laptop.perderRespuesta?.(o.method, ruta)) { laptop.perderRespuesta = null; throw new TypeError('network error'); }
    return r;
  };
  laptop.servicio = crearServicio({ buscar });
  laptop.cuenta = crearCuenta({ servicio: laptop.servicio, deposito, ahora: () => servidor.reloj.ahora });
  laptop.almacen = (llave, mas = {}) => crearAlmacenNube({ ...mas, llave, deposito, canal: laptop.servicio.canal('datos'), copias: laptop.servicio.copias, automatico: false, avisar: null });
  return laptop;
}
