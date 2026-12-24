import { useEffect, useRef, useState } from 'react';
import { IconBuscar } from '../lib/icons.js';

/** Espera después de la última tecla: la respuesta no cambia mientras se escribe. */
const PAUSA = 400;

/**
 * La persona escribe qué quiere hacer, con sus palabras. onPregunta recibe el texto al hacer una pausa y
 * con Enter. Con soloEnter, únicamente con Enter.
 */
export function PreguntaGuia({ valor = '', onPregunta, soloEnter = false, titulo }) {
  const [texto, setTexto] = useState(valor);
  const enviado = useRef(valor);
  const accion = useRef(onPregunta);
  accion.current = onPregunta;
  // Si el texto cambia desde fuera, por ejemplo con "Atrás", el campo lo sigue.
  useEffect(() => { if (valor !== enviado.current) { enviado.current = valor; setTexto(valor); } }, [valor]);
  const enviar = (t) => { if (t.trim() === enviado.current.trim()) return; enviado.current = t; accion.current(t); };
  useEffect(() => {
    if (soloEnter) return undefined;
    const espera = setTimeout(() => enviar(texto), texto ? PAUSA : 0);
    return () => clearTimeout(espera);
  }, [texto, soloEnter]);

  return (
    <form className="pregunta-guia" role="search" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
      <label className="pregunta-guia__campo">
        <span className="pregunta-guia__titulo">{titulo}</span>
        <span className="filtro filtro--busqueda pregunta-guia__caja">
          <IconBuscar className="icono" aria-hidden="true" />
          <input type="search" maxLength={120} autoComplete="off" placeholder="Por ejemplo, me equivoqué en un precio"
            value={texto} onChange={(e) => setTexto(e.target.value)} />
        </span>
      </label>
    </form>
  );
}
