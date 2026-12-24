import { contextoTutorial, GRUPOS_TUTORIAL, pasosDe, tareaSiguiente, TAREAS_TUTORIAL } from '../lib/tutorial.js';
import { plural } from '../lib/formato.js';
import { IconAlDia, IconIr } from '../lib/icons.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { useTutorial } from '../store/tutorial.js';
import { useGuiar } from '../ui/Tutorial.jsx';
import { Boton, PageHeader, Region } from '../ui/ui.jsx';
import { Medidor } from '../ui/viz.jsx';

/** Todas las tareas del trabajo, agrupadas por el momento en que se hacen. Cada una se ve paso a paso en la app. */
export default function Tutorial() {
  const { datos } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const { vistas } = useTutorial();
  const guiar = useGuiar();
  const c = contextoTutorial({ datos, periodo, calculo });
  const siguiente = tareaSiguiente(vistas, c);
  const cuantas = TAREAS_TUTORIAL.filter((t) => vistas.includes(t.id)).length;

  return (
    <div className="pagina pagina--documento">
      <PageHeader antetitulo="Cómo hacer aquí cada tarea" titulo="Tutorial"
        acciones={siguiente && <Boton variante="primario" onClick={() => guiar(siguiente.id)}>{cuantas ? 'Continuar' : 'Empezar'}</Boton>} />
      <section className="tarjeta tutorial__avance" aria-label="Avance del tutorial">
        <p><strong>{cuantas} de {TAREAS_TUTORIAL.length} tareas vistas</strong></p>
        <Medidor fraccion={cuantas / TAREAS_TUTORIAL.length} etiqueta="Avance del tutorial" />
        <p className="nota">El tutorial señala dónde se hace cada cosa. {c.demo
          ? 'Los datos actuales son de demostración, así que puedes practicar todo lo que quieras.'
          : 'Avanzar con "Siguiente" no cambia tus datos. Solo cambian si tú guardas algo.'}</p>
      </section>
      {GRUPOS_TUTORIAL.map((g) => (
        <Region key={g.id} titulo={g.nombre}>
          <ul className="tareas tutorial__tareas">
            {TAREAS_TUTORIAL.filter((t) => t.grupo === g.id).map((t) => {
              const motivo = t.requiere?.(c);
              const vista = vistas.includes(t.id);
              return (
                <li key={t.id}>
                  <button type="button" className="tarea__boton" disabled={Boolean(motivo)} aria-describedby={motivo ? `motivo-${t.id}` : undefined} onClick={() => guiar(t.id)}>
                    <span className="tarea__icono" aria-hidden="true">{vista ? <IconAlDia className="icono" /> : <span className="tutorial__numero">{TAREAS_TUTORIAL.indexOf(t) + 1}</span>}</span>
                    <span className="tarea__texto">
                      <strong>{t.titulo}</strong>
                      <span className="nota" id={motivo ? `motivo-${t.id}` : undefined}>{motivo ?? t.resumen}</span>
                    </span>
                    <span className="tutorial__pasos">{vista ? 'Vista' : plural(pasosDe(t, c).length, 'paso', 'pasos')}</span>
                    <IconIr className="icono tarea__flecha" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Region>
      ))}
    </div>
  );
}
