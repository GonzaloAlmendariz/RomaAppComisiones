import { createContext, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { contextoTarea, prepararTarea, TAREAS_GUIA } from '../lib/guia.js';
import { moduloDeRuta, rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { usePractica } from '../store/PracticaContext.jsx';
import { vaciarBorradoresDePractica } from '../store/useBorrador.js';
import { aLaVista, crearGuia } from './Recorrido.jsx';

/**
 * Guía una tarea sobre la app: practicar(id), con el mes de ejemplo, o mostrar(id, desde), con los datos propios.
 * Lo entrega la estructura de la app, que siempre está montada.
 */
export const GuiarCtx = createContext({ practicar: () => {}, mostrar: () => {} });
export const useGuiar = () => useContext(GuiarCtx);

const PLAZO = 3000;
const CADA = 200;
const espera = (ms) => new Promise((listo) => { setTimeout(listo, ms); });
const cargando = () => Boolean(document.querySelector('.principal [aria-busy="true"]'));
const enPantalla = (paso) => moduloDeRuta(window.location.pathname)?.id === paso.modulo && !cargando();
/** Un formulario se señala con su panel completo: solo lo señalado se puede usar, y sus botones están en el pie. */
const conMarco = (e) => e?.closest('.panel') ?? (e?.matches('form') ? e.closest('.inspector') : null) ?? e;

/** El elemento del paso, si se puede usar: en su pantalla y sin un panel encima. */
const buscar = (paso) => {
  const elemento = paso.en && enPantalla(paso) ? aLaVista(paso.en) : undefined;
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

/** La venta, el vendedor o el producto abiertos en una dirección. Solo los que haya. */
function casoAbierto(url) {
  const [ruta, consulta] = String(url ?? '').split('?');
  const p = new URLSearchParams(consulta);
  const codigo = ruta.match(/^\/vendedores\/([^/]+)$/)?.[1];
  const caso = { venta: p.get('linea'), vendedor: codigo && decodeURIComponent(codigo), producto: p.get('producto') };
  return Object.fromEntries(Object.entries(caso).filter(([, v]) => v));
}

/** Muestra el paso en pantalla: si no está a la vista, abre su dirección o pulsa el control que lo abre. */
async function abrirPaso(paso, c, navegar, propios) {
  // Sobre los datos propios, un control que los cambia solo lo pulsa la persona.
  const abre = propios && paso.cambia ? null : paso.pulsar;
  const limite = performance.now() + (paso.en && !(propios && paso.cambia) ? PLAZO : 0);
  let pulsado = false;
  const visible = buscar(paso);
  if (visible) return quieto(visible);
  // Un paso que se abre con un control puede estar ya en su pantalla: entonces no hace falta navegar.
  if (!abre || !document.querySelector(abre)) navegar(rutaDe(paso.modulo, { periodo: c.periodo, ...paso.consulta?.(c) }));
  while (performance.now() < limite) {
    const elemento = buscar(paso);
    if (elemento) return quieto(elemento);
    const control = !pulsado && abre && enPantalla(paso) && document.querySelector(abre);
    if (control) { pulsado = true; control.click(); }
    await espera(40);
  }
  return null;
}

/**
 * Guía una tarea sobre la app. "Siguiente" abre lo que muestra el paso siguiente.
 * La persona también puede hacer lo que dice el paso: la práctica avanza al ver el resultado.
 */
async function guiarTarea({ tarea, c, navegar, onSalir, propios = false, desde }) {
  const { pasos } = tarea;
  let elemento;
  let elegido = propios ? casoAbierto(desde) : {}; // lo que la persona tiene abierto: los pasos siguen con eso
  let ejemplo = false; // el paso abrió un caso cualquiera, porque no había ninguno elegido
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
      if (propios) elegido = { ...elegido, ...casoAbierto(`${window.location.pathname}${window.location.search}`) };
      const usa = new Set();
      const caso = new Proxy({ ...c, ...elegido }, { get: (o, k) => { usa.add(k); return o[k]; } });
      pasos[n].consulta?.(caso);
      ejemplo = propios && !buscar(pasos[n]) && ['venta', 'vendedor', 'producto'].some((k) => usa.has(k) && !elegido[k]);
      elemento = await abrirPaso(pasos[n], caso, navegar, propios);
      if (cerrado) return;
      // Con los datos propios puede faltar lo que se señala: el paso se lee igual, sin resalte.
      if (elemento || propios || !pasos[n].en) break;
      n += sentido;
    }
    ocupado = false;
    if (n < 0) return;
    actual = n;
    ausente = 0;
    lugar = elemento ? lugarDe(elemento) : '';
    yaEstaba = Boolean(pasos[n + 1] && buscar(pasos[n + 1]));
    if (guia.isActive()) guia.moveTo(n); else guia.drive(n);
  };

  const vigilar = () => {
    // Mientras la pantalla carga no se ve nada del paso, y eso no dice que la persona lo haya hecho.
    if (ocupado || actual < 0 || actual >= pasos.length || cargando()) return;
    const proximo = pasos[actual + 1];
    const seVe = Boolean(proximo && buscar(proximo));
    if (seVe && !yaEstaba) { mostrar(actual + 1); return; }
    yaEstaba = seVe;
    const vigente = buscar(pasos[actual]);
    if (!vigente && !elemento) return; // un paso sin resalte espera a "Siguiente"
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
        popover: { title: p.titulo, description: [p.texto, !propios && p.practica].filter(Boolean).join(' '), progressText: `Paso ${i + 1} de ${pasos.length}`, nextBtnText: 'Siguiente', showButtons: i ? ['previous', 'next', 'close'] : ['next', 'close'] },
      })),
      {
        popover: {
          title: 'Eso es todo',
          description: 'Para volver a leer los pasos, abre la Guía de uso en la barra lateral.',
          popoverClass: 'recorrido recorrido--fin', showButtons: propios ? ['next', 'close'] : ['previous', 'next', 'close'],
          prevBtnText: 'Seguir practicando', doneBtnText: propios ? 'Terminar' : 'Salir de la práctica',
        },
      },
    ],
    onPopoverRender: ({ wrapper, progress }) => {
      if (actual >= pasos.length) { progress.remove(); return; }
      const nombre = Object.assign(document.createElement('p'), { className: 'recorrido__tarea', textContent: tarea.titulo });
      wrapper.prepend(nombre);
      if (ejemplo) wrapper.querySelector('.driver-popover-description').append(Object.assign(document.createElement('p'), { className: 'recorrido__ejemplo', textContent: 'Se abrió uno como ejemplo. Elige el que necesites.' }));
    },
    onNextClick: () => {
      if (actual < pasos.length) { mostrar(actual + 1); return; }
      guia.destroy();
      onSalir();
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
 * Inicia tareas sobre la app. Practicar fuera de la práctica primero entra: la app se monta con el mes
 * de ejemplo y la tarea empieza ahí. Se usa una sola vez, en la estructura de la app.
 */
export function useGuiaDeTareas() {
  const navegar = useNavigate();
  const practica = usePractica();
  const { datos, mutate, cerrarAviso } = useDatos();
  const { idPeriodo } = usePeriodo();
  const vigente = useRef(null);
  vigente.current = { navegar, practica, datos, mutate, cerrarAviso, idPeriodo };
  const abierta = useRef(null);
  const guiar = useRef(null);
  const practicar = async (id) => {
    const tarea = TAREAS_GUIA.find((t) => t.id === id);
    const v = vigente.current;
    if (!tarea) return;
    if (!v.practica.activa) { v.practica.entrar(id); return; }
    const { c, nuevos } = prepararTarea(tarea, v.datos, v.idPeriodo);
    if (nuevos) { vaciarBorradoresDePractica(); v.mutate(() => nuevos, { completar: false }); v.cerrarAviso(); }
    const [primero] = tarea.pasos;
    if (nuevos || c.periodo !== v.idPeriodo) v.navegar(rutaDe(primero.modulo, { periodo: c.periodo, ...primero.consulta?.(c) }));
    abierta.current = await guiarTarea({ tarea, c, navegar: (ruta) => vigente.current.navegar(ruta), onSalir: () => vigente.current.practica.salir() });
  };
  /** Sobre los datos propios: solo señala. Sigue con la venta, el vendedor o el producto que la persona abra. */
  const mostrar = async (id, desde) => {
    const tarea = TAREAS_GUIA.find((t) => t.id === id);
    const v = vigente.current;
    if (!tarea) return;
    const c = contextoTarea(v.datos, v.datos.periodos.find((p) => p.id === v.idPeriodo));
    abierta.current = await guiarTarea({ tarea, c, navegar: (ruta) => vigente.current.navegar(ruta), onSalir: () => {}, propios: true, desde });
  };
  guiar.current ??= { practicar, mostrar };

  const primera = useRef(practica.tarea);
  useEffect(() => {
    if (primera.current) guiar.current.practicar(primera.current);
    primera.current = null;
    return () => abierta.current?.destroy();
  }, []);
  return guiar.current;
}
