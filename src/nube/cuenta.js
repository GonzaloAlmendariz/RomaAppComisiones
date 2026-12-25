// Ingreso a la versión web con DNI y clave. Los DNI permitidos y sus claves los define quien administra (administrador.js).
// La sesión abierta queda en el navegador como una llave que no se puede leer ni copiar.

import { abrirSobre, conClave, cuentaDe, llaveDeDatos } from './cripto.js';
import { Rechazo, SinConexion } from './servicio.js';

const LAPTOP = 'laptop'; // { cuenta, sobreClave, soporte }: permite ingresar sin internet.
const SESION = 'sesion'; // { llave, usada, edicion }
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

  const entrarCon = async (cuenta, c, contenido, { sobreClave, soporte = false }) => {
    const llave = await llaveDeDatos(contenido);
    await deposito.poner(LAPTOP, { cuenta, sobreClave, soporte });
    await deposito.poner(SESION, { llave, usada: ahora() });
    enMemoria = { cuenta, clave: c.prueba };
    return llave;
  };
  const contenidoCon = (c, sobreClave) => abrirSobre(c.sobre, sobreClave, 'clave').catch(() => { throw new Rechazo(403, { error: 'clave' }); });

  return {
    /** Qué pantalla corresponde: { paso: 'dentro' | 'ingreso' | 'sin-accesos' | 'sin-conexion', llave } */
    async situacion() {
      const [laptop, sesion] = [await deposito.leer(LAPTOP), await deposito.leer(SESION)];
      const abierta = vigente(sesion, ahora());
      let hay;
      try { hay = await servicio.estado(); } catch (e) {
        if (!(e instanceof SinConexion)) throw e;
        if (!laptop) return { paso: 'sin-conexion' };
        return abierta ? { paso: 'dentro', llave: sesion.llave } : { paso: 'ingreso', sinConexion: true };
      }
      if (!hay.cuenta) return { paso: 'sin-accesos' };
      return abierta && hay.sesion ? { paso: 'dentro', llave: sesion.llave } : { paso: 'ingreso' };
    },

    /** Con conexión decide el servidor. Sin conexión, la clave es correcta si abre el sobre guardado en la laptop. */
    async entrar({ dni, clave }) {
      const cuenta = await cuentaDe(dni);
      const c = await conClave(cuenta, clave);
      let sobre;
      try {
        sobre = await servicio.enviar('/entrar', { cuenta, clave: c.prueba, equipo: nombre });
      } catch (e) {
        const laptop = await deposito.leer(LAPTOP);
        if (!(e instanceof SinConexion) || !laptop) throw e;
        sobre = laptop;
      }
      return entrarCon(cuenta, c, await contenidoCon(c, sobre.sobreClave), sobre);
    },

    /** Vuelve a abrir la sesión del servidor después de trabajar sin internet. */
    async renovar() {
      if (!enMemoria) return false;
      return servicio.enviar('/entrar', { ...enMemoria, equipo: nombre }).then(async () => {
        if ((await deposito.leer(SESION))?.edicion) await servicio.enviar('/edicion', { activa: true });
        return true;
      }).catch((e) => {
        // Clave cambiada o DNI retirado: repetir el intento solo haría esperar a quien ingrese con la nueva.
        if (e instanceof Rechazo) enMemoria = null;
        return false;
      });
    },

    /** Qué puede hacer quien ingresó: un acceso de soporte ve todo y no modifica hasta pedirlo. */
    async permisos() {
      const [laptop, sesion] = [await deposito.leer(LAPTOP), await deposito.leer(SESION)];
      const soporte = Boolean(laptop?.soporte);
      return { persona: laptop?.cuenta, soporte, soloLectura: soporte && !sesion?.edicion };
    },
    async permitirCambios(activa) {
      await servicio.enviar('/edicion', { activa });
      await deposito.poner(SESION, { ...await deposito.leer(SESION), edicion: activa });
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
