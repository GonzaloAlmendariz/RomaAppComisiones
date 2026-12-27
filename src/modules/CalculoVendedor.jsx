// Vista opcional del detalle de un vendedor: todo el cálculo de su liquidación, paso a paso,
// de sus ventas al total a pagar. Se ve completa o un paso a la vez.

import { useEffect, useMemo, useRef, useState } from 'react';
import { explicarCalculo } from '../domain/explicacion.js';
import { sumar } from '../domain/dinero.js';
import { cantidad, exacto, fechaCorta, nombreUnidad, plural, soles } from '../lib/formato.js';
import { IconAnterior, IconIr, IconPasa, IconSiguiente } from '../lib/icons.js';
import { Segmentado } from '../ui/formulario.jsx';
import { Operacion, Operaciones, valorTexto } from '../ui/cuenta.jsx';
import { Boton, Chip, DataTable, IconButton, Monto, ViewToolbar } from '../ui/ui.jsx';
import { documento } from './comun.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
const VENTAS_AL_INICIO = 6;
const resultadoTexto = (r) => r.texto ?? valorTexto(r);

/** Todos los pasos en una fila, unidos con flechas: cada uno con su resultado. */
function MapaDelCalculo({ pasos, actual, onIr }) {
  return (
    <ol className="mapa-calculo" style={{ '--pasos': pasos.length }} aria-label="Pasos del cálculo" data-recorrido="mapa-calculo">
      {pasos.map((p) => (
        <li key={p.id} className="mapa-calculo__item">
          {p.numero > 1 && <IconIr className="icono mapa-calculo__flecha" aria-hidden="true" />}
          <button type="button" className={cx('mapa-calculo__paso', p.final && 'mapa-calculo__paso--final')} aria-current={actual === p.numero ? 'step' : undefined} onClick={() => onIr(p.numero)}>
            <span>{p.numero}. {p.titulo}</span>
            <strong>{resultadoTexto(p.resultado)}</strong>
          </button>
        </li>
      ))}
    </ol>
  );
}

const VENTAS_POR_COMPENSAR = 10;

/** Cada venta por debajo del precio real: con qué ventas se recuperó la diferencia y cuánto se descuenta. */
function Compensacion({ seguimiento, onElegir }) {
  const [todas, setTodas] = useState(false);
  // Primero lo que se descuenta: es lo que se conversa con el vendedor.
  const ventas = [...seguimiento.ventas].sort((a, b) => b.porDescontar - a.porDescontar);
  const visibles = todas ? ventas : ventas.slice(0, VENTAS_POR_COMPENSAR);
  return (
    <>
      <div className="compensacion__marco"><table className="tabla-ficha compensacion" aria-label="Ventas por debajo del precio real">
        <thead><tr><th scope="col">Venta por debajo del precio real</th><th scope="col" className="fin">Diferencia</th><th scope="col">Se compensa con</th><th scope="col" className="fin">Se descuenta</th></tr></thead>
        <tbody>
          {visibles.map(({ linea, diferencia, fuentes, asumido, porDescontar }) => (
            <tr key={linea.id}>
              <th scope="row"><Boton variante="fantasma" className="compensacion__venta" onClick={() => onElegir(linea.id)}>{linea.descripcion}</Boton><span className="nota">{documento(linea)}, {fechaCorta(linea.fecha)}</span></th>
              <td className="fin">{soles(diferencia)}</td>
              <td>
                {fuentes.length === 0 && !asumido && 'Ninguna venta'}
                {fuentes.slice(0, 3).map((f) => (
                  <span key={f.linea.id} className="compensacion__fuente">
                    <span>{f.linea.descripcion}<span className="nota">{documento(f.linea)}{f.mismoDocumento && ', el mismo documento'}</span></span>
                    <span>{soles(f.monto)}</span>
                  </span>
                ))}
                {fuentes.length > 3 && <span className="nota">Y {plural(fuentes.length - 3, 'venta más', 'ventas más')}, por {soles(sumar(fuentes.slice(3).map((f) => f.monto)))}.</span>}
                {asumido > 0 && <span className="compensacion__fuente"><span>La empresa asume<span className="nota">Motivo: {linea.descuentoCompra.motivo}</span></span><span>{soles(asumido)}</span></span>}
              </td>
              <td className="fin"><strong>{soles(porDescontar)}</strong></td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">{plural(ventas.length, 'venta', 'ventas')}</th><td className="fin">{soles(seguimiento.enContra)}</td><td className="fin">{soles(seguimiento.compensado + seguimiento.asumido)}</td><td className="fin"><strong>{soles(seguimiento.porDescontar)}</strong></td></tr></tfoot>
      </table></div>
      {!todas && ventas.length > visibles.length && <Boton className="calculo__mas" onClick={() => setTodas(true)}>Mostrar {plural(ventas.length - visibles.length, 'venta más', 'ventas más')}</Boton>}
      <p className="nota">Cada diferencia se cubre con otros productos de la misma compra. El sobreprecio de otro cliente solo cuenta si se unieron las dos compras.</p>
    </>
  );
}

/** Los tramos de cuota, con el del vendedor marcado. */
function Tramos({ paso }) {
  return (
    <>
      <p className="tramos__ventas">
        <span>Suma de {plural(paso.vigentes, 'venta', 'ventas')}</span>
        <strong>{soles(paso.ventas)}</strong>
      </p>
      <ul className="tramos" aria-label="Comisión según la cuota">
        {paso.tramos.map((x) => (
          <li key={x.nivel} className={cx('tramos__uno', x.actual && 'tramos__uno--actual')} aria-current={x.actual || undefined}>
            <span>{x.desde === null ? `Menos de ${soles(x.hasta)}` : x.hasta === null ? `Desde ${soles(x.desde)}` : `Desde ${soles(x.desde)} y menos de ${soles(x.hasta)}`}</span>
            <strong>{x.comision}</strong>
            {x.actual && <Chip tono="info">Nivel aplicado</Chip>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Cada venta como una multiplicación. Al elegir una se abre su cálculo completo. */
function VentasMultiplicadas({ paso, seleccion, onElegir }) {
  const [visibles, setVisibles] = useState(VENTAS_AL_INICIO);
  const mostradas = paso.ventas.slice(0, visibles);
  const resto = paso.ventas.slice(visibles);
  const suma = (ls) => sumar(ls.map((l) => l.comision));
  const total = suma(paso.ventas);
  const columnas = [
    { id: 'producto', titulo: 'Venta', valor: (l) => l.descripcion,
      celda: (l) => <span className="celda-doble"><strong className="celda-producto">{l.descripcion}</strong><span className="nota calculo__abrir"><span>{documento(l)}</span><span className="calculo__abrir-texto" aria-hidden="true">Ver cálculo<IconIr className="icono" /></span></span></span> },
    { id: 'unidad', titulo: 'Por unidad', alinear: 'fin', valor: (l) => l.comisionUnidad, celda: (l) => <Monto centimos={l.comisionUnidad} simbolo /> },
    { id: 'cantidad', titulo: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad,
      celda: (l) => <span className="celda-signo"><b>×</b>{Number.isInteger(l.cantidad) ? cantidad(l.cantidad, l.unidad) : `${exacto(l.cantidad)} ${nombreUnidad(l.unidad)}`}</span> },
    { id: 'comision', titulo: 'Comisión', alinear: 'fin', valor: (l) => l.comision, celda: (l) => <span className="celda-signo"><b>=</b><Monto centimos={l.comision} simbolo fuerte /></span> },
  ];
  const op = resto.length ? {
    terminos: [
      { nombre: `${mostradas.length} ventas de la tabla`, valor: suma(mostradas), tipo: 'soles' },
      { nombre: plural(resto.length, 'venta restante', 'ventas restantes'), valor: Math.abs(suma(resto)), tipo: 'soles', operador: suma(resto) < 0 ? '−' : '+' },
    ],
    resultado: { nombre: 'Suma de las ventas', valor: total, tipo: 'soles' },
  } : null;
  return (
    <>
      <DataTable etiqueta="Comisión de cada venta" columnas={columnas} filas={mostradas} seleccion={seleccion} onSeleccionar={onElegir} virtual={false} />
      {resto.length > 0 && (
        <Boton className="calculo__mas" onClick={() => setVisibles((n) => n + 50)}>
          Mostrar {resto.length > 50 ? '50 ventas más' : resto.length === 1 ? '1 venta más' : `${resto.length} ventas más`}
        </Boton>
      )}
      {op ? <Operacion op={op} /> : (
        <p className="tramos__ventas"><span>Suma de {plural(paso.ventas.length, 'venta', 'ventas')}</span><strong>{soles(total)}</strong></p>
      )}
    </>
  );
}

function Paso({ paso, pasos, linea, onElegirVenta }) {
  return (
    <section className={cx('calculo__paso', paso.final && 'calculo__paso--final')} id={`paso-${paso.numero}`} aria-labelledby={`paso-${paso.numero}-titulo`} tabIndex={-1}>
      <header className="calculo__cabecera">
        <span className="calculo__numero" aria-hidden="true">{paso.numero}</span>
        <h2 id={`paso-${paso.numero}-titulo`}>{paso.titulo}</h2>
        <strong className="calculo__resultado">{resultadoTexto(paso.resultado)}</strong>
      </header>
      <div className="calculo__explicacion">
        <p>{paso.texto}</p>
        {paso.sinMonto?.length > 0 && <p className="nota">Sin monto en este periodo: {paso.sinMonto.map((n) => n.charAt(0).toLowerCase() + n.slice(1)).join(', ')}.</p>}
        {paso.avisos.map((a) => (typeof a === 'string'
          ? <p key={a} className="nota">{a}</p>
          : <p key={a.concepto} className="nota">{a.concepto}: se indicó {soles(a.ingresado)} y se descuenta el máximo, {soles(a.maximo)}.</p>))}
        {paso.provisional && <div className="calculo__provisional"><Chip tono="advertencia">Por confirmar</Chip><p>{paso.provisional}</p></div>}
      </div>
      <div className="calculo__cuenta">
        {paso.operaciones.length > 0 && <Operaciones operaciones={paso.operaciones} pasos={pasos} />}
        {paso.id === 'sobreprecio' && <p className="tramos__ventas"><span>{paso.resultado.nombre}</span><strong>{resultadoTexto(paso.resultado)}</strong></p>}
        {paso.seguimiento?.ventas.length > 0 && <Compensacion seguimiento={paso.seguimiento} onElegir={onElegirVenta} />}
        {paso.tramos?.length > 0 && <Tramos paso={paso} />}
        {paso.id === 'comisiones' && <VentasMultiplicadas paso={paso} seleccion={linea} onElegir={onElegirVenta} />}
        {!paso.operaciones.length && !paso.tramos?.length && paso.id !== 'comisiones' && <p className="tramos__ventas"><span>{paso.resultado.nombre}</span><strong>{resultadoTexto(paso.resultado)}</strong></p>}
      </div>
    </section>
  );
}

const enLetras = (n) => (n.length === 1 ? `al paso ${n[0]}` : `a los pasos ${n.slice(0, -1).join(', ')} y ${n.at(-1)}`);

/** Flecha entre dos pasos: qué valor sale de este y a cuál entra. */
function Flecha({ paso }) {
  const texto = paso.id === 'cuota' ? (paso.resultado.texto === 'Sin comisión' ? 'Las ventas del paso 2 no llevan comisión' : `Las ventas del paso 2 llevan la ${paso.resultado.texto}`)
    : paso.destinos.length ? `${resultadoTexto(paso.resultado)} pasa ${enLetras(paso.destinos)}`
      : 'No cambia el total';
  return <p className="calculo__flecha"><IconPasa className="icono" aria-hidden="true" /><span>{texto}</span></p>;
}

/** El paso que se está leyendo: el último cuya cabecera ya llegó bajo el mapa. */
function usePasoALaVista(caja, activo) {
  const [visto, setVisto] = useState(1);
  useEffect(() => {
    const zona = caja.current;
    if (!activo || !zona) return undefined;
    const medir = () => {
      const pasos = [...zona.querySelectorAll('.calculo__paso')];
      const mapa = zona.querySelector('.calculo__mapa').getBoundingClientRect();
      const alFinal = zona.scrollTop + zona.clientHeight >= zona.scrollHeight - 2;
      const limite = Math.max(mapa.bottom, zona.getBoundingClientRect().top) + zona.clientHeight / 5;
      setVisto(zona.scrollTop === 0 ? 1 : alFinal ? pasos.length : Math.max(1, pasos.filter((p) => p.getBoundingClientRect().top <= limite).length));
    };
    medir();
    zona.addEventListener('scroll', medir, { passive: true });
    return () => zona.removeEventListener('scroll', medir);
  }, [caja, activo]);
  return visto;
}

/**
 * @param numero paso que se muestra solo; null muestra todos
 */
export function CalculoVendedor({ liq, lineas, periodo, numero, onNumero, linea, onElegirVenta }) {
  const caja = useRef(null);
  const anterior = useRef(numero);
  const sentido = numero && anterior.current && numero < anterior.current ? 'anterior' : 'siguiente';
  useEffect(() => { anterior.current = numero; }, [numero]);
  const pasos = useMemo(() => explicarCalculo(liq, lineas, { porConfirmar: periodo.config.porConfirmar }), [liq, lineas, periodo.config.porConfirmar]);
  const actual = numero ? Math.min(Math.max(1, numero), pasos.length) : null;
  const visto = usePasoALaVista(caja, !actual);
  const ir = (n) => {
    if (actual) { onNumero(n); return; }
    const destino = caja.current?.querySelector(`#paso-${n}`);
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    destino?.scrollIntoView({ block: 'start', behavior: quieto ? 'auto' : 'smooth' });
    destino?.focus({ preventScroll: true });
  };
  const visibles = actual ? [pasos[actual - 1]] : pasos;
  return (
    <div className="calculo">
      <ViewToolbar etiqueta="Forma de ver el cálculo" data-recorrido="uno-por-uno">
        <Segmentado etiqueta="Pasos a la vista" valor={actual ? 'uno' : 'todos'} onCambio={(v) => onNumero(v === 'uno' ? 1 : null)}
          opciones={[['todos', 'Todos los pasos'], ['uno', 'Un paso a la vez']]} />
        {actual && (
          <div className="calculo__avance">
            <IconButton etiqueta="Paso anterior" icono={IconAnterior} onClick={() => onNumero(actual - 1)} disabled={actual === 1} motivo="Es el primer paso" />
            <span role="status">Paso <strong>{actual}</strong> de {pasos.length}</span>
            <IconButton etiqueta="Paso siguiente" icono={IconSiguiente} onClick={() => onNumero(actual + 1)} disabled={actual === pasos.length} motivo="Es el último paso" />
          </div>
        )}
      </ViewToolbar>
      <div className="calculo__desplazable" ref={caja} data-sentido={sentido}>
        <div className="calculo__mapa"><MapaDelCalculo pasos={pasos} actual={actual ?? visto} onIr={ir} /></div>
        {visibles.map((p) => (
          <div key={p.id} className="calculo__tramo">
            <Paso paso={p} pasos={pasos} linea={linea} onElegirVenta={onElegirVenta} />
            {!p.final && <Flecha paso={p} />}
          </div>
        ))}
      </div>
    </div>
  );
}
