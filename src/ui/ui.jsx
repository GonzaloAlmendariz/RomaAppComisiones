import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, motion } from 'motion/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { BotonRecorrido } from './Recorrido.jsx';
import { desplazado, useFilasEnMovimiento } from './movimiento.js';
import { IconAlDia, IconCerrar, IconIr } from '../lib/icons.js';
import { montoSinSimbolo, soles } from '../lib/formato.js';
import { ESPERA_CAUSA, PASO_CAMBIO } from '../lib/movimiento.js';

const cx = (...c) => c.filter(Boolean).join(' ');

/** Botón con texto. Si está apagado y se indica «motivo», el motivo se ve a su lado. */
export function Boton({ variante = 'secundario', icono: Icono, children, className, motivo, ...props }) {
  const id = useId();
  const conMotivo = props.disabled && motivo;
  const boton = (
    <button type="button" className={cx('boton', `boton--${variante}`, className)} aria-describedby={conMotivo ? id : undefined} {...props}>
      {Icono && <Icono className="icono" aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
  if (!conMotivo) return boton;
  return (
    <>
      <span id={id} className="boton__motivo">{motivo}</span>
      {boton}
    </>
  );
}

/** Toda acción de solo icono pasa por aquí: el nombre accesible es obligatorio. */
export function IconButton({ etiqueta, icono: Icono, className, posicion, motivo, ...props }) {
  if (!etiqueta) throw new Error('IconButton necesita etiqueta');
  const id = useId();
  const conMotivo = props.disabled && motivo;
  return (
    <button type="button" className={cx('boton-icono', className)} aria-label={etiqueta} data-tip={conMotivo ? motivo : etiqueta}
      data-tip-pos={posicion} aria-describedby={conMotivo ? id : undefined} {...props}>
      <Icono className="icono" aria-hidden="true" />
      {conMotivo && <span id={id} className="solo-lectores">{motivo}</span>}
    </button>
  );
}

/** «volver» es el enlace a la pantalla anterior y va antes del periodo, a la izquierda. */
export function PageHeader({ antetitulo, titulo, estado, acciones, medio, volver }) {
  return (
    <header className="encabezado">
      <div className="encabezado__texto">
        {medio}
        <div className="encabezado__bloque">
          {(antetitulo || volver) && <p className="encabezado__antetitulo">{volver}{antetitulo && <span>{antetitulo}</span>}</p>}
          <div className="encabezado__titulo">
            <h1>{titulo}</h1>
            {estado}
          </div>
        </div>
      </div>
      <div className="encabezado__acciones">
        {acciones}
        <BotonRecorrido />
      </div>
    </header>
  );
}

export function ViewToolbar({ children, etiqueta = 'Opciones de la vista', ...resto }) {
  return <div className="barra-vista" role="toolbar" aria-label={etiqueta} {...resto}>{children}</div>;
}

export function EmptyState({ icono: Icono, titulo, children, accion }) {
  return (
    <div className="vacio">
      {Icono && <span className="vacio__insignia" aria-hidden="true"><Icono className="vacio__icono" /></span>}
      <h2 className="vacio__titulo">{titulo}</h2>
      {children && <div className="vacio__texto">{children}</div>}
      {accion}
    </div>
  );
}

export function Kpi({ etiqueta, valor, detalle, tono }) {
  return (
    <div className={cx('kpi', tono && `kpi--${tono}`)}>
      <p className="kpi__etiqueta">{etiqueta}</p>
      <p className="kpi__valor">{valor}</p>
      {detalle && <p className="kpi__detalle">{detalle}</p>}
    </div>
  );
}

/** Estado con texto siempre visible; el color solo acompaña. */
export function Chip({ tono = 'neutro', children, title }) {
  return <span className={cx('chip', `chip--${tono}`)} title={title}>{children}</span>;
}

export function Monto({ centimos, simbolo = false, fuerte = false }) {
  if (centimos === null || centimos === undefined) return <span className="monto monto--vacio">Sin dato</span>;
  return (
    <span className={cx('monto', centimos < 0 && 'monto--negativo', fuerte && 'monto--fuerte')}>
      {simbolo ? soles(centimos) : montoSinSimbolo(centimos)}
    </span>
  );
}

/** Celda sin dato: una raya, para que no parezca que falta cargar algo. */
export function SinDato({ texto = 'Sin dato' }) {
  return <span className="monto--vacio"><span aria-hidden="true">–</span><span className="solo-lectores">{texto}</span></span>;
}

/** Ficha de datos: etiqueta a la izquierda, valor a la derecha. */
export function Ficha({ filas }) {
  return (
    <dl className="ficha">
      {filas.filter(Boolean).map(([etiqueta, valor]) => (
        <div className="ficha__fila" key={etiqueta}>
          <dt>{etiqueta}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Region({ titulo, subtitulo, acciones, children, className, desplazable = false, ...resto }) {
  return (
    <section className={cx('region', desplazable && 'region--desplazable', className)} aria-label={titulo} {...resto}>
      {(titulo || acciones) && (
        <div className="region__cabecera">
          <div>
            {titulo && <h2 className="region__titulo">{titulo}</h2>}
            {subtitulo && <p className="region__subtitulo">{subtitulo}</p>}
          </div>
          {acciones}
        </div>
      )}
      <div className="region__cuerpo">{children}</div>
    </section>
  );
}

/** Filas en el orden elegido: { id, desc } o null. Los datos vacíos van al final. */
export function ordenarFilas(filas, columnas, orden) {
  const col = orden && columnas.find((c) => c.id === orden.id);
  if (!col) return filas;
  const dir = orden.desc ? -1 : 1;
  return [...filas].sort((a, b) => {
    const x = col.valor(a);
    const y = col.valor(b);
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * dir;
  });
}

/**
 * Tabla con orden por columna y selección de fila por puntero o teclado.
 * Con muchas filas se virtualiza: solo se dibujan las visibles (TanStack Virtual).
 * «orden» y «onOrden» permiten que la pantalla conozca el orden, por ejemplo para pasar a la venta siguiente.
 * Orden de las columnas en toda la app: qué es, su contexto, cantidades y montos, estado y acción.
 * columnas: [{ id, titulo, valor: fila => ordenable, celda?: fila => nodo, alinear?: 'fin' }]
 */
export function DataTable({ etiqueta, columnas: columnasBase, filas, idFila = (f) => f.id, seleccion, onSeleccionar, vacio, ordenInicial, orden: ordenDeFuera, onOrden, virtual, pie, accion }) {
  // «accion» agrega al final una indicación visible de que la fila se abre (por ejemplo «Revisar»).
  const columnas = accion && onSeleccionar
    ? [...columnasBase, { id: '__accion', titulo: <span className="solo-lectores">Acción</span>, alinear: 'fin',
      celda: (f) => <span className="tabla__abrir" aria-hidden="true">{typeof accion === 'function' ? accion(f) : accion}<IconIr className="icono" /></span> }]
    : columnasBase;
  const [ordenPropio, setOrdenPropio] = useState(ordenInicial ?? null);
  const [orden, setOrden] = onOrden ? [ordenDeFuera, onOrden] : [ordenPropio, setOrdenPropio];
  const contenedor = useRef(null);
  const virtualizar = virtual ?? filas.length > 60;

  const ordenadas = useMemo(() => ordenarFilas(filas, columnas, orden), [filas, columnas, orden]);

  useFilasEnMovimiento(contenedor, ordenadas, idFila, filas, orden);

  const virtualizador = useVirtualizer({
    count: virtualizar ? ordenadas.length : 0,
    getScrollElement: () => contenedor.current,
    estimateSize: () => 48,
    overscan: 8,
  });

  const alternarOrden = (id) => setOrden(orden?.id === id ? { id, desc: !orden.desc } : { id, desc: false });

  const enfocar = (indice) => {
    if (indice < 0 || indice >= ordenadas.length) return;
    const buscar = () => contenedor.current?.querySelector(`tr[data-index="${indice}"]`);
    const visible = buscar();
    if (visible) { visible.focus(); return; }
    // Fila aún no dibujada: se desplaza hasta ella y se enfoca en el siguiente cuadro.
    virtualizador.scrollToIndex(indice, { align: 'auto' });
    requestAnimationFrame(() => buscar()?.focus());
  };

  if (!filas.length && vacio) return vacio;

  const items = virtualizar ? virtualizador.getVirtualItems() : ordenadas.map((_, index) => ({ index }));
  const arriba = virtualizar && items.length ? items[0].start : 0;
  const abajo = virtualizar && items.length ? virtualizador.getTotalSize() - items.at(-1).end : 0;

  const fila = ({ index }) => {
    const f = ordenadas[index];
    const id = idFila(f);
    const elegida = seleccion === id;
    return (
      <tr key={id} data-index={index} ref={virtualizar ? virtualizador.measureElement : undefined}
        className={cx(onSeleccionar && 'seleccionable', elegida && 'elegida')}
        tabIndex={onSeleccionar ? 0 : undefined}
        aria-selected={onSeleccionar ? elegida : undefined}
        aria-rowindex={index + 2}
        onClick={onSeleccionar ? () => onSeleccionar(id, f) : undefined}
        onKeyDown={onSeleccionar ? (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSeleccionar(id, f); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); enfocar(index + (e.key === 'ArrowDown' ? 1 : -1)); }
        } : undefined}>
        {columnas.map((c) => (
          <td key={c.id} className={cx(c.alinear === 'fin' && 'fin')} data-prioridad={c.prioridad}>{c.celda ? c.celda(f) : c.valor(f)}</td>
        ))}
      </tr>
    );
  };

  return (
    <div className="tabla-contenedor" ref={contenedor}>
      <table className="tabla" aria-label={etiqueta} aria-rowcount={ordenadas.length + 1}>
        <thead>
          <tr>
            {columnas.map((c) => {
              const activa = orden?.id === c.id;
              return (
                <th key={c.id} scope="col" className={cx(c.alinear === 'fin' && 'fin')} data-prioridad={c.prioridad}
                  aria-sort={activa ? (orden.desc ? 'descending' : 'ascending') : 'none'}>
                  {c.valor ? (
                    <button type="button" className="tabla__orden" onClick={() => alternarOrden(c.id)}>
                      {c.titulo}
                      <span className="tabla__flecha" aria-hidden="true">{activa ? (orden.desc ? '▼' : '▲') : ''}</span>
                    </button>
                  ) : c.titulo}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {arriba > 0 && <tr aria-hidden="true" className="tabla__relleno"><td colSpan={columnas.length} style={{ blockSize: arriba }} /></tr>}
          {items.map(fila)}
          {abajo > 0 && <tr aria-hidden="true" className="tabla__relleno"><td colSpan={columnas.length} style={{ blockSize: abajo }} /></tr>}
        </tbody>
        {pie && (
          <tfoot>
            <tr>
              {columnas.map((c) => <td key={c.id} className={cx(c.alinear === 'fin' && 'fin')} data-prioridad={c.prioridad}>{pie[c.id] ?? ''}</td>)}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** Aviso inferior con lo que se hizo, lo que cambió por eso y «Deshacer». Se cierra solo a los 15 segundos. */
export function Aviso({ aviso, onDeshacer, onCerrar }) {
  const [pausado, setPausado] = useState(false);
  useEffect(() => {
    if (!aviso || pausado) return undefined;
    const t = setTimeout(onCerrar, 15000);
    return () => clearTimeout(t);
  }, [aviso, onCerrar, pausado]);
  return (
    <motion.div className="aviso" role="status" initial={{ opacity: 0, transform: desplazado('translateY(40%)') }} animate={{ opacity: 1, transform: 'translateY(0%)' }}
      exit={{ opacity: 0, transform: desplazado('translateY(20%)'), transition: { duration: 0.15 } }}
      onMouseEnter={() => setPausado(true)} onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)} onBlur={() => setPausado(false)}>
      <span className="aviso__marca" aria-hidden="true"><IconAlDia className="icono" /></span>
      <div className="aviso__texto">
        <span>{aviso.mensaje}</span>
        {aviso.efecto && (
          <span className="aviso__efecto">
            <span>{aviso.efecto.nombre}</span>{' '}
            <span className="efecto__antes"><span className="solo-lectores">Antes: </span>{soles(aviso.efecto.antes)}</span>{' '}
            <span className="solo-lectores">Ahora: </span>
            <strong><CifraAnimada valor={aviso.efecto.despues} desde={aviso.efecto.antes} formato={soles} retraso={ESPERA_CAUSA} /></strong>
          </span>
        )}
      </div>
      <button type="button" className="aviso__accion" onClick={onDeshacer}>Deshacer</button>
      <IconButton etiqueta="Cerrar aviso" icono={IconCerrar} onClick={onCerrar} className="aviso__cerrar" posicion="arriba" />
    </motion.div>
  );
}

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Cifra que avanza hasta su nuevo valor cuando cambia. Al abrir la pantalla aparece quieta.
 * «desde» la hace partir de otro valor, para un cambio que ya ocurrió. «retraso» (segundos) la hace
 * esperar a lo que la causó.
 */
export function CifraAnimada({ valor, formato, desde, retraso = 0 }) {
  const ref = useRef(null);
  const mostrado = useRef(desde ?? valor);
  useLayoutEffect(() => {
    // La animación puede dar un último paso cuando la cifra ya no está en pantalla.
    const poner = (v) => { mostrado.current = v; if (ref.current) ref.current.textContent = formato(v); };
    if (mostrado.current === valor || sinMovimiento()) { poner(valor); return undefined; }
    const enteros = Number.isInteger(mostrado.current) && Number.isInteger(valor);
    poner(mostrado.current);
    const control = animate(mostrado.current, valor, {
      ...PASO_CAMBIO, delay: retraso, onUpdate: (v) => poner(enteros ? Math.round(v) : v), onComplete: () => poner(valor),
    });
    return () => control.stop();
  }, [valor, formato, retraso]);
  return <span ref={ref} data-cifra>{formato(valor)}</span>;
}
