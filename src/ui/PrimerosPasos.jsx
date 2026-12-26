import { IconAlDia, IconCargar, IconGuia, IconIr, IconProducto, IconVendedor } from '../lib/icons.js';
import { usePractica } from '../store/PracticaContext.jsx';
import { Boton, Region } from './ui.jsx';

const PASOS = [
  { id: 'productos', icono: IconProducto, titulo: 'Lista de precios', texto: 'En el catálogo, haz clic en "Cargar lista de precios" y elige el Excel que envió logística. De ahí salen el precio y la comisión de cada producto.' },
  { id: 'carga', icono: IconCargar, titulo: 'Ventas de SIEERP', texto: 'Elige el Excel descargado de SIEERP. La app reconoce el periodo por las fechas.' },
  { id: 'vendedores', extra: { vista: 'montos' }, icono: IconVendedor, titulo: 'Vendedores y cuotas', texto: 'Al cargar las ventas, la app propone registrar a los vendedores que encuentre. Después se escribe la cuota de cada uno.' },
];

/** En el Inicio, mientras no hay ninguna venta: qué se carga primero, y dónde practicar sin tocar los datos. */
export function PrimerosPasos({ conLista, onIr }) {
  const { entrar } = usePractica();
  return (
    <Region data-recorrido="tareas" titulo="Primeros pasos" subtitulo="La app está vacía. Se llena en este orden.">
      <ol className="tareas">
        {PASOS.map(({ id, extra, icono, titulo, texto }, i) => {
          const hecho = id === 'productos' && conLista;
          const Icono = hecho ? IconAlDia : icono;
          return (
            <li className="tarea" key={id}>
              <button type="button" className="tarea__boton" onClick={() => onIr(id, extra)}>
                <span className="tarea__icono" aria-hidden="true"><Icono className="icono" /></span>
                <span className="tarea__texto">
                  <strong>{`${i + 1}. ${titulo}`}</strong>
                  <span className="nota">{hecho ? 'Ya tiene productos.' : texto}</span>
                </span>
                <IconIr className="icono tarea__flecha" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="primeros-pasos__practica">
        <p>Para conocer la app antes de cargar datos, puedes practicar con un mes de ejemplo. Los cambios de la práctica no se guardan.</p>
        <div className="formulario__acciones">
          <Boton icono={IconGuia} onClick={() => entrar()}>Practicar con el mes de ejemplo</Boton>
          <Boton variante="fantasma" onClick={() => onIr('datos', { restaurar: 1 })}>Restaurar una copia</Boton>
        </div>
      </div>
    </Region>
  );
}
