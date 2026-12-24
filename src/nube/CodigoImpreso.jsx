import { useState } from 'react';
import { createPortal } from 'react-dom';
import { hoyIso } from '../domain/periodo.js';
import { fechaCorta } from '../lib/formato.js';
import { IconCopiar, IconImprimir } from '../lib/icons.js';
import { Boton } from '../ui/ui.jsx';

/** Muestra una sola vez el código de recuperación. No se puede continuar sin confirmar que quedó impreso o anotado. */
export function CodigoImpreso({ codigo, accion, onListo }) {
  const [guardado, setGuardado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="codigo">
      <p>Repone la clave si se olvida. No se vuelve a mostrar.</p>
      <p className="codigo__valor" data-codigo>{codigo}</p>
      <div className="formulario__acciones">
        <Boton icono={IconImprimir} onClick={() => window.print()}>Imprimir</Boton>
        <Boton icono={IconCopiar} onClick={() => navigator.clipboard.writeText(codigo).then(() => setCopiado(true), () => {})}>{copiado ? 'Copiado' : 'Copiar'}</Boton>
      </div>
      <p>Guárdalo fuera de la laptop, en un lugar cerrado.</p>
      <label className="codigo__confirmar">
        <input type="checkbox" checked={guardado} onChange={(e) => setGuardado(e.target.checked)} />
        <span>El código está impreso o anotado</span>
      </label>
      <Boton variante="primario" disabled={!guardado} motivo="Falta confirmar que el código está impreso o anotado" onClick={onListo}>{accion}</Boton>
      {createPortal(
        <section className="hoja-codigo" aria-hidden="true">
          <h1>RomaApp: código de recuperación</h1>
          <p className="codigo__valor">{codigo}</p>
          <p>{`Dirección: ${window.location.origin}`}</p>
          <p>{`Fecha: ${fechaCorta(hoyIso())} de ${hoyIso().slice(0, 4)}`}</p>
          <p>Repone la clave si se olvida. Quien tenga esta hoja y conozca el DNI de la cuenta puede ver los datos. Guárdala en un lugar cerrado.</p>
        </section>,
        document.body,
      )}
    </div>
  );
}
