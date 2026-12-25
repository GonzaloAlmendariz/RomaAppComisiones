import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { cambiosDe, claveBorrador, crearBorradores } from './borradores.js';
import { borradores as guardados } from './borradoresEquipo.js';
import { useDatos } from './DatosContext.jsx';

// Los de la práctica no se escriben en el equipo ni van en las copias.
let dePractica = crearBorradores(null);
export const vaciarBorradoresDePractica = () => { dePractica = crearBorradores(null); };
const borradoresDe = (datos) => (datos.practica ? dePractica : guardados);

/** Lo que se puede dejar escrito en una venta. */
export const TIPOS_DE_VENTA = ['pregunta', 'respuesta', 'correccion'];

/**
 * Formulario cuyo contenido queda como borrador hasta guardarlo o descartarlo.
 * Solo se conservan los campos que cambiaron: los demás toman siempre el valor vigente.
 * @param lugar       { tipo, periodo, id }
 * @param inicial     { campo: texto } vigente
 * @param recuperado  lo escrito que devuelve «Deshacer»; vale sobre el borrador
 * @param activo      false mientras el formulario está cerrado o no se puede editar
 * @param secundarios campos que por sí solos no hacen un borrador
 * @returns { b, setB, hayBorrador, desde, persiste, terminar, descartar }
 *   desde      fecha del borrador que se recuperó al abrir, o null
 *   terminar   se llama al guardar: quita el borrador
 *   descartar  pide confirmación, vuelve a lo vigente y dice si se descartó
 */
export function useBorrador(lugar, inicial, { recuperado, activo = true, secundarios = [] } = {}) {
  const { datos } = useDatos();
  const borradores = borradoresDe(datos);
  const clave = claveBorrador({ demo: datos.demo, ...lugar });
  const abrir = () => {
    const previo = activo && !recuperado ? borradores.leer(clave) : undefined;
    return { de: activo ? clave : null, fecha: previo?.fecha ?? null, b: { ...inicial, ...(recuperado ?? previo?.valor) } };
  };
  const [abierto, setAbierto] = useState(abrir);
  const terminado = useRef(false);
  // Un panel que se cierra sigue montado: al abrirlo de nuevo, o en otro periodo, parte de lo vigente y su borrador.
  let actual = abierto;
  if (activo && abierto.de !== clave) { actual = abrir(); setAbierto(actual); } else if (!activo && abierto.de) { actual = { ...abierto, de: null }; setAbierto(actual); }
  const { b } = actual;
  const cambios = cambiosDe(b, inicial);
  const vale = Boolean(cambios) && Object.keys(cambios).some((c) => !secundarios.includes(c));
  const texto = vale ? JSON.stringify(cambios) : '';

  useEffect(() => { terminado.current = false; }, [clave, activo]);
  useEffect(() => {
    // Después de guardar, lo escrito puede diferir en formato de lo vigente y no es un borrador.
    if (!activo || terminado.current) return;
    if (texto) borradores.guardar(clave, JSON.parse(texto)); else borradores.quitar(clave);
  }, [activo, borradores, clave, texto]);

  const terminar = () => { terminado.current = true; borradores.quitar(clave); };
  return {
    b, hayBorrador: activo && vale, desde: vale ? actual.fecha : null, persiste: datos.practica || borradores.persiste(), terminar,
    setB: (v) => { terminado.current = false; setAbierto((x) => ({ ...x, b: typeof v === 'function' ? v(x.b) : v })); },
    descartar() {
      if (!window.confirm('¿Descartar el borrador? Lo escrito se borra.')) return false;
      terminar();
      setAbierto((x) => ({ ...x, fecha: null, b: inicial }));
      return true;
    },
  };
}

/** Si un formulario tiene un borrador, sin abrirlo. */
export const tieneBorrador = (datos, lugar) => Boolean(borradoresDe(datos).leer(claveBorrador({ demo: datos.demo, ...lugar })));

/**
 * Textos sin guardar de una tabla: { celda: texto }. Se guardan celda por celda, así que solo queda aquí
 * lo que no se entendió o lo que se escribía al cerrar la app.
 */
export function useTextosSinGuardar(lugar) {
  const { datos } = useDatos();
  const borradores = borradoresDe(datos);
  const clave = claveBorrador({ demo: datos.demo, ...lugar });
  const [textos, setTextos] = useState(() => borradores.leer(clave)?.valor ?? {});
  useEffect(() => {
    if (Object.keys(textos).length) borradores.guardar(clave, textos); else borradores.quitar(clave);
  }, [borradores, clave, textos]);
  return [textos, setTextos];
}

/** Ventas del periodo con algo escrito y sin guardar: Map de id a { pregunta?, respuesta?, correccion? }. */
export function useBorradoresDeVentas(periodo) {
  const { datos } = useDatos();
  const borradores = borradoresDe(datos);
  const todos = useSyncExternalStore(borradores.suscribir, borradores.todos);
  return useMemo(() => (periodo.estado === 'cerrado' ? new Map() : borradores.porVenta({ demo: datos.demo, periodo: periodo.id, tipos: TIPOS_DE_VENTA })), [borradores, todos, datos.demo, periodo.id, periodo.estado]);
}

/** Todo lo escrito y sin guardar, en cualquier pantalla: [{ tipo, periodo, id, fecha }]. */
export function useBorradoresEscritos() {
  const { datos } = useDatos();
  const borradores = borradoresDe(datos);
  const todos = useSyncExternalStore(borradores.suscribir, borradores.todos);
  return useMemo(() => borradores.lista({ demo: datos.demo }), [borradores, todos, datos.demo]);
}

export function useQuitarBorrador() {
  const { datos } = useDatos();
  const borradores = borradoresDe(datos);
  return (lugar) => borradores.quitar(claveBorrador({ demo: datos.demo, ...lugar }));
}
