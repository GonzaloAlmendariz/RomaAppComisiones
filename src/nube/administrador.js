// Los DNI permitidos y sus claves. Lo usa quien publica la app, desde su terminal: nada de esto llega al navegador.
// Cada DNI tiene un sobre propio, cerrado con su clave, y todos contienen la misma llave de datos.
import {
  abrirSobre, abrirTexto, cerrarSobre, cerrarTexto, conClave, conCodigo, crearContenido, cuentaDe, llaveDeDatos, normalizarDni,
} from './cripto.js';
import { crearServicio } from './servicio.js';

/** El servicio de la app, en una dirección y fuera del navegador. */
export const servicioEn = (direccion) => crearServicio({
  buscar: (ruta, { credentials, cache, ...o }) => fetch(direccion + ruta, { ...o, headers: { ...o.headers, origin: direccion } }),
});

export function crearAdministrador({ servicio, codigo }) {
  const abrir = async () => {
    const k = await conCodigo(codigo);
    const { sobreCodigo, usuarios } = await servicio.enviar('/administrar', { admin: k.prueba });
    // La primera vez se crea la llave con que se cifran todos los datos.
    const contenido = sobreCodigo ? await abrirSobre(k.sobre, sobreCodigo, 'codigo') : crearContenido();
    return { admin: k.prueba, usuarios, contenido, llave: await llaveDeDatos(contenido), sobreCodigo: sobreCodigo ?? await cerrarSobre(k.sobre, contenido, 'codigo') };
  };
  return {
    async listar() {
      const { usuarios, llave } = await abrir();
      return Promise.all(usuarios.map(async (u) => ({ dni: await abrirTexto(llave, u.dni, 'dni'), soporte: u.soporte })));
    },
    /** Agrega un DNI o le cambia la clave. Uno de soporte ve todo y no modifica. */
    async poner({ dni, clave, soporte = false }) {
      const { admin, contenido, llave, sobreCodigo } = await abrir();
      const cuenta = await cuentaDe(dni);
      const c = await conClave(cuenta, clave);
      await servicio.enviar('/administrar/poner', {
        admin, cuenta, sobreCodigo, soporte, clave: c.prueba, sobreClave: await cerrarSobre(c.sobre, contenido, 'clave'), dni: await cerrarTexto(llave, normalizarDni(dni), 'dni'),
      });
    },
    /** El código nuevo abre la misma llave de datos, así que los accesos y los datos siguen. */
    async cambiarCodigo(nuevo) {
      const { admin, contenido } = await abrir();
      const k = await conCodigo(nuevo);
      await servicio.enviar('/administrar/codigo', { admin, nuevo: k.prueba, sobreCodigo: await cerrarSobre(k.sobre, contenido, 'codigo') });
    },
    async quitar(dni) {
      await servicio.enviar('/administrar/quitar', { admin: (await conCodigo(codigo)).prueba, cuenta: await cuentaDe(dni) });
    },
  };
}
