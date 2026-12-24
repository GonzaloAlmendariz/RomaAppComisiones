import { useSyncExternalStore } from 'react';

// Tareas del tutorial ya vistas y si se ocultó su aviso del Inicio. Es una comodidad de quien usa
// la app en este equipo: no forma parte de los datos ni de sus copias.
const CLAVE = 'romaapp:tutorial';
const VACIO = { vistas: [], oculto: false };

function leer() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    return { vistas: Array.isArray(g?.vistas) ? g.vistas : [], oculto: g?.oculto === true };
  } catch {
    return VACIO;
  }
}

let actual = leer();
const oyentes = new Set();
const guardar = (cambios) => {
  actual = { ...actual, ...cambios };
  try { localStorage.setItem(CLAVE, JSON.stringify(actual)); } catch { /* sin almacenamiento: queda en memoria */ }
  oyentes.forEach((f) => f());
};
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };

export const tareasVistas = () => actual.vistas;
export const marcarVista = (id) => { if (!actual.vistas.includes(id)) guardar({ vistas: [...actual.vistas, id] }); };
export const ocultarAviso = () => guardar({ oculto: true });
export const useTutorial = () => useSyncExternalStore(suscribir, () => actual);
