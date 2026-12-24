// Cómo se ve un borrador: que lo escrito está a salvo, cuándo se escribió y cómo descartarlo.

import { fechaHora } from '../lib/formato.js';
import { IconBorrador } from '../lib/icons.js';
import { Boton } from './ui.jsx';

/** Arriba de un formulario que se abrió con lo que se había dejado escrito. */
export function BorradorRecuperado({ borrador }) {
  if (!borrador.desde) return null;
  return <p className="borrador-aviso"><IconBorrador className="icono" aria-hidden="true" />Borrador del {fechaHora(borrador.desde)}. Aún no se guarda.</p>;
}

/** Junto a las acciones de un formulario mientras hay algo escrito. */
export function EstadoBorrador({ borrador, onDescartado }) {
  if (!borrador.hayBorrador) return null;
  return (
    <div className="borrador-estado">
      <p className="nota" role="status">{borrador.persiste ? 'Borrador a salvo. Se conserva al cerrar.' : 'Este equipo no permite guardar borradores. Lo escrito se pierde al cerrar la app.'}</p>
      <Boton variante="fantasma" onClick={() => { if (borrador.descartar()) onDescartado?.(); }}>Descartar borrador</Boton>
    </div>
  );
}
