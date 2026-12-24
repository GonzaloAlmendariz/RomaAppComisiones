import { IconInfo } from '../lib/icons.js';
import { fechaHora } from '../lib/formato.js';
import { useCopias, useDatos } from '../store/DatosContext.jsx';
import { Banner } from './formulario.jsx';
import { Boton } from './ui.jsx';

/** En el Inicio: recuerda la copia de los datos cuando falta algo de la persona, y dónde restaurarla. */
export function AvisoCopia({ onDatos }) {
  const { datos, enLinea } = useDatos();
  const { aviso, carpeta, ultima, copias } = useCopias();

  // Si se borraron los datos del navegador, la app abre con los de demostración: aquí se sale de esa duda.
  if (datos.demo) {
    return (
      <Banner tono="info" icono={IconInfo} accion={<Boton onClick={() => onDatos({ restaurar: 1 })}>Restaurar una copia</Boton>}>
        Estos datos son de demostración. Si ya usabas la app con datos propios, se recuperan con la última copia.
      </Banner>
    );
  }
  if (!aviso) return null;
  const [texto, accion, nombre] = {
    permiso: [`La copia automática está en pausa. Falta dar permiso otra vez para usar la carpeta ${carpeta}.`, copias.permitir, 'Permitir'],
    error: [`No se pudo guardar la copia automática en la carpeta ${carpeta}.`, () => onDatos({}), 'Revisar la copia'],
    nunca: [enLinea ? 'Los datos están en línea y no hay ninguna copia aparte. Sin una copia, se pierden si se pierden la clave y el código de autorización.'
      : 'No hay ninguna copia de los datos. Si este equipo se daña o se borran los datos de la app, se pierden.', () => onDatos({}), 'Configurar la copia'],
    atrasada: [ultima && `Hay cambios desde la última copia, del ${fechaHora(ultima.fecha)}.`, () => onDatos({}), 'Hacer una copia'],
  }[aviso];
  return <Banner accion={<Boton onClick={accion}>{nombre}</Boton>}>{texto}</Banner>;
}
