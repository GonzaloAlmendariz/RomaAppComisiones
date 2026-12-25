import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { carpetaDePeriodo, CARPETA_CARGADOS, limpiarNombre } from '../domain/archivos.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { datosDemoPorPartes } from '../domain/demo.js';
import { avisoDeCopia } from '../domain/copia.js';
import { migrarDatos } from '../domain/listasPrecios.js';
import { hoyIso, periodoDeFecha } from '../domain/periodo.js';
import { completarRegistros } from '../domain/historial.js';
import { compararEfecto, efectoEnPagos } from '../domain/registro.js';
import { crearAlmacenNavegador, DatosIlegibles } from './almacen.js';
import { borradores } from './borradoresEquipo.js';
import { crearCopias, crearMemoriaCopias } from './copias.js';
import { crearGuardado } from './guardado.js';
import { empezarConDatosPropios } from './mutators.js';
import { usePerfil } from './PerfilContext.jsx';

// Los datos se guardan en este navegador con cada cambio (almacen.js). Mientras no haya nada
// guardado se muestran los de demostración. Un servidor reemplazará el almacén sin cambiar
// esta interfaz: { datos, mutate }.

export const DatosCtx = createContext(null);

/**
 * Carga inicial: se llama antes de montar la app. Devuelve los datos y su guardado automático.
 * Si el navegador no permite guardar, la app funciona y lo dice. Si hay datos guardados y no se
 * pueden usar, devuelve { falla, restaurar }: mostrar los de demostración en su lugar podría terminar
 * reemplazándolos.
 */
export async function abrirDatos({ almacen: deLaCuenta = null, enLinea = null } = {}) {
  const volumen = new URLSearchParams(window.location.search).get('volumen') === 'real' ? 'real' : 'normal';
  let almacen = null;
  let leido = null;
  let datos = null;
  // El volumen de prueba no se guarda ni toca lo guardado.
  if (volumen === 'normal' && typeof indexedDB !== 'undefined') {
    almacen = deLaCuenta ?? await crearAlmacenNavegador();
    try {
      leido = await almacen.leer();
      datos = leido && migrarDatos(leido.datos);
    } catch (e) {
      console.error(e);
      const falla = e instanceof DatosIlegibles ? e.motivo : e instanceof TypeError ? 'danado' : 'acceso';
      return { falla, restaurar: almacen.restaurar };
    }
  }
  // En la web no hay datos de demostración: se empieza vacío y los datos de ejemplo quedan en la práctica de la guía.
  const deMuestra = Boolean(enLinea && datos?.demo);
  if (enLinea && volumen === 'normal' && (!datos || deMuestra)) datos = empezarConDatosPropios(periodoDeFecha(hoyIso()).id)();
  const oyentes = new Set();
  const guardado = crearGuardado(almacen, leido ?? {}, () => oyentes.forEach((f) => f()));
  // Los que hubiera dejado una versión anterior se reemplazan también en línea.
  if (deMuestra && !enLinea.soloLectura) guardado.guardar(datos);
  // Sin memoria para las copias la app funciona igual: queda la copia descargada.
  const memoria = almacen ? await crearMemoriaCopias().catch(() => null) : null;
  return {
    memoria,
    enLinea,
    restaurar: almacen?.restaurar,
    datos: datos ?? await datosDemoPorPartes(undefined, { volumen }),
    guardado: {
      ...guardado,
      suscribir: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
      alCambiarFuera: (f) => almacen?.alCambiar(f) ?? (() => {}),
    },
  };
}

/** Los datos en pantalla y sus cambios, con «Deshacer». alCambiar(datos) recibe cada cambio. */
export function useCambios(inicial, alCambiar) {
  const { perfil } = usePerfil();
  const [datos, setDatos] = useState(inicial);
  const actual = useRef(datos);
  const [aviso, setAviso] = useState(null);

  const poner = useCallback((nuevos) => {
    actual.current = nuevos;
    setDatos(nuevos);
    alCambiar?.(nuevos);
  }, [alCambiar]);

  // Se calcula fuera del actualizador de estado para que StrictMode no lo duplique.
  // «volver» ({ url, borrador }) dice a dónde regresa «Deshacer» y qué se había escrito ahí.
  // «pagos» ({ periodo, calculo, vendedor? }) agrega al aviso y al historial cuánto cambió lo que se paga.
  // «completar: false» deja los registros del historial como vienen, por ejemplo al restaurar una copia.
  const mutate = useCallback((fn, { mensaje, volver, pagos, completar = true } = {}) => {
    const anterior = actual.current;
    const nuevos = fn(anterior);
    const cambio = pagos && compararEfecto(anterior, pagos.periodo.id, pagos.calculo, () => nuevos);
    const efecto = cambio && efectoEnPagos(cambio, { vendedor: pagos.vendedor, nombreTotal: nombreTotal(pagos.periodo) });
    poner(!completar ? nuevos : completarRegistros(anterior, nuevos, {
      persona: perfil.nombre, idPeriodo: pagos?.periodo.id, efecto, vendedor: pagos?.vendedor?.codigo,
      lineasAntes: pagos && new Map(pagos.calculo.lineas.map((l) => [l.id, l])), lineasAhora: cambio?.lineas, vendedores: cambio?.vendedores,
    }));
    if (mensaje) setAviso({ id: Date.now(), mensaje, efecto, anterior, volver });
  }, [poner, perfil.nombre]);

  const deshacer = useCallback(() => {
    if (aviso) poner(aviso.anterior);
    setAviso(null);
  }, [aviso, poner]);

  const cerrarAviso = useCallback(() => setAviso(null), []);

  /** Pone otros datos en pantalla sin tratarlos como un cambio de la persona. */
  const reemplazar = useCallback((nuevos) => { actual.current = nuevos; setDatos(nuevos); setAviso(null); }, []);

  /** Agrega una frase al aviso que está a la vista, sin quitarle «Deshacer». */
  const ampliarAviso = useCallback((texto) => setAviso((a) => a && { ...a, mensaje: `${a.mensaje} ${texto}` }), []);

  return { datos, actual, mutate, aviso, deshacer, cerrarAviso, ampliarAviso, reemplazar };
}

export function DatosProvider({ inicial, children }) {
  const { guardado, enLinea } = inicial;
  const { datos, actual, mutate, aviso, deshacer, cerrarAviso, ampliarAviso, reemplazar } = useCambios(inicial.datos, guardado.guardar);
  const { perfil } = usePerfil();
  const quien = useRef(perfil);
  quien.current = perfil;
  const [copias] = useState(() => crearCopias({
    memoria: inicial.memoria ?? { leer: async () => null, guardar: async () => {} },
    // En la versión web las copias quedan en línea y no se pide una carpeta.
    elegirCarpeta: !enLinea && inicial.memoria && window.showDirectoryPicker ? () => window.showDirectoryPicker({ id: 'copias', mode: 'readwrite', startIn: 'documents' }) : null,
    // Solo lo que ya está guardado: con una escritura pendiente se copia después.
    leerDatos: () => (actual.current.demo || !guardado.estado().guardado ? null : {
      datos: actual.current, revision: guardado.revision(),
      extras: { borradores: borradores.propios(), perfil: { nombre: quien.current.nombre, cargo: quien.current.cargo } },
    }),
  }));

  /** Trae lo último que se guardó, por ejemplo desde otra ventana. */
  const recargar = useCallback(async () => {
    const nuevos = await guardado.recargar();
    if (!nuevos) return;
    reemplazar(migrarDatos(nuevos));
  }, [guardado, reemplazar]);

  useEffect(() => guardado.alCambiarFuera((revision) => {
    // Si lo que llegó es de una versión más reciente de la app, al volver a cargar se abre esa versión.
    if (!guardado.hayPendientes() && revision > guardado.revision()) recargar().catch(() => window.location.reload());
  }), [guardado, recargar]);

  // Copia automática: al abrir, después de cada guardado y al dejar la ventana.
  useEffect(() => {
    copias.iniciar().catch((e) => console.error(e));
    const cancelar = guardado.suscribir(() => { if (guardado.estado().estado === 'guardado') copias.avisarCambio(); });
    const sinBorradores = borradores.suscribir(() => copias.avisarCambio());
    const alOcultar = () => { if (document.visibilityState === 'hidden') copias.apurar(); };
    document.addEventListener('visibilitychange', alOcultar);
    // La app de escritorio espera esta copia antes de cerrar la ventana (escritorio/principal.cjs).
    window.alCerrarVentana = () => copias.apurar();
    return () => { cancelar(); sinBorradores(); delete window.alCerrarVentana; document.removeEventListener('visibilitychange', alOcultar); };
  }, [copias, guardado]);

  useEffect(() => { copias.avisarCambio(); }, [copias, perfil.nombre, perfil.cargo]);

  // Pide al navegador que no borre los datos propios si le falta espacio.
  const propios = !datos.demo;
  useEffect(() => { if (propios) navigator.storage?.persist?.().catch(() => {}); }, [propios]);

  // Cerrar la ventana con cambios sin escribir pide confirmación.
  useEffect(() => {
    const alSalir = (e) => { if (guardado.hayPendientes() || enLinea?.hayPendientes()) e.preventDefault(); };
    window.addEventListener('beforeunload', alSalir);
    return () => window.removeEventListener('beforeunload', alSalir);
  }, [guardado, enLinea]);

  const valor = useMemo(() => ({ datos, mutate, aviso, deshacer, cerrarAviso, ampliarAviso, recargar, guardado, copias, enLinea }),
    [datos, mutate, aviso, deshacer, cerrarAviso, ampliarAviso, recargar, guardado, copias, enLinea]);
  return <DatosCtx.Provider value={valor}>{children}</DatosCtx.Provider>;
}

/** Estado del guardado: { estado, guardado (fecha ISO o null), reintentar, recargar }. */
export function useGuardado() {
  const { guardado, recargar } = useDatos();
  const e = useSyncExternalStore(guardado.suscribir, guardado.estado);
  return { ...e, reintentar: guardado.reintentar, recargar };
}

const SIN_LINEA = Object.freeze({ estado: () => null, suscribir: () => () => {} });
/** En la web, anota una falla que la app sí explicó en pantalla, como un Excel que no se pudo leer. Sin nombres ni montos. */
export function useAnotarFalla(mensaje) {
  const anotar = useDatos().enLinea?.anotarFalla;
  useEffect(() => { if (mensaje) anotar?.(mensaje); }, [mensaje, anotar]);
}

/** Versión web: { estado, enviado, sinConexion, ...acciones }. En la app instalada devuelve null. */
export function useEnLinea() {
  const { enLinea } = useDatos();
  const { estado, suscribir } = enLinea ?? SIN_LINEA;
  const e = useSyncExternalStore(suscribir, estado);
  return enLinea && { ...enLinea, ...e };
}

/** Copia automática: { estado, carpeta, ultima, disponible, copias (acciones), aviso (avisoDeCopia) }. */
export function useCopias() {
  const { datos, copias, guardado, enLinea } = useDatos();
  const e = useSyncExternalStore(copias.suscribir, copias.estado);
  useSyncExternalStore(guardado.suscribir, guardado.estado);
  return { ...e, copias, aviso: enLinea ? null : avisoDeCopia({ datos, copia: e, revision: guardado.revision() }) };
}

/**
 * Conserva el Excel que se acaba de cargar, o varios, en la carpeta de cada periodo que cambió. Va en la misma pulsación que lo carga.
 * La carga no depende de esto: si falla, solo se dice.
 */
export function useConservarExcel() {
  const { datos, copias, ampliarAviso } = useDatos();
  return async (periodos, elegidos) => {
    const archivos = [elegidos].flat().filter(Boolean);
    if (datos.demo || !archivos.length || !copias.estado().carpeta) return;
    try {
      if (!await copias.pedirPermiso()) throw new Error('Sin permiso para la carpeta');
      // Todas se piden a la vez para que el cierre de la app las espere.
      await Promise.all(archivos.flatMap((archivo) => {
        const nombre = limpiarNombre(archivo.name);
        return periodos.map((p) => copias.guardarArchivo([carpetaDePeriodo(p), CARPETA_CARGADOS], `${hoyIso()} ${nombre}`, archivo, { unico: nombre }));
      }));
    } catch (e) {
      console.error(e);
      ampliarAviso(`No se ${archivos.length > 1 ? 'pudieron guardar los Excel' : 'pudo guardar el Excel'} en la carpeta ${copias.estado().carpeta}. Conserva ${archivos.length > 1 ? 'los originales' : 'el original'}.`);
    }
  };
}

export function useDatos() {
  const v = useContext(DatosCtx);
  if (!v) throw new Error('useDatos fuera de DatosProvider');
  return v;
}

/** Periodo activo según ?periodo=AAAA-MM (por defecto el más reciente) y su cálculo. */
export function usePeriodo() {
  const { datos } = useDatos();
  const [params] = useSearchParams();
  const pedido = params.get('periodo');
  const periodo = datos.periodos.find((p) => p.id === pedido) ?? datos.periodos.at(-1);
  const calculo = useMemo(() => (periodo ? calcularPeriodo(datos, periodo) : null), [datos, periodo]);
  return { periodo, calculo, idPeriodo: periodo?.id };
}

/**
 * Efecto en el periodo de un cambio que todavía no se guarda (compararEfecto), o null si no hay cambio.
 * «clave» resume lo escrito: se recalcula cuando cambia, sin frenar el teclado.
 */
export function useEfecto(calculo, idPeriodo, cambio, clave) {
  const { datos } = useDatos();
  const vigente = useDeferredValue(cambio ? clave : null);
  // «cambio» se rehace en cada render, así que no es dependencia: «vigente» dice si es otro.
  return useMemo(() => (vigente !== null && cambio ? compararEfecto(datos, idPeriodo, calculo, cambio) : null), [datos, idPeriodo, calculo, vigente]);
}
