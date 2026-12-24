// Ingreso a la versión web: crear la cuenta, autorizar una laptop, entrar y reponer la clave.
// La sesión abierta y el secreto de la laptop quedan en el navegador como llaves que no se pueden leer ni copiar.

import {
  abrirSobre, cerrarSobre, conClave, conCodigo, crearCodigo, crearContenido, cuentaDe, llavesDe, pruebaDeAlta,
} from './cripto.js';
import { Rechazo, SinConexion } from './servicio.js';

const LAPTOP = 'laptop'; // { cuenta, secreto, sobreClave }
const SESION = 'sesion'; // { llave, usada }
export const MINUTOS_SIN_USO = 30;
const vigente = (s, ahora) => Boolean(s) && ahora - s.usada < MINUTOS_SIN_USO * 60000;

export function crearCuenta({ servicio, deposito, ahora = () => Date.now() }) {
  let enMemoria = null; // { cuenta, prueba } para renovar la sesión del servidor al volver la conexión.

  const abrirSesion = async (llave) => { await deposito.poner(SESION, { llave, usada: ahora() }); return llave; };
  const recordar = async (cuenta, contenido, sobreClave) => {
    const llaves = await llavesDe(contenido);
    await deposito.poner(LAPTOP, { cuenta, secreto: llaves.secreto, sobreClave });
    return llaves;
  };

  return {
    /** Qué pantalla corresponde: { paso: 'dentro' | 'ingreso' | 'laptop' | 'alta' | 'sin-conexion', llave } */
    async situacion() {
      const [laptop, sesion] = [await deposito.leer(LAPTOP), await deposito.leer(SESION)];
      const abierta = vigente(sesion, ahora());
      let hay;
      try { hay = await servicio.estado(); } catch (e) {
        if (!(e instanceof SinConexion)) throw e;
        if (!laptop) return { paso: 'sin-conexion' };
        return abierta ? { paso: 'dentro', llave: sesion.llave } : { paso: 'ingreso', sinConexion: true };
      }
      if (!hay.cuenta) return { paso: 'alta' };
      if (!laptop || !hay.equipo) return { paso: 'laptop' };
      return abierta && hay.sesion ? { paso: 'dentro', llave: sesion.llave } : { paso: 'ingreso' };
    },

    /** Crea la cuenta. Devuelve la llave y el código que hay que imprimir. */
    async crear({ alta, dni, clave, equipo }) {
      const cuenta = await cuentaDe(dni);
      const contenido = crearContenido();
      const codigo = crearCodigo();
      const llaves = await llavesDe(contenido);
      const [c, k] = [await conClave(cuenta, clave, llaves.secreto), await conCodigo(cuenta, codigo)];
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/alta', {
        alta: await pruebaDeAlta(alta), cuenta, equipo, clave: c.prueba, codigo: k.prueba, sobreClave, sobreCodigo: await cerrarSobre(k.sobre, contenido, 'codigo'),
      });
      await recordar(cuenta, contenido, sobreClave);
      enMemoria = { cuenta, prueba: c.prueba };
      return { llave: await abrirSesion(llaves.datos), codigo };
    },

    /** Autoriza esta laptop. Después se ingresa con la clave, o se repone con el mismo código. */
    async autorizar({ dni, codigo, equipo }) {
      const cuenta = await cuentaDe(dni);
      const k = await conCodigo(cuenta, codigo);
      const { sobreCodigo } = await servicio.enviar('/laptop', { cuenta, codigo: k.prueba, equipo });
      await recordar(cuenta, await abrirSobre(k.sobre, sobreCodigo, 'codigo'), null);
    },

    /** Con conexión decide el servidor. Sin conexión, la clave es correcta si abre el sobre guardado en la laptop. */
    async entrar({ dni, clave }) {
      const cuenta = await cuentaDe(dni);
      const laptop = await deposito.leer(LAPTOP);
      const c = await conClave(cuenta, clave, laptop.secreto);
      let sobreClave;
      try {
        ({ sobreClave } = await servicio.enviar('/entrar', { cuenta, clave: c.prueba }));
      } catch (e) {
        if (!(e instanceof SinConexion) || !laptop.sobreClave) throw e;
        sobreClave = laptop.sobreClave;
      }
      const contenido = await abrirSobre(c.sobre, sobreClave, 'clave').catch(() => { throw new Rechazo(403, { error: 'clave' }); });
      const llaves = await recordar(cuenta, contenido, sobreClave);
      enMemoria = { cuenta, prueba: c.prueba };
      return abrirSesion(llaves.datos);
    },

    /** Vuelve a abrir la sesión del servidor después de trabajar sin internet. */
    async renovar() {
      if (!enMemoria) return false;
      return servicio.enviar('/entrar', { cuenta: enMemoria.cuenta, clave: enMemoria.prueba }).then(() => true, () => false);
    },

    /** Clave olvidada: el código impreso abre su sobre y se cierra otro con la clave nueva. */
    async reponerClave({ dni, codigo, clave, equipo }) {
      const cuenta = await cuentaDe(dni);
      const k = await conCodigo(cuenta, codigo);
      const { sobreCodigo } = await servicio.enviar('/laptop', { cuenta, codigo: k.prueba, equipo });
      const contenido = await abrirSobre(k.sobre, sobreCodigo, 'codigo');
      const llaves = await llavesDe(contenido);
      const c = await conClave(cuenta, clave, llaves.secreto);
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/clave-olvidada', { cuenta, codigo: k.prueba, clave: c.prueba, sobreClave });
      await recordar(cuenta, contenido, sobreClave);
      enMemoria = { cuenta, prueba: c.prueba };
      return abrirSesion(llaves.datos);
    },

    async cambiarClave({ actual, nueva }) {
      const laptop = await deposito.leer(LAPTOP);
      const a = await conClave(laptop.cuenta, actual, laptop.secreto);
      const contenido = await abrirSobre(a.sobre, laptop.sobreClave, 'clave').catch(() => { throw new Rechazo(403, { error: 'clave' }); });
      // El DNI no se guarda en ninguna parte: se reconoce por la cuenta que produce.
      for (const n of nueva.replace(/[\s.-]/g, '').matchAll(/(?=(\d{8}))/g)) {
        if (await cuentaDe(n[1]) === laptop.cuenta) throw new Rechazo(400, { error: 'clave-con-dni' });
      }
      const c = await conClave(laptop.cuenta, nueva, laptop.secreto);
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/clave', { actual: a.prueba, clave: c.prueba, sobreClave });
      await deposito.poner(LAPTOP, { ...laptop, sobreClave });
      enMemoria = { cuenta: laptop.cuenta, prueba: c.prueba };
    },

    /** Código impreso nuevo. El anterior deja de servir. */
    async cambiarCodigo({ actual }) {
      const laptop = await deposito.leer(LAPTOP);
      const a = await conClave(laptop.cuenta, actual, laptop.secreto);
      const contenido = await abrirSobre(a.sobre, laptop.sobreClave, 'clave').catch(() => { throw new Rechazo(403, { error: 'clave' }); });
      const codigo = crearCodigo();
      const k = await conCodigo(laptop.cuenta, codigo);
      await servicio.enviar('/codigo', { actual: a.prueba, codigo: k.prueba, sobreCodigo: await cerrarSobre(k.sobre, contenido, 'codigo') });
      return codigo;
    },

    usar: async () => { const s = await deposito.leer(SESION); if (s) await deposito.poner(SESION, { ...s, usada: ahora() }); },
    vencida: async () => !vigente(await deposito.leer(SESION), ahora()),
    async salir() {
      enMemoria = null;
      await deposito.quitar(SESION);
      await servicio.enviar('/salir').catch(() => {});
    },
  };
}
