import { CLAVE_BORRADORES, crearBorradores } from './borradores.js';
import { alCambiarMemoria, memoriaPersonal } from './memoria.js';

// La memoria se busca en cada uso: en la versión web cambia al ingresar, después de cargarse este módulo.
const memoria = memoriaPersonal() && {
  getItem: (clave) => memoriaPersonal().getItem(clave),
  setItem: (clave, valor) => memoriaPersonal().setItem(clave, valor),
};
/** Los borradores de este equipo. Los usan los formularios y las copias. */
export const borradores = crearBorradores(memoria);
alCambiarMemoria((clave) => { if (clave === null || clave === CLAVE_BORRADORES) borradores.recargar(); });
