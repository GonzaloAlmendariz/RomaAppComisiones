import { useEffect, useRef, useState } from 'react';
import { IconAlDia } from '../lib/icons.js';
import { TAREAS_TUTORIAL } from '../lib/tutorial.js';
import { primerNombre } from '../domain/saludo.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { CampoTexto } from './formulario.jsx';
import { Marca } from './Marca.jsx';
import { PIEZAS } from './piezasMarca.js';
import { Boton } from './ui.jsx';

// Las del trabajo de cada periodo, en su orden. La lista completa está en la pantalla Tutorial.
const DESTACADAS = ['cargar-ventas', 'revisar-venta', 'actualizar-precios', 'cuotas-descuentos', 'comprobar-liquidacion', 'exportar-reportes']
  .map((id) => TAREAS_TUTORIAL.find((t) => t.id === id));

/**
 * Bienvenida de la primera vez: saluda, pregunta el nombre y ofrece el tutorial.
 * Se puede omitir en cualquier momento. onCerrar recibe true si se eligió el tutorial.
 */
export function Bienvenida({ onCerrar }) {
  const { perfil, guardar } = usePerfil();
  const [nombre, setNombre] = useState(perfil.nombre);
  const [paso, setPaso] = useState('nombre');
  const [salida, setSalida] = useState(null);
  const dialogo = useRef(null);
  const principal = useRef(null);

  useEffect(() => {
    const d = dialogo.current;
    d.showModal();
    d.querySelector('input').focus();
    return () => d.close();
  }, []);
  useEffect(() => { if (paso === 'tutorial') principal.current?.querySelector('.boton--primario').focus(); }, [paso]);

  // La espera corresponde a la salida. Con movimiento reducido se cierra de inmediato.
  useEffect(() => {
    if (!salida) return undefined;
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => onCerrar(salida === 'tutorial'), quieto ? 0 : 360);
    return () => clearTimeout(t);
  }, [salida, onCerrar]);

  const conservarNombre = () => { if (nombre.trim() && nombre.trim() !== perfil.nombre) guardar({ nombre }); };
  const salir = (destino) => { conservarNombre(); setSalida(destino); };
  const quien = primerNombre(nombre);

  return (
    <dialog ref={dialogo} role="dialog" aria-modal="true" aria-labelledby="bienvenida-titulo"
      className={`intro ${salida ? 'intro--saliendo' : ''}`} onCancel={(e) => { e.preventDefault(); salir('app'); }}>
      <div className="intro__piezas" aria-hidden="true">
        {[...PIEZAS, ...PIEZAS].map((d, i) => (
          <svg key={i} className="intro__pieza" viewBox="0 0 40 40"><path d={d} /></svg>
        ))}
      </div>
      <div className="intro__centro">
        <Marca className="intro__marca" animada />
        <div className="intro__tarjeta">
          {paso === 'nombre' ? (
            <form key="nombre" className="intro__paso" onSubmit={(e) => { e.preventDefault(); conservarNombre(); setPaso('tutorial'); }}>
              <h2 id="bienvenida-titulo">Te damos la bienvenida a RomaApp</h2>
              <p>Aquí se cargan las ventas, se revisan una por una y se calculan las comisiones.</p>
              <CampoTexto etiqueta="¿Cómo te llamas?" valor={nombre} onCambio={setNombre} maxLength={60} autoComplete="given-name" />
              <div className="intro__acciones">
                <Boton variante="fantasma" onClick={() => salir('app')}>Omitir</Boton>
                <Boton variante="primario" type="submit">Continuar</Boton>
              </div>
            </form>
          ) : (
            <div key="recorrido" className="intro__paso" ref={principal}>
              <h2 id="bienvenida-titulo">{quien ? `Mucho gusto, ${quien}` : 'Tutorial'}</h2>
              <p>Ya conoces el trabajo. El tutorial te muestra cómo hacer aquí cada tarea. Practicas en las mismas pantallas, con un mes inventado, sin tocar tus datos.</p>
              <ul className="intro__pantallas">
                {DESTACADAS.map((t, i) => <li key={t.id} style={{ '--i': i }}><IconAlDia className="icono" aria-hidden="true" />{t.titulo}</li>)}
              </ul>
              <div className="intro__acciones">
                <Boton variante="fantasma" onClick={() => salir('app')}>Ahora no</Boton>
                <Boton variante="primario" onClick={() => salir('tutorial')}>Empezar el tutorial</Boton>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
