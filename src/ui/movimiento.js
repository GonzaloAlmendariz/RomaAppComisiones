// Movimiento que responde a una acción (docs/decisiones.md, § 7). Usa la API de animación del navegador:
// mueve posición y opacidad, no bloquea la pantalla y no hace nada con «reducir movimiento».
import { useEffect, useLayoutEffect, useRef } from 'react';

const SALIDA = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** Lugar desde el que entra algo, por ejemplo translateY(40%). Con «reducir movimiento», su lugar final. */
export const desplazado = (desde) => (sinMovimiento() ? desde.replace(/\(.*\)/, '(0%)') : desde);
const mover = (nodo, cuadros, opciones) => { if (nodo && !sinMovimiento()) nodo.animate(cuadros, { duration: 280, easing: SALIDA, ...opciones }); };

/**
 * Lleva un elemento a la vista dentro de la caja que lo desplaza, sin mover la pantalla que la contiene.
 * scrollIntoView también desplaza los marcos que solo recortan y deja la pantalla completa fuera de lugar.
 */
export function llevarALaVista(nodo, lugar = 'start') {
  let caja = nodo?.parentElement;
  while (caja && !(/auto|scroll/.test(getComputedStyle(caja).overflowY) && caja.scrollHeight > caja.clientHeight)) caja = caja.parentElement;
  if (!caja) return;
  const [n, c] = [nodo.getBoundingClientRect(), caja.getBoundingClientRect()];
  const margen = lugar === 'center' ? Math.max(0, (c.height - n.height) / 2) : parseFloat(getComputedStyle(nodo).scrollMarginBlockStart) || 0;
  caja.scrollBy({ top: n.top - c.top - margen, behavior: sinMovimiento() ? 'auto' : 'smooth' });
}

/** Desplaza una caja lo necesario para ver desde un nodo hasta otro. Si no caben, se ve el primero. @param tapa alto fijo sobre la caja */
export function mostrarTramo(caja, desde, hasta, tapa = 0) {
  if (!caja || !desde || !hasta) return;
  const c = caja.getBoundingClientRect();
  const arriba = desde.getBoundingClientRect().top - c.top - tapa;
  const abajo = hasta.getBoundingClientRect().bottom - c.bottom;
  const top = arriba < 0 ? arriba : Math.min(arriba, Math.max(0, abajo));
  if (top) caja.scrollBy({ top, behavior: sinMovimiento() ? 'auto' : 'smooth' });
}

const PULSABLES = '.boton, .acceso, .tarea__boton, .kpi--enlace, .barras__fila--accion, .filtro-lista__boton, .filtro-lista__opcion, .filtro-segmentos__opcion, .riel__enlace, .mapa-calculo__paso, .tabla__abrir, .zona-archivo';

/** Al pulsar, una onda sale del punto donde está el cursor. Un solo oyente para toda la app. */
export function useOnda() {
  useEffect(() => {
    const alPulsar = (e) => {
      const fila = e.target.closest?.('tr.seleccionable');
      const nodo = e.target.closest?.(PULSABLES) ?? fila?.querySelector('.tabla__abrir');
      if (!nodo || nodo.disabled || e.button !== 0 || sinMovimiento()) return;
      const caja = nodo.getBoundingClientRect();
      nodo.style.setProperty('--onda-x', `${e.clientX - caja.left}px`);
      nodo.style.setProperty('--onda-y', `${e.clientY - caja.top}px`);
      nodo.dataset.onda = nodo.dataset.onda === 'a' ? 'b' : 'a';
    };
    document.addEventListener('pointerdown', alPulsar, { passive: true });
    return () => document.removeEventListener('pointerdown', alPulsar);
  }, []);
}

/**
 * Al filtrar, ordenar o resolver, cada fila se desliza desde su lugar anterior y las nuevas aparecen.
 * «filas» ya viene ordenada; «origen» y «orden» dicen cuándo cambió. Compara posiciones en la lista y mide una sola fila, así funciona igual con miles de ventas.
 */
export function useFilasEnMovimiento(contenedor, filas, idFila, origen, orden) {
  const antes = useRef(null);
  useLayoutEffect(() => {
    const previas = antes.current;
    const ahora = new Map(filas.map((f, i) => [String(idFila(f)), i]));
    antes.current = ahora;
    if (!previas || sinMovimiento()) return;
    const cambio = previas.size !== ahora.size || [...ahora].some(([id, i]) => previas.get(id) !== i);
    if (!cambio) return;
    const visibles = [...(contenedor.current?.querySelectorAll('tbody tr[data-index]') ?? [])];
    const alto = visibles[0]?.offsetHeight ?? 0;
    const pocas = previas.size > 0 && ahora.size - previas.size > 0 && ahora.size - previas.size <= 3;
    visibles.forEach((tr, orden) => {
      const i = Number(tr.dataset.index);
      const previa = previas.get(String(idFila(filas[i])));
      if (previa === undefined) {
        mover(tr, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { delay: Math.min(orden, 10) * 18, fill: 'backwards' });
        if (pocas) mover(tr, [{ backgroundColor: 'var(--color-primario-suave)' }, { backgroundColor: 'transparent' }], { duration: 1200 });
      } else if (previa !== i) {
        const salto = Math.max(-6, Math.min(6, previa - i)) * alto;
        mover(tr, [{ transform: `translateY(${salto}px)` }, { transform: 'none' }], { duration: 320 });
      }
    });
  }, [contenedor, origen, orden]); // no al desplazarse: solo si cambian los datos, el filtro o el orden
}

/** El contenido entra desde el lado hacia el que se avanza: siguiente desde la derecha, anterior desde la izquierda. */
export function useDeslizar(nodo, clave, posicion) {
  const antes = useRef({ clave, posicion });
  useLayoutEffect(() => {
    if (antes.current.clave === clave) { antes.current.posicion = posicion; return; }
    const sentido = posicion !== undefined && antes.current.posicion !== undefined && posicion < antes.current.posicion ? -1 : 1;
    antes.current = { clave, posicion };
    mover(nodo.current, [{ opacity: 0, transform: `translateX(${sentido * 28}px)` }, { opacity: 1, transform: 'none' }]);
  }, [nodo, clave, posicion]);
}

/** Señala un dato que acaba de cambiar. tipo «fondo» ilumina la fila y «salto» agranda un contador. */
export function usePulso(nodo, valor, tipo = 'fondo', espera = 0) {
  const antes = useRef(valor);
  useEffect(() => {
    if (Object.is(antes.current, valor)) return;
    antes.current = valor;
    if (tipo === 'salto') mover(nodo.current, [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 360, delay: espera * 1000 });
    else mover(nodo.current, [{ backgroundColor: 'transparent' }, { backgroundColor: 'var(--color-primario-suave)', offset: 0.2 }, { backgroundColor: 'transparent' }], { duration: 1100, delay: espera * 1000 });
  }, [nodo, valor, tipo, espera]);
}

/** Resalta en un gráfico el grupo que se señala en su leyenda y atenúa los demás. */
export const resalte = (tono) => ({
  onPointerEnter: (e) => { e.currentTarget.closest('[data-grafico]')?.setAttribute('data-resalte', tono); },
  onPointerLeave: (e) => { e.currentTarget.closest('[data-grafico]')?.removeAttribute('data-resalte'); },
});
