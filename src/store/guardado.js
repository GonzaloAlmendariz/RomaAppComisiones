// Guardado automático: escribe cada cambio en cuanto ocurre, de uno en uno, y dice la verdad
// sobre su estado. Si llegan varios cambios mientras se escribe, guarda solo el último.
//
// estado: 'guardado' | 'guardando' | 'error' | 'conflicto' | 'sin-guardado'

import { ConflictoDeDatos } from './almacen.js';

export function crearGuardado(almacen, { datos = null, revision = 0, guardado = null } = {}, alEstado = () => {}) {
  let escrito = datos; // último conjunto que está en el almacén
  let pendiente = null;
  let ocupado = false;
  let actual = { estado: almacen ? 'guardado' : 'sin-guardado', guardado };

  const poner = (cambios) => { actual = { ...actual, ...cambios }; alEstado(actual); };

  async function escribir() {
    if (ocupado || !pendiente) return;
    ocupado = true;
    poner({ estado: 'guardando' });
    while (pendiente) {
      const turno = pendiente;
      pendiente = null;
      try {
        const r = await almacen.guardar(turno, { anterior: escrito, revision });
        escrito = turno;
        revision = r.revision;
        actual = { ...actual, guardado: r.guardado };
      } catch (e) {
        pendiente ??= turno;
        ocupado = false;
        poner({ estado: e instanceof ConflictoDeDatos ? 'conflicto' : 'error' });
        return;
      }
    }
    ocupado = false;
    poner({ estado: 'guardado' });
  }

  return {
    estado: () => actual,
    revision: () => revision,
    hayPendientes: () => Boolean(pendiente) || ocupado,
    guardar(nuevos) {
      if (!almacen || nuevos === escrito && !pendiente && !ocupado) return Promise.resolve();
      pendiente = nuevos;
      // Con un conflicto abierto no se insiste: la persona elige antes qué conservar.
      return actual.estado === 'conflicto' ? Promise.resolve() : escribir();
    },
    reintentar: () => escribir(),
    /** Toma como base lo que hay en el almacén (por ejemplo, lo que guardó otra ventana). */
    async recargar() {
      const leido = await almacen.leer();
      if (!leido) return null;
      pendiente = null;
      escrito = leido.datos;
      revision = leido.revision;
      poner({ estado: 'guardado', guardado: leido.guardado });
      return leido.datos;
    },
  };
}
