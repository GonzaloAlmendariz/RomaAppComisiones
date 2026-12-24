import { createContext, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { prepararTarea, tareaSiguiente, TAREAS_TUTORIAL } from '../lib/tutorial.js';
import { IconIr } from '../lib/icons.js';
import { moduloDeRuta, rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { usePractica } from '../store/PracticaContext.jsx';
import { marcarVista, ocultarAviso, tareasVistas, useTutorial } from '../store/tutorial.js';
import { vaciarBorradoresDePractica } from '../store/useBorrador.js';
import { aLaVista, crearGuia } from './Recorrido.jsx';
import { Boton } from './ui.jsx';

/** Inicia una tarea del tutorial: guiar(idTarea). Lo entrega la estructura de la app, que siempre está montada. */
export const TutorialCtx = createContext(() => {});
export const useGuiar = () => useContext(TutorialCtx);

const VOLVER = 'Para volver a tus datos, haz clic en "Salir de la práctica", arriba.';
const PLAZO = 3000;
const CADA = 200;
const espera = (ms) => new Promise((listo) => { setTimeout(listo, ms); });
const enPantalla = (paso) => moduloDeRuta(window.location.pathname)?.id === paso.modulo && !document.querySelector('.principal [aria-busy="true"]');
/** Un formulario se señala con su panel completo: solo lo señalado se puede usar, y sus botones están en el pie. */
const conMarco = (e) => e?.closest('.panel') ?? (e?.matches('form') ? e.closest('.inspector') : null) ?? e;

/** El elemento del paso, si se puede usar: en su pantalla y sin un panel encima. */
const buscar = (paso) => {
  const elemento = enPantalla(paso) ? aLaVista(paso.en) : undefined;
  const panel = document.querySelector('[aria-modal="true"]:not(.driver-popover)');
  return !panel || panel.contains(elemento) ? conMarco(elemento) : undefined;
};
const lugarDe = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); };

/** Espera a que el elemento deje de moverse, para que el resalte no quede corrido. */
async function quieto(elemento) {
  let antes = '';
  for (let i = 0; i < 20 && lugarDe(elemento) !== antes; i += 1) { antes = lugarDe(elemento); await espera(60); }
  return elemento;
}

/** Muestra el paso en pantalla: si no está a la vista, abre su dirección o pulsa el control que lo abre. */
async function abrirPaso(paso, c, navegar) {
  const limite = performance.now() + PLAZO;
  let pulsado = false;
  const visible = buscar(paso);
  if (visible) return quieto(visible);
  // Un paso que se abre con un control puede estar ya en su pantalla: entonces no hace falta navegar.
  if (!paso.pulsar || !document.querySelector(paso.pulsar)) navegar(rutaDe(paso.modulo, { periodo: c.periodo, ...paso.consulta?.(c) }));
  while (performance.now() < limite) {
    const elemento = buscar(paso);
    if (elemento) return quieto(elemento);
    const control = !pulsado && paso.pulsar && enPantalla(paso) && document.querySelector(paso.pulsar);
    if (control) { pulsado = true; control.click(); }
    await espera(40);
  }
  return null;
}

/**
 * Guía una tarea sobre la app. "Siguiente" abre lo que muestra el paso siguiente.
 * La persona también puede hacer lo que dice el paso: el tutorial avanza al ver el resultado.
 */
async function guiarTarea({ tarea, c, navegar, siguiente, onSiguiente }) {
  const { pasos } = tarea;
  let elemento;
  let actual = -1;
  let ocupado = false;
  let cerrado = false;
  let yaEstaba = false; // el paso siguiente ya se veía: verlo no dice que la persona avanzó
  let ausente = 0;
  let lugar = '';
  let vigia;

  const mostrar = async (i, sentido = 1) => {
    if (ocupado || cerrado) return;
    ocupado = true;
    let n = i;
    elemento = undefined;
    while (pasos[n] && !elemento) {
      elemento = await abrirPaso(pasos[n], c, navegar);
      if (cerrado) return;
      if (!elemento) n += sentido;
    }
    ocupado = false;
    if (n < 0) return;
    actual = n;
    ausente = 0;
    lugar = elemento ? lugarDe(elemento) : '';
    yaEstaba = Boolean(pasos[n + 1] && buscar(pasos[n + 1]));
    if (n >= pasos.length) marcarVista(tarea.id);
    if (guia.isActive()) guia.moveTo(n); else guia.drive(n);
  };

  const vigilar = () => {
    if (ocupado || actual < 0 || actual >= pasos.length) return;
    const proximo = pasos[actual + 1];
    const seVe = Boolean(proximo && buscar(proximo));
    if (seVe && !yaEstaba) { mostrar(actual + 1); return; }
    yaEstaba = seVe;
    const vigente = buscar(pasos[actual]);
    if (!vigente) {
      ausente += 1;
      if (ausente > 2) mostrar(actual + 1); // lo que se señalaba se cerró, por ejemplo al guardar
      return;
    }
    ausente = 0;
    if (vigente !== elemento) mostrar(actual);
    else if (lugarDe(vigente) !== lugar) { lugar = lugarDe(vigente); guia.refresh(); }
  };

  const alPresionar = (e) => {
    if (e.key === 'Escape' && !e.target.closest?.('input, textarea, select, .formulario')) guia.destroy();
  };

  const guia = await crearGuia({
    // Las flechas y Esc también se usan en las tablas y los formularios que se señalan.
    allowKeyboardControl: false,
    overlayClickBehavior: () => {},
    steps: [
      ...pasos.map((p, i) => ({
        element: () => elemento,
        popover: { title: p.titulo, description: p.texto, progressText: `Paso ${i + 1} de ${pasos.length}`, nextBtnText: 'Siguiente', showButtons: i ? ['previous', 'next', 'close'] : ['next', 'close'] },
      })),
      {
        popover: {
          title: `Ya viste "${tarea.titulo}"`,
          description: siguiente ? `Puedes repetirla cuando quieras desde Tutorial, en la barra lateral. La que sigue es "${siguiente.titulo}". ${VOLVER}`
            : `Con esta ya viste todas las tareas. Puedes repetirlas cuando quieras desde Tutorial, en la barra lateral. ${VOLVER}`,
          popoverClass: 'recorrido recorrido--fin',
          showButtons: siguiente ? ['previous', 'next', 'close'] : ['next', 'close'],
          prevBtnText: 'Terminar', doneBtnText: siguiente ? 'Ver la siguiente' : 'Terminar',
        },
      },
    ],
    onPopoverRender: ({ wrapper, progress }) => {
      if (actual >= pasos.length) { progress.remove(); return; }
      const nombre = Object.assign(document.createElement('p'), { className: 'recorrido__tarea', textContent: tarea.titulo });
      wrapper.prepend(nombre);
    },
    onNextClick: () => {
      if (actual < pasos.length) { mostrar(actual + 1); return; }
      guia.destroy();
      if (siguiente) onSiguiente(siguiente.id);
    },
    onPrevClick: () => { if (actual < pasos.length) mostrar(actual - 1, -1); else guia.destroy(); },
    onDestroyed: () => {
      cerrado = true;
      clearInterval(vigia);
      document.removeEventListener('keydown', alPresionar);
      // Si quedó un panel abierto, el teclado sigue ahí.
      queueMicrotask(() => document.querySelector('.panel')?.focus({ preventScroll: true }));
    },
  });
  document.addEventListener('keydown', alPresionar);
  vigia = setInterval(vigilar, CADA);
  await mostrar(0);
  return guia;
}

/**
 * Función que inicia una tarea sobre el mes de práctica. Fuera de la práctica, primero entra: la app se
 * monta con el mes inventado y la tarea empieza ahí. Se usa una sola vez, en la estructura de la app.
 */
export function useGuiaTareas() {
  const navegar = useNavigate();
  const practica = usePractica();
  const { datos, mutate, cerrarAviso } = useDatos();
  const { idPeriodo } = usePeriodo();
  const vigente = useRef(null);
  vigente.current = { navegar, practica, datos, mutate, cerrarAviso, idPeriodo };
  const abierta = useRef(null);
  const guiar = useRef(null);
  guiar.current ??= async (id) => {
    const tarea = TAREAS_TUTORIAL.find((t) => t.id === id);
    const v = vigente.current;
    if (!tarea) return;
    if (!v.practica.activa) { v.practica.entrar(id); return; }
    const { c, nuevos } = prepararTarea(tarea, v.datos, v.idPeriodo);
    if (nuevos) { vaciarBorradoresDePractica(); v.mutate(() => nuevos, { completar: false }); v.cerrarAviso(); }
    const [primero] = tarea.pasos;
    if (nuevos || c.periodo !== v.idPeriodo) v.navegar(rutaDe(primero.modulo, { periodo: c.periodo, ...primero.consulta?.(c) }));
    abierta.current = await guiarTarea({ tarea, c, navegar: (ruta) => vigente.current.navegar(ruta), siguiente: tareaSiguiente(tareasVistas(), id), onSiguiente: (otra) => guiar.current(otra) });
  };

  const primera = useRef(practica.tarea);
  useEffect(() => {
    if (primera.current) guiar.current(primera.current);
    primera.current = null;
    return () => abierta.current?.destroy();
  }, []);
  return guiar.current;
}

/** Aviso del Inicio: cuántas tareas del tutorial faltan ver y cuál sigue. Desaparece al verlas todas. */
export function AvisoTutorial({ onVerTodas }) {
  const { vistas, oculto } = useTutorial();
  const guiar = useGuiar();
  const siguiente = tareaSiguiente(vistas);
  if (oculto || !siguiente) return null;
  const cuantas = TAREAS_TUTORIAL.filter((t) => vistas.includes(t.id)).length;
  return (
    <section className="tarjeta aviso-tutorial" aria-label="Tutorial">
      <div className="aviso-tutorial__texto">
        <h2 className="region__titulo">Cómo hacer aquí cada tarea</h2>
        <p className="nota">{cuantas ? `Viste ${cuantas} de ${TAREAS_TUTORIAL.length} tareas del tutorial. ` : ''}Practica paso a paso con un mes inventado. Tus datos no cambian.</p>
      </div>
      <div className="aviso-tutorial__acciones">
        <Boton variante="fantasma" onClick={ocultarAviso}>Ocultar</Boton>
        <Boton onClick={onVerTodas}>Ver todas las tareas</Boton>
        <Boton variante="primario" icono={IconIr} onClick={() => guiar(siguiente.id)}>{siguiente.titulo}</Boton>
      </div>
    </section>
  );
}
