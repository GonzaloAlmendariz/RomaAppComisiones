// Piezas de edición comunes: panel lateral, secciones, campos, interruptor,
// control segmentado, aviso con acción y barra de cambios sin guardar.
// Un solo patrón en toda la app: se edita en borrador, se guarda o se cancela.

import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { leerMonto } from '../domain/dinero.js';
import { vecesInusual } from '../domain/registro.js';
import { numero, soles } from '../lib/formato.js';
import { IconCargar, IconCerrar, IconDesplegar, IconObservacion } from '../lib/icons.js';
import { DatosCtx } from '../store/DatosContext.jsx';
import { desplazado } from './movimiento.js';
import { IconButton } from './ui.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
const ENFOCABLES = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Panel lateral de edición. Esc o clic fuera cierran; si hay cambios, pregunta antes.
 * El foco entra al campo marcado con data-foco (el dato que falta) o al primero, y vuelve al elemento que abrió el panel.
 */
export function PanelLateral({ abierto, antetitulo, titulo, onCerrar, hayCambios = false, children, pie, ancho }) {
  const panel = useRef(null);
  const origen = useRef(null);
  const idTitulo = useId();

  const cerrar = () => {
    if (hayCambios && !window.confirm('¿Descartar los cambios?')) return;
    onCerrar();
  };

  useEffect(() => {
    if (!abierto) return undefined;
    origen.current = document.activeElement;
    // El panel ya está montado cuando corre el efecto: se enfoca sin esperar a la animación.
    const primero = panel.current?.querySelector('[data-foco]') ?? panel.current?.querySelector('.panel__cuerpo input:not([disabled]), .panel__cuerpo select:not([disabled])');
    (primero ?? panel.current)?.focus({ preventScroll: true });
    return () => { origen.current?.focus?.(); };
  }, [abierto]);

  // Si el botón pulsado desaparece con su propia acción, el foco vuelve al panel. Si no, Esc y Tab dejarían de responder.
  useEffect(() => { if (abierto && document.activeElement === document.body) panel.current?.focus({ preventScroll: true }); });

  const alPresionar = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); cerrar(); return; }
    if (e.key !== 'Tab') return;
    const nodos = [...panel.current.querySelectorAll(ENFOCABLES)];
    if (!nodos.length) return;
    const [primero, ultimo] = [nodos[0], nodos.at(-1)];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  };

  // Portal al body: el panel es modal y debe cubrir toda la ventana, no solo el área principal.
  return createPortal(
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div key="fondo" className="panel-fondo" onClick={cerrar}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} />
          <motion.aside key="panel" ref={panel} className={cx('panel', ancho === 'amplio' && 'panel--amplio')} role="dialog" aria-modal="true" aria-labelledby={idTitulo}
            tabIndex={-1} onKeyDown={alPresionar}
            initial={{ transform: desplazado('translateX(100%)') }} animate={{ transform: 'translateX(0%)' }}
            exit={{ transform: desplazado('translateX(100%)'), transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}>
            <header className="panel__cabecera">
              <div>
                {antetitulo && <p className="encabezado__antetitulo">{antetitulo}</p>}
                <h2 id={idTitulo} className="panel__titulo">{titulo}</h2>
              </div>
              <IconButton etiqueta="Cerrar panel" icono={IconCerrar} onClick={cerrar} />
            </header>
            <div className="panel__cuerpo">{children}</div>
            {pie && <footer className="panel__pie">{pie}</footer>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Grupo de campos con título. */
export function Seccion({ titulo, children, columnas = 1, ...resto }) {
  return (
    <fieldset className="seccion-form" {...resto}>
      <legend className="seccion-form__titulo">{titulo}</legend>
      <div className={cx('seccion-form__campos', columnas === 2 && 'seccion-form__campos--dos')}>{children}</div>
    </fieldset>
  );
}

export function Envoltura({ id, etiqueta, error, aviso, ayuda, children, ancho }) {
  return (
    <div className={cx('campo', ancho && 'campo--completo')}>
      <label className="campo__etiqueta" htmlFor={id}>{etiqueta}</label>
      {children}
      {error && (
        <p id={`${id}-error`} className="campo__error">
          <IconObservacion className="icono" aria-hidden="true" />{error}
        </p>
      )}
      {!error && ayuda && <p id={`${id}-ayuda`} className="nota">{ayuda}</p>}
      {!error && aviso && <p id={`${id}-aviso`} className="campo__aviso" role="status">{aviso}</p>}
    </div>
  );
}

const propsError = (id, error, aviso) => {
  if (error) return { 'aria-invalid': true, 'aria-describedby': `${id}-error` };
  return aviso ? { 'aria-describedby': `${id}-aviso` } : {};
};

/**
 * Cuándo se muestra el error de un campo: al salir de él si se escribió algo, o cuando el formulario
 * lo pide con «mostrar» (al intentar guardar). Nunca a mitad de lo que se escribe por primera vez.
 */
function useErrorAlSalir(valor, error, mostrar) {
  const [visto, setVisto] = useState(false);
  const visible = error && (mostrar || (visto && String(valor ?? '').trim() !== '')) ? error : undefined;
  return [visible, () => setVisto(true), () => setVisto(false)];
}

/** Pregunta breve cuando un monto se aleja mucho de su referencia. No impide guardar. */
export function avisoInusual(monto, referencia, nombreReferencia) {
  const r = vecesInusual(monto, referencia);
  if (!r) return undefined;
  return `Es ${numero(r.veces, 0)} veces ${r.mayor ? 'mayor' : 'menor'} que ${nombreReferencia} (${soles(referencia)}). Comprueba la coma decimal.`;
}

export function CampoTexto({ etiqueta, valor, onCambio, error: posible, mostrar = true, ancho, ...props }) {
  const id = useId();
  const [error, alSalir] = useErrorAlSalir(valor, posible, mostrar);
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} ancho={ancho}>
      <span className={cx('campo__control', error && 'campo__control--error')}>
        <input id={id} className="campo__texto" value={valor ?? ''} onChange={(e) => onCambio(e.target.value)} onBlur={alSalir} {...propsError(id, error)} {...props} />
      </span>
    </Envoltura>
  );
}

/** Texto de varias líneas. */
export function CampoParrafo({ etiqueta, valor, onCambio, onSalir, error: posible, mostrar = true, ...props }) {
  const id = useId();
  const [error, alSalir] = useErrorAlSalir(valor, posible, mostrar);
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error}>
      <span className={cx('campo__control', error && 'campo__control--error')}>
        <textarea id={id} rows={3} maxLength={400} value={valor ?? ''} onChange={(e) => onCambio(e.target.value)} onBlur={() => { alSalir(); onSalir?.(); }}
          {...propsError(id, error)} {...props} />
      </span>
    </Envoltura>
  );
}

/** Monto en soles: se escribe libre («1 200,50») y se ordena al salir del campo. */
export function CampoMonto({ etiqueta, valor, onCambio, error: posible, mostrar = true, aviso, ...props }) {
  const id = useId();
  const [error, alSalir, alEscribir] = useErrorAlSalir(valor, posible, mostrar);
  const ordenar = () => {
    alSalir();
    const c = leerMonto(valor);
    if (typeof c === 'number' && !Number.isNaN(c)) onCambio(numero(c / 100));
  };
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} aviso={aviso}>
      <span className={cx('campo__control', error && 'campo__control--error')}>
        <span className="campo__prefijo" aria-hidden="true">S/</span>
        <input id={id} inputMode="decimal" value={valor ?? ''} onChange={(e) => { alEscribir(); onCambio(e.target.value); }} onBlur={ordenar}
          {...propsError(id, error, aviso)} {...props} />
      </span>
    </Envoltura>
  );
}

export function CampoFecha({ etiqueta, valor, onCambio, error, ...props }) {
  const id = useId();
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error}>
      <span className={cx('campo__control', error && 'campo__control--error')}>
        <input id={id} type="date" className="campo__texto" value={valor ?? ''} onChange={(e) => onCambio(e.target.value)} {...propsError(id, error)} {...props} />
      </span>
    </Envoltura>
  );
}

/** Lista desplegable del sistema con la misma flecha que los filtros. */
export function Selector({ children, ...props }) {
  return (
    <span className="selector-caja">
      <select className="selector" {...props}>{children}</select>
      <IconDesplegar className="icono" aria-hidden="true" />
    </span>
  );
}

export function CampoSelect({ etiqueta, valor, onCambio, opciones, error, ancho }) {
  const id = useId();
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} ancho={ancho}>
      <Selector id={id} value={valor ?? ''} onChange={(e) => onCambio(e.target.value)} {...propsError(id, error)}>
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </Selector>
    </Envoltura>
  );
}

/** Zona para elegir un archivo o soltarlo encima. «lista» indica que ya se leyó bien. Con «varios», onArchivo recibe la lista de archivos elegidos. */
export function ZonaArchivo({ accept, lista, titulo, detalle, varios = false, onArchivo }) {
  const enLinea = useContext(DatosCtx)?.enLinea;
  const recibir = (archivos) => {
    if (!archivos?.length) return;
    // En la web se conserva cada Excel como vino, aunque después no se pueda leer: así se puede corregir la falla.
    if (accept === ACEPTA_EXCEL) [...archivos].forEach((a) => enLinea?.conservarExcel(a));
    onArchivo(varios ? [...archivos] : archivos[0]);
  };
  const [encima, setEncima] = useState(false);
  return (
    <label className={cx('zona-archivo', lista && 'zona-archivo--lista', encima && 'zona-archivo--encima')}
      onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
      onDrop={(e) => { e.preventDefault(); setEncima(false); recibir(e.dataTransfer.files); }}>
      <input type="file" accept={accept} multiple={varios} onChange={(e) => { recibir(e.target.files); e.target.value = ''; }} />
      <IconCargar className="zona-archivo__icono" aria-hidden="true" />
      <span className="zona-archivo__texto">
        <strong>{encima ? 'Suelta el archivo aquí' : titulo}</strong>
        <span className="nota">{detalle}</span>
      </span>
    </label>
  );
}

export const ACEPTA_COPIA = '.json,.gz,application/json,application/gzip';
export const ACEPTA_EXCEL = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Resultado de lo que se está escribiendo, antes de guardarlo.
 * filas: [[nombre, { antes, despues }, formato?]]; si no cambia, se muestra un solo valor.
 */
export function Efecto({ titulo = 'Resultado al guardar', filas, children }) {
  return (
    <section className="efecto" aria-label={titulo}>
      <h3 className="efecto__titulo">{titulo}</h3>
      <dl className="efecto__filas">
        {filas.filter(Boolean).map(([nombre, { antes, despues }, formato = soles]) => (
          <div key={nombre} className="efecto__fila">
            <dt>{nombre}</dt>
            <dd>
              {antes !== despues && <><span className="efecto__antes"><span className="solo-lectores">Antes: </span>{formato(antes)}</span> <span className="solo-lectores">Ahora: </span></>}
              <strong>{formato(despues)}</strong>
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}

/** Interruptor sí/no con su explicación al lado. */
export function Interruptor({ etiqueta, detalle, activo, onCambio, disabled }) {
  const id = useId();
  return (
    <div className="interruptor">
      <button id={id} type="button" role="switch" aria-checked={activo} className="interruptor__boton" disabled={disabled}
        onClick={() => onCambio(!activo)}>
        <span className="interruptor__perilla" />
      </button>
      <label htmlFor={id} className="interruptor__texto">
        <strong>{etiqueta}</strong>
        {detalle && <span className="nota">{detalle}</span>}
      </label>
    </div>
  );
}

/** Varias opciones a la vez, cada una con su dato al lado. opciones: [{ id, nombre, detalle? }] */
export function Casillas({ etiqueta, opciones, elegidas, onCambio }) {
  const id = useId();
  return (
    <div className="casillas" role="group" aria-labelledby={etiqueta ? id : undefined}>
      {etiqueta && <span className="campo__etiqueta" id={id}>{etiqueta}</span>}
      {opciones.map((o) => (
        <label key={o.id} className="casilla">
          <input type="checkbox" checked={elegidas.includes(o.id)} onChange={(e) => onCambio(o.id, e.target.checked)} />
          <span>{o.nombre}{o.detalle && <span className="nota">{o.detalle}</span>}</span>
        </label>
      ))}
    </div>
  );
}

/** Control segmentado (radio). opciones: [[valor, texto]] */
export function Segmentado({ etiqueta, valor, onCambio, opciones }) {
  const nombre = useId();
  return (
    <div className="campo">
      <span className="campo__etiqueta" id={`${nombre}-etq`}>{etiqueta}</span>
      <div className="segmentado" role="radiogroup" aria-labelledby={`${nombre}-etq`}>
        {opciones.map(([v, t]) => (
          <label key={v} className={cx('segmentado__opcion', valor === v && 'segmentado__opcion--activa')}>
            <input type="radio" name={nombre} value={v} checked={valor === v} onChange={() => onCambio(v)} />
            <span>{t}</span>
            {valor === v && <motion.span layoutId={`${nombre}-marca`} className="segmentado__marca" transition={{ duration: 0.2 }} />}
          </label>
        ))}
      </div>
    </div>
  );
}

/** Aviso con una acción, para situaciones que piden algo (un código sin registrar, etc.). */
export function Banner({ tono = 'advertencia', icono: Icono = IconObservacion, children, accion, ...resto }) {
  return (
    <div className={`banner banner--${tono}`} role="status" {...resto}>
      <Icono className="icono banner__icono" aria-hidden="true" />
      <div className="banner__texto">{children}</div>
      {accion}
    </div>
  );
}

/** Barra que aparece cuando hay cambios sin guardar en un formulario de página. */
export function BarraCambios({ visible, onDescartar, onGuardar, puedeGuardar = true }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div className="barra-cambios" role="region" aria-label="Cambios sin guardar"
          initial={{ opacity: 0, transform: desplazado('translateY(100%)') }} animate={{ opacity: 1, transform: 'translateY(0%)' }}
          exit={{ opacity: 0, transform: desplazado('translateY(100%)'), transition: { duration: 0.15 } }}>
          <span>Cambios sin guardar</span>
          <div className="barra-cambios__acciones">
            <button type="button" className="boton boton--fantasma barra-cambios__descartar" onClick={onDescartar}>Descartar</button>
            <button type="button" className="boton boton--primario" onClick={onGuardar} disabled={!puedeGuardar}>Guardar cambios</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
