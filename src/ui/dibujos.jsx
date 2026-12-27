// Gráficos para quien no acostumbra leerlos: dos barras que se comparan, una regla de precios y una diferencia que se cubre por
// partes. Son sobrios a propósito: sin ilustraciones ni adornos.
// Cada uno se entiende sin ejes ni leyendas aparte, y lleva sus montos escritos. Rojo y verde nunca van solos: también
// cambia el lugar, la trama o la palabra. Los datos salen de modules/dibujosCompra.js.

import { soles } from '../lib/formato.js';

const cx = (...c) => c.filter(Boolean).join(' ');

/**
 * Lo vendido bajo el precio real y sobre él, como dos barras que parten del mismo punto: la más larga manda.
 * @param datos    comparacionDe()
 * @param detalle  nombra los productos de cada barra
 */
export function Comparacion({ datos, detalle = false }) {
  const mayor = Math.max(datos.bajo.total, datos.sobre.total);
  return (
    <dl className={cx('comparacion', detalle && 'comparacion--detalle')}>
      {[['bajo', 'Bajo el precio real'], ['sobre', 'Sobre el precio real']].map(([id, nombre]) => {
        const { total, partes } = datos[id];
        return (
          <div key={id} className="comparacion__fila">
            <dt>{nombre}</dt>
            <dd className="comparacion__pista" aria-hidden="true">
              <span className={`comparacion__barra comparacion__barra--${id}`} style={{ inlineSize: `${(total / mayor) * 100}%` }}>{partes.map((p) => <i key={p.id} style={{ flexGrow: p.monto }} title={`${p.nombre}: ${soles(p.monto)}`} />)}</span>
            </dd>
            <dd className="comparacion__monto">{soles(total)}</dd>
            {detalle && partes.length > 0 && <dd className="comparacion__partes">{partes.map((p) => <span key={p.id}>{p.nombre} <strong>{soles(p.monto)}</strong></span>)}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

const lugar = (p) => (p < 45 ? { insetInlineStart: `${p}%` } : p > 55 ? { insetInlineEnd: `${100 - p}%` } : { insetInlineStart: `${p}%`, transform: 'translateX(-50%)' });

/**
 * Regla de precios: el de referencia al centro, lo más barato a la izquierda y lo más caro a la derecha.
 * @param marcas  enRegla()
 * @param centro, precio  { nombre, valor }
 * @param puntos  qué son los puntos, si los hay
 */
export function ReglaDePrecio({ marcas, centro, precio, puntos }) {
  const { posicion, otros } = marcas;
  const lado = posicion < 50 ? 'bajo' : 'sobre';
  return (
    <div className={cx('regla', puntos && 'regla--puntos')} role="img" aria-label={[`${centro.nombre} ${soles(centro.valor)}`, precio && `${precio.nombre} ${soles(precio.valor)}`, puntos].filter(Boolean).join('. ')}>
      <span className="regla__centro">{centro.nombre} <strong>{soles(centro.valor)}</strong></span>
      <span className="regla__extremo">Más barato</span>
      <span className="regla__pista">
        {precio && <i className={`regla__tramo regla__tramo--${lado}`} style={{ insetInlineStart: `${Math.min(50, posicion)}%`, inlineSize: `${Math.abs(posicion - 50)}%` }} />}
        <i className="regla__medio" />
        {otros.map((p) => <i key={p} className="regla__punto" style={{ insetInlineStart: `${p}%` }} />)}
        {precio && <i className={`regla__marca regla__marca--${posicion === 50 ? 'igual' : lado}`} style={{ insetInlineStart: `${posicion}%` }} />}
      </span>
      <span className="regla__extremo">Más caro</span>
      {precio && <span className="regla__precio"><span style={lugar(posicion)}>{precio.nombre} <strong>{soles(precio.valor)}</strong></span></span>}
      {puntos && <span className="regla__puntos"><i className="regla__punto" />{puntos}</span>}
    </div>
  );
}

/** Una diferencia y lo que la cubre: el verde llena la barra y lo rayado es lo que falta. */
export function Cobertura({ datos, titulo = 'Diferencia por cubrir' }) {
  const { total, falta, partes } = datos;
  return (
    <div className="cobertura">
      {titulo && <p className="cobertura__titulo">{titulo} <strong>{soles(total)}</strong></p>}
      <div className="cobertura__barra" aria-hidden="true">
        {partes.map((p) => <i key={p.id} style={{ flexGrow: p.monto }} title={`${p.nombre}: ${soles(p.monto)}`} />)}
        {falta > 0 && <i className="cobertura__falta" style={{ flexGrow: falta }} />}
      </div>
      <ul className="cobertura__partes">
        {partes.map((p) => <li key={p.id}><i className="cobertura__muestra" aria-hidden="true" /><span>{p.nombre}</span>{p.monto !== total && <> <strong>{soles(p.monto)}</strong></>}</li>)}
        {falta > 0 && <li><i className="cobertura__muestra cobertura__falta" aria-hidden="true" /><span>{falta === total ? 'Nada lo cubre' : 'Falta'}</span>{falta !== total && <> <strong>{soles(falta)}</strong></>}</li>}
      </ul>
    </div>
  );
}

/** Una pieza por producto: marcada si ya se revisó, vacía si falta. */
export function PiezasRevisadas({ hechas, faltan }) {
  return (
    <div className="piezas">
      <span className="piezas__fila" aria-hidden="true">{Array.from({ length: hechas + faltan }, (_, i) => <i key={i} className={i < hechas ? 'piezas__hecha' : undefined} />)}</span>
      <span><strong>{hechas}</strong> de <strong>{hechas + faltan}</strong> revisados</span>
    </div>
  );
}

/** Tamaño de un monto frente al mayor de la lista. */
export const BarraDeMonto = ({ parte }) => <span className="barra-monto" aria-hidden="true"><i style={{ inlineSize: `${parte * 100}%` }} /></span>;
