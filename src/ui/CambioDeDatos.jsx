import { useEffect, useRef, useState } from 'react';
import { CAMBIO_DE_DATOS } from '../lib/movimiento.js';
import { Marca } from './Marca.jsx';
import { sinMovimiento } from './movimiento.js';

const REALES = 'Tus datos';
const INVENTADOS = 'Datos inventados';

/**
 * Paso entre los datos propios y los inventados. Un telón cubre la pantalla, el rótulo y la marca pasan de
 * unos a otros, y al retirarse ya están los otros datos. onCubierto los cambia mientras nada queda a la vista.
 * Va en la capa superior del navegador: también cubre los paneles y los pasos señalados.
 */
export function CambioDeDatos({ aPractica, onCubierto, onFin }) {
  const telon = useRef(null);
  const acciones = useRef(null);
  acciones.current = { onCubierto, onFin };
  const [fase, setFase] = useState('cubre');

  useEffect(() => {
    telon.current.showPopover?.();
    const { muestra } = CAMBIO_DE_DATOS;
    const { cubre, descubre } = sinMovimiento() ? { cubre: 0, descubre: 0 } : CAMBIO_DE_DATOS;
    const tiempos = [
      setTimeout(() => { setFase('cubierto'); acciones.current.onCubierto(); }, cubre),
      setTimeout(() => setFase('descubre'), cubre + muestra),
      setTimeout(() => acciones.current.onFin(), cubre + muestra + descubre),
    ];
    return () => tiempos.forEach(clearTimeout);
  }, []);

  const [antes, ahora] = aPractica ? [REALES, INVENTADOS] : [INVENTADOS, REALES];
  return (
    <div ref={telon} popover="manual" className={`telon telon--${fase} ${aPractica ? 'telon--practica' : 'telon--propios'}`}>
      <span className="telon__borde" aria-hidden="true" />
      <span className="telon__hoja" aria-hidden="true" />
      <div className="telon__centro">
        <span className="telon__marca" aria-hidden="true">
          <Marca className="telon__pieza-blanca" etapa={5} />
          <Marca className="telon__pieza-acento" etapa={5} />
        </span>
        <p className="telon__rotulo" aria-hidden="true"><span>{antes}</span><span>{ahora}</span></p>
        <p className="telon__nota" aria-hidden="true">{aPractica ? 'Los tuyos quedan guardados, sin cambios.' : 'Están como los dejaste.'}</p>
        <p className="solo-lectores" role="status">{aPractica ? 'Práctica con datos inventados. Los tuyos quedan guardados, sin cambios.' : 'Volviste a tus datos. Están como los dejaste.'}</p>
      </div>
    </div>
  );
}
