// Borradores: lo que se está escribiendo y todavía no se guarda. Se escriben en este equipo con cada
// tecla, así que cerrar un panel, retroceder o cerrar la app no los borra. No forman parte de los datos:
// no cambian el cálculo, aunque van en las copias. Solo se quitan al guardar o al descartarlos.

const CLAVE = 'romaapp:borradores';

/** Clave de un borrador. Los de demostración van aparte para que no aparezcan sobre los datos propios. */
export const claveBorrador = ({ demo, tipo, periodo, id }) => JSON.stringify([demo ? 'demo' : 'propio', tipo, periodo, id]);

/** Campos de «escrito» que difieren de «vigente», o null si no hay ninguno. */
export function cambiosDe(escrito, vigente) {
  const cambios = Object.fromEntries(Object.keys(vigente).filter((c) => escrito[c] !== vigente[c]).map((c) => [c, escrito[c]]));
  return Object.keys(cambios).length ? cambios : null;
}

/** @param memoria interfaz de localStorage, o null: entonces los borradores duran lo que la app abierta. */
export function crearBorradores(memoria, ahora = () => new Date()) {
  const oyentes = new Set();
  const leer = () => {
    try {
      const v = JSON.parse(memoria?.getItem(CLAVE) ?? '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  };
  let todos = leer();
  let persiste = Boolean(memoria);

  const cambiar = (clave, entrada) => {
    // Otra ventana pudo escribir los suyos: se parte de lo guardado, no de lo que se leyó al abrir.
    const base = persiste ? leer() : todos;
    const { [clave]: _, ...resto } = base;
    todos = entrada ? { ...resto, [clave]: entrada } : resto;
    try { memoria?.setItem(CLAVE, JSON.stringify(todos)); persiste = Boolean(memoria); } catch { persiste = false; }
    oyentes.forEach((f) => f());
  };

  return {
    todos: () => todos,
    persiste: () => persiste,
    /** @returns { valor: { campo: texto }, fecha } | undefined */
    leer: (clave) => todos[clave],
    guardar(clave, valor) {
      if (JSON.stringify(todos[clave]?.valor) !== JSON.stringify(valor)) cambiar(clave, { valor, fecha: ahora().toISOString() });
    },
    quitar(clave) { if (clave in todos) cambiar(clave, null); },
    /** Ventas de un periodo con algo escrito: { idVenta: { tipo: entrada } }. */
    porVenta({ demo, periodo, tipos }) {
      const r = new Map();
      for (const [clave, entrada] of Object.entries(todos)) {
        const [origen, tipo, p, id] = JSON.parse(clave);
        if (origen !== (demo ? 'demo' : 'propio') || p !== periodo || !tipos.includes(tipo)) continue;
        r.set(id, { ...r.get(id), [tipo]: entrada });
      }
      return r;
    },
    /** Todos los de los datos propios o los de la demostración: [{ tipo, periodo, id, fecha }]. */
    lista: ({ demo }) => Object.entries(todos).map(([clave, { fecha }]) => {
      const [origen, tipo, periodo, id] = JSON.parse(clave);
      return { origen, tipo, periodo, id: String(id), fecha };
    }).filter((x) => x.origen === (demo ? 'demo' : 'propio')).map(({ origen: _, ...x }) => x),
    /** Los de los datos propios, para la copia. */
    propios: () => Object.fromEntries(Object.entries(todos).filter(([clave]) => JSON.parse(clave)[0] === 'propio')),
    /** Agrega los de una copia. Si hay dos del mismo lugar queda el más reciente, para no perder lo último que se escribió. */
    reponer(entradas) {
      for (const [clave, entrada] of Object.entries(entradas ?? {})) {
        if (!(todos[clave]?.fecha >= entrada.fecha)) cambiar(clave, entrada);
      }
    },
    /** Lo que cambió en otra ventana. */
    recargar() { todos = leer(); oyentes.forEach((f) => f()); },
    suscribir(f) { oyentes.add(f); return () => oyentes.delete(f); },
  };
}

export { CLAVE as CLAVE_BORRADORES };
