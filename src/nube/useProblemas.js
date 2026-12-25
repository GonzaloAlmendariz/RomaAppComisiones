import { useCallback, useEffect, useState } from 'react';
import { useEnLinea } from '../store/DatosContext.jsx';

const CAMBIO = 'romaapp:problemas';
const CADA = 60000;

/** Avisa a las demás partes de la pantalla que se envió o se resolvió un problema. */
export const avisarProblemas = () => window.dispatchEvent(new Event(CAMBIO));

/** Problemas reportados: { lista, sinConexion, falla }. lista es null hasta la primera respuesta. */
export function useProblemas(activo = true) {
  const { problemas } = useEnLinea();
  const [estado, setEstado] = useState({ lista: null, sinConexion: false, falla: false });
  const traer = useCallback(() => problemas().then((r) => setEstado({ ...r, falla: false }), (e) => { console.error(e); setEstado((x) => ({ ...x, falla: true })); }), [problemas]);
  useEffect(() => {
    if (!activo) return undefined;
    traer();
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') traer(); }, CADA);
    window.addEventListener(CAMBIO, traer);
    return () => { clearInterval(reloj); window.removeEventListener(CAMBIO, traer); };
  }, [activo, traer]);
  return estado;
}
