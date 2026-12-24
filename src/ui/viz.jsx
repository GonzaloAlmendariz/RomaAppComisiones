// Visualizaciones propias (sin librerías). Reglas: marcas finas, texto en tintas
// de texto (nunca del color del dato), cada color con su nombre al lado y
// los valores escritos junto a la marca, no solo al pasar el mouse.

import { useRef } from 'react';
import { motion } from 'motion/react';
import { escalaCascada, iniciales, situacionCuota, tramosCascada } from '../domain/analisis.js';
import { repartirPiezas, valorDePieza } from '../domain/piezas.js';
import { numero, plural, porcentajeTexto, soles, solesCompacto, textoCuota } from '../lib/formato.js';
import { IconMarcarRevisada } from '../lib/icons.js';
import { ENTRE_CONCEPTOS, PASO_CAMBIO } from '../lib/movimiento.js';
import { resalte, usePulso } from './movimiento.js';
import { CifraAnimada } from './ui.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
const pct = (v, max) => `${Math.max(0, Math.min(100, max ? (v / max) * 100 : 0))}%`;

/** Iniciales del vendedor en un círculo. */
export function Avatar({ nombre, grande = false }) {
  return <span className={cx('avatar', grande && 'avatar--grande')} aria-hidden="true">{iniciales(nombre)}</span>;
}

/** Etapas del periodo: dónde está y qué falta. */
export function Pasos({ pasos, actual }) {
  const idx = pasos.findIndex((p) => p.id === actual);
  // La última etapa, cuando es la actual, ya está terminada (periodo cerrado).
  const i = idx === pasos.length - 1 ? pasos.length : idx;
  return (
    <ol className="pasos" aria-label="Etapas del periodo">
      {pasos.map((p, j) => {
        const estado = j < i ? 'hecho' : j === i ? 'actual' : 'pendiente';
        return (
          <li key={p.id} className={`paso paso--${estado}`} aria-current={estado === 'actual' ? 'step' : undefined}>
            <span className="paso__marca" aria-hidden="true">
              {estado === 'hecho' ? <IconMarcarRevisada className="icono" /> : j + 1}
            </span>
            <span className="paso__texto">
              <span className="paso__nombre">{p.nombre}</span>
              <span className="paso__detalle">{estado === 'hecho' ? 'Completado' : estado === 'actual' ? p.detalle : 'Pendiente'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Paño: cada pieza es una venta, o varias cuando son muchas. Lleva la cifra, las piezas
 * en orden y una leyenda con nombre y cantidad.
 * segmentos: [{ id, nombre, valor, tono }]
 */
export function Pano({ segmentos, centro, pie, etiqueta, formato = (v) => v }) {
  const total = segmentos.reduce((a, s) => a + s.valor, 0);
  const valor = valorDePieza(total, 100);
  const piezas = repartirPiezas(segmentos.map((s) => s.valor), valor);
  // Cada pieza conserva su lugar: al resolver una venta, la suya cambia de color.
  const tonos = segmentos.flatMap((s, i) => Array.from({ length: piezas[i] }, () => s.tono));
  return (
    <div className="pano" data-grafico>
      {centro !== undefined && <p className="pano__cifra"><strong>{centro}</strong>{pie && <span>{pie}</span>}</p>}
      <div className="pano__piezas" role="img" aria-label={`${etiqueta}. ${segmentos.map((s) => `${s.nombre}: ${formato(s.valor)}`).join('. ')}`}>
        {tonos.map((tono, i) => <i key={i} className={`pano__pieza tono-dato--${tono}`} />)}
      </div>
      <ul className="leyenda">
        {segmentos.map((s) => (
          <li key={s.id} className={s.valor === 0 ? 'leyenda__item--cero' : undefined} {...(s.valor ? resalte(s.tono) : {})}>
            <span className={`leyenda__muestra tono-dato--${s.tono}`} aria-hidden="true" />
            <span>{s.nombre}</span>
            <strong>{formato(s.valor)}</strong>
          </li>
        ))}
        {valor > 1 && <li className="pano__escala">Cada pieza representa {numero(valor, 0)} ventas</li>}
      </ul>
    </div>
  );
}

/** Barra de avance simple (medidor). */
export function Medidor({ fraccion, tono = 'listo', etiqueta }) {
  return (
    <div className="medidor" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraccion * 100)} aria-label={etiqueta}>
      <motion.span className={`medidor__relleno medidor__relleno--${tono}`} initial={false} animate={{ width: pct(fraccion, 1) }}
        transition={PASO_CAMBIO} />
    </div>
  );
}

/**
 * Barra partida en segmentos con leyenda que nombra cada color y su cantidad.
 * segmentos: [{ id, nombre, valor, tono }]
 */
export function BarraSegmentada({ segmentos, etiqueta, compacta = false, leyenda = true, formato = (v) => v, retraso = 0 }) {
  const total = segmentos.reduce((a, s) => a + s.valor, 0);
  const visibles = segmentos.filter((s) => s.valor > 0);
  const resumen = visibles.map((s) => `${s.nombre}: ${formato(s.valor)}`).join('. ');
  return (
    <div className={cx('segmentada', compacta && 'segmentada--compacta')} data-grafico>
      <div className="segmentada__barra" role="img" aria-label={`${etiqueta}. ${resumen}`}>
        {visibles.map((s) => (
          <motion.span key={s.id} className={`segmentada__tramo tono-dato--${s.tono}`} initial={false}
            animate={{ width: pct(s.valor, total) }} transition={{ ...PASO_CAMBIO, delay: retraso }} />
        ))}
      </div>
      {leyenda && (
        <ul className="leyenda">
          {segmentos.map((s) => (
            <li key={s.id} className={cx(s.valor === 0 && 'leyenda__item--cero')} {...(s.valor ? resalte(s.tono) : {})}>
              <span className={`leyenda__muestra tono-dato--${s.tono}`} aria-hidden="true" />
              <span>{s.nombre}</span>
              <strong>{formato(s.valor)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Avance contra cuota: la pista se divide en tramos (hasta el nivel 1, entre niveles,
 * sobre el nivel 2) y la barra muestra lo vendido. La situación va escrita, no solo dibujada.
 */
export function BalaCuota({ ventas, cuotas = [], compacta = false, nivelConcedido = null }) {
  if (!cuotas.some((c) => c > 0)) return <span className="nota">Sin cuota registrada</span>;
  const [n1, n2] = cuotas;
  const tope = Math.max(ventas * 1.04, (n2 ?? n1) * 1.3);
  const tramos = [[0, n1, 'base'], [n1, n2 ?? tope, 'nivel-1'], ...(n2 ? [[n2, tope, 'nivel-2']] : [])];
  const situacion = situacionCuota(ventas, cuotas, nivelConcedido);
  return (
    <div className={cx('bala', compacta && 'bala--compacta')}>
      <div className="bala__pista" role="img"
        aria-label={`Ventas ${soles(ventas)}. Nivel 1 ${soles(n1)}${n2 ? `. Nivel 2 ${soles(n2)}` : ''}. ${textoCuota(situacion)}.`}>
        {tramos.map(([a, b, tipo]) => (
          <span key={tipo} className={`bala__tramo bala__tramo--${tipo}`} style={{ inlineSize: pct(b - a, tope) }} />
        ))}
        <motion.span className="bala__relleno" initial={false} animate={{ width: pct(ventas, tope) }} transition={PASO_CAMBIO} />
        <span className="bala__juntas" style={{ '--pieza': pct(valorDePieza(tope, compacta ? 12 : 40), tope) }} />
        {cuotas.map((n) => <span key={n} className="bala__marca" style={{ insetInlineStart: pct(n, tope) }} />)}
      </div>
      {!compacta && (
        <>
          {/* Nivel 1 se escribe hacia la izquierda de su marca y nivel 2 hacia la derecha: nunca se tocan. */}
          <div className="bala__escala" aria-hidden="true">
            <span className="bala__nivel bala__nivel--1" style={{ insetInlineStart: pct(n1, tope) }}>Nivel 1<strong>{solesCompacto(n1)}</strong></span>
            {n2 && <span className="bala__nivel bala__nivel--2" style={{ insetInlineStart: pct(n2, tope) }}>Nivel 2<strong>{solesCompacto(n2)}</strong></span>}
          </div>
          <p className="bala__pie">{textoCuota(situacion)}</p>
        </>
      )}
    </div>
  );
}

/**
 * Recta de precios: dónde quedó el precio de venta frente al precio real y al mínimo.
 */
export function ComparadorPrecio({ venta, real, minimo }) {
  const valores = [venta, real, minimo].filter((v) => v !== null && v !== undefined);
  if (valores.length < 2) return null;
  const lo = Math.min(...valores);
  const hi = Math.max(...valores);
  const margen = Math.max((hi - lo) * 0.25, hi * 0.03, 1);
  const a = lo - margen;
  const b = hi + margen;
  const pos = (v) => pct(v - a, b - a);
  const bajoReal = real !== null && venta < real;
  const conMinimo = minimo !== null && minimo !== undefined;
  const bajoMinimo = conMinimo && venta < minimo;
  const iguales = conMinimo && minimo === real;
  // Si las dos marcas están cerca, cada rótulo va hacia su lado para que no se pisen.
  const cerca = conMinimo && real !== null && !iguales && Math.abs(real - minimo) / (b - a) < 0.25;
  const lado = (v, otro) => (cerca ? ` comparador__rotulo--${v < otro ? 'izquierda' : 'derecha'}` : '');
  const tono = bajoMinimo ? 'negativo' : bajoReal ? 'pendiente' : 'listo';
  const texto = bajoMinimo ? 'Por debajo del precio mínimo' : bajoReal ? 'Por debajo del precio real' : 'Igual o por encima del precio real';
  return (
    <figure className="comparador">
      <figcaption className="comparador__titulo">
        <span className={`punto tono-dato--${tono}`} aria-hidden="true" />{texto}
      </figcaption>
      {/* Cada hito agrupa su marca y su rótulo: el rótulo nunca queda dentro de una forma de color. */}
      <div className="comparador__recta" aria-hidden="true">
        {conMinimo && !iguales && (
          <span className="comparador__hito" style={{ insetInlineStart: pos(minimo) }}>
            <span className="comparador__marca comparador__marca--minimo" />
            <span className={`comparador__rotulo comparador__rotulo--abajo${lado(minimo, real)}`}>Mínimo<br />{soles(minimo)}</span>
          </span>
        )}
        {real !== null && (
          <span className="comparador__hito" style={{ insetInlineStart: pos(real) }}>
            <span className="comparador__marca comparador__marca--real" />
            <span className={`comparador__rotulo comparador__rotulo--abajo${lado(real, minimo)}`}>{iguales ? 'Real y mínimo' : 'Real'}<br />{soles(real)}</span>
          </span>
        )}
        <span className="comparador__hito" style={{ insetInlineStart: pos(venta) }}>
          <span className={`comparador__punto tono-dato--${tono}`} />
          <span className="comparador__rotulo comparador__rotulo--arriba">Venta {soles(venta)}</span>
        </span>
      </div>
    </figure>
  );
}

/**
 * Precios en una misma escala, uno por fila: su nombre, su punto y su monto. La raya vertical es el
 * precio de venta, así se ve de un vistazo cuáles quedan por encima y cuáles por debajo.
 * filas: [{ id, nombre, nota?, valor, tono, fuerte? }]
 * otras: { nombre, valores } precios de otras ventas, en una fila propia, o null
 */
export function EscalaPrecios({ etiqueta, venta, filas, otras }) {
  const todos = [venta, ...filas.map((f) => f.valor), ...(otras?.valores ?? [])];
  const [lo, hi] = [Math.min(...todos), Math.max(...todos)];
  const margen = Math.max((hi - lo) * 0.08, 1);
  const pos = (v) => ({ insetInlineStart: pct(v - lo + margen, hi - lo + margen * 2) });
  const [min, max] = otras ? [Math.min(...otras.valores), Math.max(...otras.valores)] : [];
  // Un punto por precio distinto: repetirlos no agrega nada y con miles de ventas pesa.
  const puntos = otras ? [...new Set(otras.valores)] : [];
  return (
    <ul className="escala" aria-label={etiqueta}>
      {filas.map((f) => (
        <li key={f.id} className={cx('escala__fila', f.fuerte && 'escala__fila--fuerte')}>
          <span className="escala__nombre">{f.nombre}{f.nota && <span className="nota">{f.nota}</span>}</span>
          <span className="escala__pista" aria-hidden="true"><i className="escala__venta" style={pos(venta)} /><i className={`escala__punto tono-dato--${f.tono}`} style={pos(f.valor)} /></span>
          <strong className="escala__valor">{soles(f.valor)}</strong>
        </li>
      ))}
      {otras && (
        <li className="escala__fila">
          <span className="escala__nombre">{otras.nombre}</span>
          <span className="escala__pista" aria-hidden="true"><i className="escala__venta" style={pos(venta)} />{puntos.map((v) => <i key={v} className="escala__punto escala__punto--otra" style={pos(v)} />)}</span>
          <strong className="escala__valor">{min === max ? soles(min) : `${soles(min)} a ${numero(max / 100)}`}</strong>
        </li>
      )}
    </ul>
  );
}

/** Icono de la tarjeta en un cuadro suave del color de la marca; decorativo. */
export function Insignia({ icono: Icono }) {
  return <span className="insignia" aria-hidden="true"><Icono className="icono" /></span>;
}

/** Cifra principal con su explicación corta. */
export function Heroe({ etiqueta, valor, icono, children }) {
  return (
    <div className="heroe">
      <p className="heroe__etiqueta">{icono && <Insignia icono={icono} />}{etiqueta}</p>
      <p className="heroe__valor">{valor}</p>
      {children && <div className="heroe__detalle">{children}</div>}
    </div>
  );
}

export { plural, porcentajeTexto };

/** Fila que se ilumina cuando su monto cambia. */
function FilaLiquidacion({ monto, espera, ...resto }) {
  const fila = useRef(null);
  usePulso(fila, monto, 'fondo', espera);
  return <tr ref={fila} {...resto} />;
}

/**
 * Liquidación como estado de cuenta: una fila por concepto, con la barra de cascada
 * en la misma fila y el monto alineado. Subtotales y total resaltados.
 * Al cambiar un monto, las filas avanzan de arriba hacia abajo: el concepto, el subtotal y el total.
 */
export function EstadoLiquidacion({ filas, etiqueta = 'Liquidación', detalles = {} }) {
  const tramos = tramosCascada(filas);
  const { cero: origen, barras } = escalaCascada(tramos);
  return (
    <table className="liq" aria-label={etiqueta}>
      <thead className="solo-lectores">
        <tr><th scope="col">Concepto</th><th scope="col">Proporción</th><th scope="col">Monto</th></tr>
      </thead>
      <tbody>
        {tramos.map((t, i) => {
          const cero = !t.completo && t.monto === 0;
          const tono = t.tipo === 'total' ? 'total' : t.completo ? 'subtotal' : t.monto < 0 ? 'negativo' : 'magnitud';
          return (
            <FilaLiquidacion key={t.codigo} monto={t.monto} espera={i * ENTRE_CONCEPTOS} className={cx('liq__fila', `liq__fila--${t.tipo}`, cero && 'liq__fila--cero')}>
              <th scope="row" className="liq__concepto">
                {t.nombre}
                {(detalles[t.codigo] || t.tipo === 'porcentaje') && <span className="liq__detalle">{detalles[t.codigo] ?? `${t.porcentaje} % del subtotal`}</span>}
              </th>
              <td className="liq__grafico" aria-hidden="true">
                <span className="liq__pista">
                  {/* Con un saldo negativo, la raya señala el cero: a su izquierda, lo que se debe. */}
                  {origen > 0 && <i className="liq__cero" style={{ insetInlineStart: pct(origen, 1) }} />}
                  {!cero && (
                    <motion.span className={`liq__barra tono-dato--${tono}`} initial={false}
                      animate={{ width: pct(barras[i].largo, 1), insetInlineStart: pct(barras[i].inicio, 1) }} transition={{ ...PASO_CAMBIO, delay: i * ENTRE_CONCEPTOS }} />
                  )}
                </span>
              </td>
              <td className={cx('liq__monto', t.monto < 0 && 'liq__monto--negativo')}><CifraAnimada valor={t.monto} formato={soles} retraso={i * ENTRE_CONCEPTOS} /></td>
            </FilaLiquidacion>
          );
        })}
      </tbody>
    </table>
  );
}
