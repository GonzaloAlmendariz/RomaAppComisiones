import { lazy, Suspense, useState } from 'react';
import { fechaHora } from '../lib/formato.js';
import { IconAlDia, IconGuardando, IconSinGuardar } from '../lib/icons.js';
import { useDatos, useEnLinea, useGuardado } from '../store/DatosContext.jsx';

const Conflicto = import.meta.env.MODE === 'web' ? lazy(() => import('../nube/Conflicto.jsx')) : null;

function Falla({ texto, accion, nombre }) {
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

function Linea({ icono: Icono, children }) {
  return <p className="riel__guardado" role="status"><Icono className="icono" aria-hidden="true" /><span>{children}</span></p>;
}

/** Estado del guardado en la barra lateral. «Guardado» aparece solo cuando la escritura terminó. */
export function EstadoGuardado() {
  const { datos } = useDatos();
  const { estado, guardado, reintentar, recargar } = useGuardado();
  const enLinea = useEnLinea();
  const [eligiendo, setEligiendo] = useState(false);

  if (estado !== 'guardado' && estado !== 'guardando') {
    const [texto, accion, nombre] = {
      error: ['No se pudo guardar el último cambio. Sigue en esta ventana.', reintentar, 'Reintentar'],
      conflicto: ['Otra ventana guardó cambios después. Lo último que hiciste aquí no se guardó.', recargar, 'Ver lo guardado'],
      'sin-guardado': ['Los cambios no se guardan en esta ventana.'],
    }[estado];
    return <Falla texto={texto} accion={accion} nombre={nombre} />;
  }
  if (enLinea?.estado === 'conflicto') {
    return (
      <>
        <Falla texto="La otra laptop guardó cambios distintos. Los de aquí están guardados en esta laptop y no se han enviado." accion={() => setEligiendo(true)} nombre="Comparar versiones" />
        <Suspense fallback={null}><Conflicto abierto={eligiendo} onCerrar={() => setEligiendo(false)} /></Suspense>
      </>
    );
  }
  if (enLinea?.estado === 'sin-sesion') {
    return <Falla texto="La sesión venció. Los cambios están guardados en esta laptop y se envían al ingresar." accion={() => window.location.reload()} nombre="Ingresar" />;
  }
  // Sin cambios propios todavía no hay nada que guardar.
  if ((datos.demo || enLinea) && estado === 'guardado' && !guardado) return null;
  if (enLinea?.estado === 'pendiente' && enLinea.sinConexion) return <Linea icono={IconSinGuardar}>Sin conexión. Guardado en esta laptop, pendiente de envío</Linea>;
  if (estado === 'guardando' || (enLinea && enLinea.estado !== 'enviado')) return <Linea icono={IconGuardando}>Guardando</Linea>;
  return <Linea icono={IconAlDia}>{enLinea ? `Guardado en línea, ${fechaHora(guardado)}` : `Guardado, ${fechaHora(guardado)}`}</Linea>;
}
