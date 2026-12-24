import { fechaHora } from '../lib/formato.js';
import { IconAlDia, IconGuardando, IconSinGuardar } from '../lib/icons.js';
import { useDatos, useGuardado } from '../store/DatosContext.jsx';

/** Estado del guardado en la barra lateral. «Guardado» aparece solo cuando la escritura terminó. */
export function EstadoGuardado() {
  const { datos } = useDatos();
  const { estado, guardado, reintentar, recargar } = useGuardado();
  // Datos de demostración sin cambios: no hay nada que guardar.
  if (datos.demo && estado === 'guardado' && !guardado) return null;

  if (estado === 'guardado' || estado === 'guardando') {
    const Icono = estado === 'guardado' ? IconAlDia : IconGuardando;
    return (
      <p className="riel__guardado" role="status">
        <Icono className="icono" aria-hidden="true" />
        <span>{estado === 'guardando' ? 'Guardando' : `Guardado, ${fechaHora(guardado)}`}</span>
      </p>
    );
  }
  const [texto, accion, nombre] = {
    error: ['No se pudo guardar el último cambio. Sigue en esta ventana.', reintentar, 'Reintentar'],
    conflicto: ['Otra ventana guardó cambios después. Lo último que hiciste aquí no se guardó.', recargar, 'Ver lo guardado'],
    'sin-guardado': ['Los cambios no se guardan en esta ventana.'],
  }[estado];
  return (
    <div className="riel__guardado riel__guardado--falla" role="alert">
      <IconSinGuardar className="icono" aria-hidden="true" />
      <div>
        <p>{texto}</p>
        {accion && <button type="button" className="boton boton--secundario" onClick={accion}><span>{nombre}</span></button>}
      </div>
    </div>
  );
}
