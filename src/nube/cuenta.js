// Ingreso a la versión web: crear la cuenta, entrar con DNI y clave, y reponer una clave olvidada.
// La sesión abierta queda en el navegador como una llave que no se puede leer ni copiar.

import {
  abrirSobre, cerrarSobre, conClave, conCodigo, crearCodigo, crearContenido, cuentaDe, llaveDeDatos, pruebaDeAlta,
} from './cripto.js';
import { Rechazo, SinConexion } from './servicio.js';

const LAPTOP = 'laptop'; // { cuenta, sobreClave }: permite ingresar sin internet.
const SESION = 'sesion'; // { llave, usada }
export const MINUTOS_SIN_USO = 30;
const vigente = (s, ahora) => Boolean(s) && ahora - s.usada < MINUTOS_SIN_USO * 60000;

/** Nombre con que aparece esta laptop en el registro de accesos. */
export function nombreDeLaptop(agente = '') {
  const sistema = [['Windows', /Windows/], ['Mac', /Macintosh/], ['iPhone o iPad', /iPhone|iPad/], ['Android', /Android/], ['Linux', /Linux/]].find(([, r]) => r.test(agente))?.[0];
  const navegador = [['Edge', /Edg\//], ['Chrome', /Chrome\//], ['Firefox', /Firefox\//], ['Safari', /Safari\//]].find(([, r]) => r.test(agente))?.[0];
  return [sistema, navegador].filter(Boolean).join(', ') || 'Laptop';
}

export function crearCuenta({ servicio, deposito, nombre = 'Laptop', ahora = () => Date.now() }) {
  let enMemoria = null; // { cuenta, clave } para renovar la sesión del servidor al volver la conexión.

  const entrarCon = async (cuenta, c, contenido, sobreClave) => {
    const llave = await llaveDeDatos(contenido);
    await deposito.poner(LAPTOP, { cuenta, sobreClave });
    await deposito.poner(SESION, { llave, usada: ahora() });
    enMemoria = { cuenta, clave: c.prueba };
    return llave;
  };
  const contenidoCon = (c, sobreClave) => abrirSobre(c.sobre, sobreClave, 'clave').catch(() => { throw new Rechazo(403, { error: 'clave' }); });

  return {
    /** Qué pantalla corresponde: { paso: 'dentro' | 'ingreso' | 'alta' | 'sin-conexion', llave } */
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
      return abierta && hay.sesion ? { paso: 'dentro', llave: sesion.llave } : { paso: 'ingreso' };
    },

    /** Crea la cuenta. El código que lo permite queda como código de recuperación. */
    async crear({ codigo, dni, clave }) {
      const cuenta = await cuentaDe(dni);
      const contenido = crearContenido();
      const [c, k] = [await conClave(cuenta, clave), await conCodigo(cuenta, codigo)];
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/alta', {
        alta: await pruebaDeAlta(codigo), cuenta, equipo: nombre, clave: c.prueba, codigo: k.prueba, sobreClave, sobreCodigo: await cerrarSobre(k.sobre, contenido, 'codigo'),
      });
      return entrarCon(cuenta, c, contenido, sobreClave);
    },

    /** Con conexión decide el servidor. Sin conexión, la clave es correcta si abre el sobre guardado en la laptop. */
    async entrar({ dni, clave }) {
      const cuenta = await cuentaDe(dni);
      const c = await conClave(cuenta, clave);
      let sobreClave;
      try {
        ({ sobreClave } = await servicio.enviar('/entrar', { cuenta, clave: c.prueba, equipo: nombre }));
      } catch (e) {
        const laptop = await deposito.leer(LAPTOP);
        if (!(e instanceof SinConexion) || !laptop) throw e;
        sobreClave = laptop.sobreClave;
      }
      return entrarCon(cuenta, c, await contenidoCon(c, sobreClave), sobreClave);
    },

    /** Vuelve a abrir la sesión del servidor después de trabajar sin internet. */
    async renovar() {
      if (!enMemoria) return false;
      return servicio.enviar('/entrar', { ...enMemoria, equipo: nombre }).then(() => true, () => false);
    },

    /** Clave olvidada: el código abre su sobre y se cierra otro con la clave nueva. */
    async reponerClave({ dni, codigo, clave }) {
      const cuenta = await cuentaDe(dni);
      const k = await conCodigo(cuenta, codigo);
      const { sobreCodigo } = await servicio.enviar('/recuperar', { cuenta, codigo: k.prueba });
      const contenido = await abrirSobre(k.sobre, sobreCodigo, 'codigo');
      const c = await conClave(cuenta, clave);
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/clave-olvidada', { cuenta, codigo: k.prueba, clave: c.prueba, sobreClave, equipo: nombre });
      return entrarCon(cuenta, c, contenido, sobreClave);
    },

    async cambiarClave({ actual, nueva }) {
      const { cuenta, sobreClave: anterior } = await deposito.leer(LAPTOP);
      const a = await conClave(cuenta, actual);
      const contenido = await contenidoCon(a, anterior);
      // El DNI no se guarda en ninguna parte: se reconoce por la cuenta que produce.
      for (const n of nueva.replace(/[\s.-]/g, '').matchAll(/(?=(\d{8}))/g)) {
        if (await cuentaDe(n[1]) === cuenta) throw new Rechazo(400, { error: 'clave-con-dni' });
      }
      const c = await conClave(cuenta, nueva);
      const sobreClave = await cerrarSobre(c.sobre, contenido, 'clave');
      await servicio.enviar('/clave', { actual: a.prueba, clave: c.prueba, sobreClave });
      await deposito.poner(LAPTOP, { cuenta, sobreClave });
      enMemoria = { cuenta, clave: c.prueba };
    },

    /** Código de recuperación nuevo. El anterior deja de servir. */
    async cambiarCodigo({ actual }) {
      const { cuenta, sobreClave } = await deposito.leer(LAPTOP);
      const a = await conClave(cuenta, actual);
      const contenido = await contenidoCon(a, sobreClave);
      const codigo = crearCodigo();
      const k = await conCodigo(cuenta, codigo);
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
