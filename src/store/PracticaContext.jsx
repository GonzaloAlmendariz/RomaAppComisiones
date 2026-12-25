import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { datosPractica } from '../domain/practica.js';
import { CambioDeDatos } from '../ui/CambioDeDatos.jsx';
import { DatosCtx, useCambios } from './DatosContext.jsx';
import { vaciarBorradoresDePractica } from './useBorrador.js';

// La práctica de la guía de uso pone un mes de ejemplo en lugar de los datos de la persona, que siguen
// abiertos y guardándose por debajo (DatosProvider). Nada de lo que se hace aquí se escribe en el
// equipo ni entra en las copias: al salir o al cerrar la app desaparece.

const CLAVE = 'romaapp:practica';
const PracticaCtx = createContext(null);

// Solo recuerda, en esta ventana, que se estaba practicando: al recargar la página no se vuelve
// sin aviso a los datos propios.
const leer = () => { try { return JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null'); } catch { return null; } };
const recordar = (v) => { try { if (v) sessionStorage.setItem(CLAVE, JSON.stringify(v)); else sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } };

const ESTADO = { estado: 'guardado', guardado: null };
const COPIA = { estado: 'sin-carpeta', carpeta: null, ultima: null, disponible: false };
const GUARDADO = { suscribir: () => () => {}, estado: () => ESTADO, revision: () => 0, hayPendientes: () => false, reintentar: () => {} };
const COPIAS = { suscribir: () => () => {}, estado: () => COPIA };

function DatosDePractica({ children }) {
  const { datos, mutate, aviso, deshacer, cerrarAviso } = useCambios(datosPractica);
  const valor = useMemo(() => ({ datos, mutate, aviso, deshacer, cerrarAviso, recargar: () => {}, guardado: GUARDADO, copias: COPIAS }), [datos, mutate, aviso, deshacer, cerrarAviso]);
  return <DatosCtx.Provider value={valor}>{children}</DatosCtx.Provider>;
}

/** Va dentro de DatosProvider. Entrar y salir vuelven a montar la app: ningún panel pasa de unos datos a otros. */
export function PracticaProvider({ children }) {
  const [sesion, setSesion] = useState(leer); // { regreso, tarea? } o null
  const [cambio, setCambio] = useState(null); // { aPractica, hacer } mientras se pasa de unos datos a otros
  const navegar = useNavigate();
  const { pathname, search } = useLocation();

  const entrar = useCallback((tarea) => {
    const nueva = { regreso: `${pathname}${search}` };
    // Si ya hay un cambio en curso, un segundo clic no lo repite.
    setCambio((actual) => actual ?? { aPractica: true, hacer: () => {
      vaciarBorradoresDePractica();
      recordar(nueva);
      navegar('/guia');
      setSesion({ ...nueva, tarea });
    } });
  }, [navegar, pathname, search]);
  const salir = useCallback(() => {
    setCambio((actual) => actual ?? { aPractica: false, hacer: () => {
      vaciarBorradoresDePractica();
      recordar(null);
      navegar(sesion?.regreso ?? '/inicio');
      setSesion(null);
    } });
  }, [navegar, sesion]);

  const activa = Boolean(sesion);
  const valor = useMemo(() => ({ activa, tarea: sesion?.tarea, entrar, salir }), [activa, sesion, entrar, salir]);
  return (
    <PracticaCtx.Provider value={valor}>
      {activa ? <DatosDePractica>{children}</DatosDePractica> : children}
      {cambio && <CambioDeDatos aPractica={cambio.aPractica} onCubierto={cambio.hacer} onFin={() => setCambio(null)} />}
    </PracticaCtx.Provider>
  );
}

/** Práctica: { activa, tarea (con la que se entró), entrar(tarea), salir() }. */
export const usePractica = () => useContext(PracticaCtx);
