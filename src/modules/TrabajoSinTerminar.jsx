import { useNavigate } from 'react-router-dom';
import { trabajoSinTerminar } from '../domain/trabajoSinTerminar.js';
import { fechaHora, plural } from '../lib/formato.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { useBorradoresEscritos, useQuitarBorrador } from '../store/useBorrador.js';
import { Boton, Region } from '../ui/ui.jsx';
import { ListaAvisos } from './porConfirmar.jsx';

const A_LA_VISTA = 3;

/** Borradores y consultas sin respuesta, con un botón para seguir donde quedaron. No aparece si no hay ninguno. */
export function TrabajoSinTerminar() {
  const { datos } = useDatos();
  const navegar = useNavigate();
  const quitar = useQuitarBorrador();
  const trabajo = trabajoSinTerminar(datos, useBorradoresEscritos());
  if (!trabajo.length) return null;
  const caso = (t) => ({
    id: t.clave, texto: <strong>{t.texto}</strong>,
    nota: [t.detalle, t.fecha && `Escrito el ${fechaHora(t.fecha)}, sin guardar.`].filter(Boolean).join('. ').replace('..', '.'),
    acciones: (
      <>
        {t.lugar && (
          <Boton variante="fantasma" aria-label={`Descartar: ${t.texto}`}
            onClick={() => { if (window.confirm('¿Descartar el borrador? Lo escrito se borra.')) quitar(t.lugar); }}>Descartar</Boton>
        )}
        <Boton aria-label={`${t.lugar ? 'Continuar' : 'Ver'}: ${t.texto}`} onClick={() => navegar(rutaDe(t.modulo, { periodo: t.periodo, ...t.consulta }))}>{t.lugar ? 'Continuar' : 'Ver'}</Boton>
      </>
    ),
  });
  const resto = trabajo.slice(A_LA_VISTA);
  return (
    <Region titulo="Trabajo sin terminar" className="region--avisos" data-recorrido="sin-terminar">
      <ListaAvisos casos={trabajo.slice(0, A_LA_VISTA).map(caso)} />
      {resto.length > 0 && (
        <details className="al-dia">
          <summary>{plural(resto.length, 'pendiente más', 'pendientes más')}</summary>
          <ListaAvisos casos={resto.map(caso)} />
        </details>
      )}
    </Region>
  );
}
