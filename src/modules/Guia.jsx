import { Link, useNavigate } from 'react-router-dom';
import { entender, preguntaQueSigue, segunLoQueHace } from '../lib/buscarGuia.js';
import { contextoTarea, GRUPOS_GUIA, TAREAS_GUIA } from '../lib/guia.js';
import { useConsulta } from '../lib/consulta.js';
import { plural } from '../lib/formato.js';
import { IconDesplegar, IconInfo, IconVolver } from '../lib/icons.js';
import { moduloDeRuta, MODULOS, rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { anotarPregunta, borrarAnotadas, useAnotadas } from '../store/guia.js';
import { usePractica } from '../store/PracticaContext.jsx';
import { useGuiar } from '../ui/Guia.jsx';
import { PreguntaGuia } from '../ui/PreguntaGuia.jsx';
import { Boton, Chip, PageHeader, Region } from '../ui/ui.jsx';
import { BotonCopiar } from './apoyoRevision.jsx';

const tareaDe = (id) => TAREAS_GUIA.find((t) => t.id === id);

function Pasos({ tarea, id, falta, desde }) {
  const { idPeriodo } = usePeriodo();
  const { activa: enPractica } = usePractica();
  const { practicar, mostrar } = useGuiar();
  const navegar = useNavigate();
  const pantalla = MODULOS.find((m) => m.id === tarea.pasos[0].modulo);
  return (
    <div id={id} className="guia__detalle">
      <ol className="guia__pasos">
        {tarea.pasos.map((p) => <li key={p.titulo}><strong>{p.titulo}</strong><p>{p.texto}</p></li>)}
      </ol>
      {falta && !enPractica && <p className="guia__falta"><IconInfo className="icono" aria-hidden="true" /><span>{falta}</span></p>}
      <div className="guia__acciones">
        {!enPractica && (falta
          ? <Boton onClick={() => navegar(rutaDe(pantalla.id, { periodo: idPeriodo }))}>Ir a {pantalla.nombre}</Boton>
          : <Boton variante="primario" onClick={() => mostrar(tarea.id, desde)}>Mostrar en la app</Boton>)}
        {!tarea.sinPractica && <Boton variante={enPractica ? 'primario' : 'fantasma'} onClick={() => practicar(tarea.id)}>Practicar con datos inventados</Boton>}
      </div>
    </div>
  );
}

function Tarea({ tarea, abierta, onAbrir, motivo, probable, ...resto }) {
  const id = `pasos-${tarea.id}`;
  return (
    <li className="guia__tarea">
      <h3 className="guia__titulo">
        <button type="button" className="guia__boton" aria-expanded={abierta} aria-controls={abierta ? id : undefined} onClick={onAbrir}>
          <span className="tarea__texto">
            <strong>{tarea.titulo}</strong>
            <span className="nota">{motivo ?? tarea.resumen}</span>
          </span>
          {probable && <Chip tono="info">Más probable</Chip>}
          <IconDesplegar className="icono guia__flecha" aria-hidden="true" />
        </button>
      </h3>
      {abierta && <Pasos tarea={tarea} id={id} {...resto} />}
    </li>
  );
}

/** Lo que se entendió de la pregunta. Con una respuesta clara van los pasos. Con dudas se pregunta. */
function Respuesta({ q, respuesta: { tipo, tareas }, fila }) {
  const anotadas = useAnotadas();
  if (tipo === 'nada') {
    const anotada = anotadas.includes(q.trim());
    return (
      <Region titulo="No entendí qué quieres hacer" className="guia-respuesta">
        <p>{tareas.length ? 'Esto es lo más cercano. Si no es lo que buscas, escríbelo con otras palabras.' : 'Escríbelo con otras palabras o elige una tarea de la lista.'}</p>
        {tareas.length > 0 && <ul className="guia">{tareas.map((t) => fila.tarea(t))}</ul>}
        <div><Boton onClick={() => anotarPregunta(q)} disabled={anotada} motivo="Ya está anotado">Anotar lo que falta en la guía</Boton></div>
      </Region>
    );
  }
  if (tipo === 'clara') {
    const [principal, ...otras] = tareas;
    return (
      <>
        <Region titulo={principal.titulo} subtitulo={principal.resumen} className="guia-respuesta">{fila.pasos(principal)}</Region>
        {otras.length > 0 && <Region titulo="También puede ser"><ul className="guia">{otras.map((t) => fila.tarea(t))}</ul></Region>}
      </>
    );
  }
  return (
    <Region titulo={tareas.length > 1 ? '¿Cuál de estas quieres hacer?' : '¿Quieres hacer esto?'} className="guia-respuesta">
      <ul className="guia">{tareas.map((t, i) => fila.tarea(t, { probable: tareas.length > 1 && i === 0 }))}</ul>
    </Region>
  );
}

/** Lo que se anotó porque la guía no lo tenía. */
function Anotadas() {
  const anotadas = useAnotadas();
  if (!anotadas.length) return null;
  return (
    <Region titulo="Lo que falta en la guía" subtitulo="Cópialo y envíalo a quien mantiene la app.">
      <ul className="guia-anotadas">{anotadas.map((t) => <li key={t}>{t}</li>)}</ul>
      <div className="guia__acciones">
        <BotonCopiar texto={() => anotadas.join('\n')}>Copiar</BotonCopiar>
        <Boton variante="fantasma" onClick={borrarAnotadas}>Borrar la lista</Boton>
      </div>
    </Region>
  );
}

/**
 * Cómo se hace cada tarea en la app. La persona escribe qué quiere hacer y la guía responde. Sin pregunta,
 * van primero las tareas de lo que estaba haciendo (?desde) y después la lista completa.
 */
export default function Guia() {
  const { datos } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const [params, cambiar] = useConsulta(['tarea']);
  const q = params.get('q') ?? '';
  const abierta = params.get('tarea');
  const desde = params.get('desde') ?? '';
  const sugeridas = segunLoQueHace(desde, { datos, periodo, calculo });
  // «¿Y ahora qué?» se responde con lo pendiente del periodo, sin buscar una tarea por sus palabras.
  const loQueSigue = preguntaQueSigue(q) ? segunLoQueHace('', { datos, periodo, calculo }) : null;
  const respuesta = loQueSigue ? { tipo: 'sigue', tareas: [] } : entender(q, sugeridas.map((s) => s.id));
  const c = contextoTarea(datos, periodo);
  const origen = desde ? moduloDeRuta(desde.split('?')[0]) : null;

  const detalle = (t) => ({ falta: t.falta?.(c), desde });
  const fila = {
    pasos: (t) => <Pasos tarea={t} {...detalle(t)} />,
    tarea: (t, extra) => <Tarea key={t.id} tarea={t} abierta={abierta === t.id} onAbrir={() => cambiar({ tarea: abierta === t.id ? '' : t.id })} {...detalle(t)} {...extra} />,
  };
  const conLista = respuesta.tipo === 'todo' || respuesta.tipo === 'nada';
  // Lo que ya está arriba no se repite en la lista.
  const arriba = new Set(respuesta.tipo === 'todo' ? sugeridas.map((s) => s.id) : respuesta.tareas.map((t) => t.id));

  return (
    <div className="pagina pagina--documento">
      <PageHeader titulo="Guía de uso" antetitulo={origen ? undefined : 'Cómo se hace cada tarea en la app'}
        volver={origen && <Link className="enlace-volver" to={`${desde}${desde.includes('?') ? '&' : '?'}periodo=${periodo.id}`}><IconVolver className="icono" aria-hidden="true" /><span>{origen.nombre}</span></Link>} />
      <section className="tarjeta" aria-label="Pregunta">
        <PreguntaGuia titulo="¿Qué quieres hacer?" valor={q} onPregunta={(texto) => cambiar({ q: texto.trim(), tarea: '' })} />
      </section>
      <div className="guia-resultado" aria-live="polite">
        {loQueSigue && (
          <Region titulo="Lo que sigue en este periodo" subtitulo={loQueSigue.length ? undefined : 'No hay tareas pendientes.'}>
            {loQueSigue.length > 0 && <ul className="guia">{loQueSigue.map((s) => fila.tarea(tareaDe(s.id), { motivo: s.motivo ?? undefined }))}</ul>}
          </Region>
        )}
        {respuesta.tipo !== 'todo' && !loQueSigue && <Respuesta q={q} respuesta={respuesta} fila={fila} />}
      </div>
      {respuesta.tipo === 'todo' && sugeridas.length > 0 && (
        <Region titulo={origen ? `Para lo que haces en ${origen.nombre}` : 'Lo que sigue en este periodo'}>
          <ul className="guia">{sugeridas.map((s) => fila.tarea(tareaDe(s.id), { motivo: s.motivo ?? undefined }))}</ul>
        </Region>
      )}
      {conLista ? GRUPOS_GUIA.map((g) => {
        const tareas = TAREAS_GUIA.filter((t) => t.grupo === g.id && !arriba.has(t.id));
        return tareas.length > 0 && <Region key={g.id} titulo={g.nombre}><ul className="guia">{tareas.map((t) => fila.tarea(t))}</ul></Region>;
      }) : <div><Boton variante="fantasma" onClick={() => cambiar({ q: '', tarea: '' })}>Ver las {plural(TAREAS_GUIA.length, 'tarea', 'tareas')}</Boton></div>}
      <Anotadas />
    </div>
  );
}
