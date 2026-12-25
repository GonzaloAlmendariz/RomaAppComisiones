import { CLAVE_BORRADORES, crearBorradores } from './borradores.js';

const memoria = () => { try { return window.localStorage; } catch { return null; } };

/** Los borradores de este equipo. Los usan los formularios y las copias. */
export const borradores = crearBorradores(memoria());
window.addEventListener('storage', (e) => { if (e.key === CLAVE_BORRADORES) borradores.recargar(); });
