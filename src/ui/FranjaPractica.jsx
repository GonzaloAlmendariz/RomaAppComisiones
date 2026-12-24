import { useNavigate } from 'react-router-dom';
import { datosPractica } from '../domain/practica.js';
import { IconTutorial } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePractica } from '../store/PracticaContext.jsx';
import { vaciarBorradoresDePractica } from '../store/useBorrador.js';
import { Boton } from './ui.jsx';

/** Dice en todas las pantallas que se está practicando, y permite empezar de nuevo o volver a los datos propios. */
export function FranjaPractica() {
  const { mutate } = useDatos();
  const { salir } = usePractica();
  const navegar = useNavigate();
  const empezarDeNuevo = () => {
    vaciarBorradoresDePractica();
    mutate(() => datosPractica(), { completar: false, mensaje: 'El mes de práctica volvió al inicio.' });
    navegar(rutaDe('tutorial'));
  };
  return (
    <aside className="franja-practica" aria-label="Práctica">
      <IconTutorial className="icono" aria-hidden="true" />
      <p className="franja-practica__texto"><strong>Práctica con un mes inventado.</strong> Lo que hagas aquí no cambia tus datos ni se guarda.</p>
      <div className="franja-practica__acciones">
        <Boton variante="fantasma" onClick={empezarDeNuevo}>Volver a empezar</Boton>
        <Boton onClick={salir}>Salir de la práctica</Boton>
      </div>
    </aside>
  );
}
