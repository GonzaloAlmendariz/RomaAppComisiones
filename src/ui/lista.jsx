// Barra de una lista: la misma pieza en toda pantalla con tabla, siempre en una fila y en este orden:
// búsqueda, filtros, «Quitar filtros», cantidad de resultados y acción principal.
import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { IconBuscar, IconDesplegar, IconMarcarRevisada } from '../lib/icons.js';
import { plural } from '../lib/formato.js';
import { Boton, ViewToolbar } from './ui.jsx';

/** «filtrada» enciende «Quitar filtros»; «total» y «visibles» dicen cuántas filas hay. */
export function BarraLista({ children, etiqueta, visibles, total, unidad, filtrada = false, onQuitar, accion, ...resto }) {
  return (
    <ViewToolbar etiqueta={etiqueta} {...resto}>
      {children}
      {filtrada && <Boton variante="fantasma" className="barra-vista__quitar" onClick={onQuitar}>Quitar filtros</Boton>}
      {unidad && (
        <p className="barra-vista__resumen" role="status">
          {visibles === total ? plural(total, ...unidad) : `${visibles} de ${plural(total, ...unidad)}`}
        </p>
      )}
      {accion}
    </ViewToolbar>
  );
}

export function Busqueda({ etiqueta, ejemplo, valor, onCambio }) {
  return (
    <label className="filtro filtro--busqueda">
      <IconBuscar className="icono" aria-hidden="true" />
      <input type="search" placeholder={ejemplo} aria-label={etiqueta} value={valor} onChange={(e) => onCambio(e.target.value)} />
    </label>
  );
}

/** Hasta cinco opciones cortas: todas a la vista. opciones: [{ id, nombre, cantidad }] */
export function FiltroSegmentos({ etiqueta, valor, onCambio, opciones, ...resto }) {
  const nombre = useId();
  return (
    <div className="filtro-segmentos" role="group" aria-label={etiqueta} {...resto}>
      {opciones.map((o) => (
        <button key={o.id || 'todos'} type="button" className="filtro-segmentos__opcion" aria-pressed={valor === o.id} onClick={() => onCambio(o.id)}>
          {valor === o.id && <motion.span layoutId={`${nombre}-marca`} className="filtro-segmentos__marca" aria-hidden="true" />}
          <span className="filtro-segmentos__texto">{o.nombre} <span className="filtro__cantidad">{o.cantidad}</span></span>
        </button>
      ))}
    </div>
  );
}

/**
 * Más de cinco opciones o nombres largos: un botón con el filtro y su valor, y una lista con las
 * cantidades alineadas. opciones: [{ id, nombre, cantidad, grupo?, ayuda? }]; la primera es «todos».
 */
export function FiltroLista({ etiqueta, valor, onCambio, opciones, ...resto }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);
  const boton = useRef(null);
  const elegida = opciones.find((o) => o.id === valor) ?? opciones[0];
  const grupos = [...new Set(opciones.map((o) => o.grupo ?? ''))];

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    caja.current?.querySelector('[aria-selected="true"]')?.focus();
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  const cerrar = () => { setAbierto(false); boton.current?.focus(); };
  const alPresionar = (e) => {
    if (!abierto) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); return; }
    if (e.key === 'Tab') { setAbierto(false); return; }
    const filas = [...caja.current.querySelectorAll('[role="option"]')];
    const i = filas.indexOf(document.activeElement);
    const destino = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: filas.length - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    filas[Math.min(filas.length - 1, Math.max(0, destino))]?.focus();
  };

  return (
    <div className="filtro-lista" ref={caja} onKeyDown={alPresionar} {...resto}>
      <button ref={boton} type="button" className="filtro-lista__boton" aria-haspopup="listbox" aria-expanded={abierto} aria-controls={abierto ? id : undefined}
        data-activo={elegida.id ? true : undefined} onClick={() => setAbierto((a) => !a)}>
        <span className="filtro-lista__etiqueta">{etiqueta}</span>
        <strong>{elegida.nombre}</strong>
        {elegida.id && elegida.cantidad !== undefined && <span className="filtro__cantidad">{elegida.cantidad}</span>}
        <IconDesplegar className="icono filtro-lista__flecha" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {abierto && (
          <motion.div id={id} className="filtro-lista__opciones" role="listbox" aria-label={etiqueta}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.15 }}>
            {grupos.map((g) => (
              <div key={g || 'todos'} role="group" aria-label={g || undefined} className="filtro-lista__grupo">
                {g && <p className="filtro-lista__titulo" aria-hidden="true">{g}</p>}
                {opciones.filter((o) => (o.grupo ?? '') === g).map((o) => (
                  <button key={o.id || 'todos'} type="button" role="option" aria-selected={o.id === elegida.id} className="filtro-lista__opcion" title={o.ayuda}
                    tabIndex={-1} onClick={() => { onCambio(o.id); cerrar(); }}>
                    <IconMarcarRevisada className="icono filtro-lista__marca" aria-hidden="true" />
                    <span>{o.nombre}</span>
                    {o.cantidad !== undefined && <span className="filtro-lista__cantidad">{o.cantidad}</span>}
                  </button>
                ))}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
