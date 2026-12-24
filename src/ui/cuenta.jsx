// Piezas para mostrar una cuenta: qué se multiplica por qué, con el nombre de cada número debajo.
// Los datos salen de domain/explicacion.js; aquí solo se dibujan.

import { cantidad, exacto, nombreUnidad, plural, soles } from '../lib/formato.js';
import { IconPasa } from '../lib/icons.js';

const cx = (...c) => c.filter(Boolean).join(' ');

/** Un número tal como entra en la operación, con todos sus decimales. */
export function valorTexto({ valor, tipo, unidad }) {
  if (valor === null || valor === undefined) return 'Sin dato';
  if (tipo === 'soles') return soles(valor);
  if (tipo === 'cantidad') return Number.isInteger(valor) ? cantidad(valor, unidad) : `${exacto(valor)} ${nombreUnidad(unidad)}`.trim();
  if (tipo === 'porcentaje') return `${String(valor).replace('.', ',')} %`;
  if (tipo === 'dias') return plural(valor, 'día', 'días');
  return exacto(valor);
}

/**
 * Una operación en forma de recibo: concepto, signo y monto, cada uno en su columna, y el resultado
 * bajo una raya. «pasos» permite decir de qué paso viene cada número.
 */
export function Operacion({ op, pasos = [] }) {
  const numeroDe = (id) => pasos.find((p) => p.id === id)?.numero;
  return (
    <dl className="operacion">
      {op.terminos.map((x, i) => (
        <div key={`${x.nombre}-${i}`} className="operacion__fila">
          <dt>{x.nombre}{numeroDe(x.de) && <span className="operacion__origen">Paso {numeroDe(x.de)}</span>}</dt>
          <dd><span className="operacion__signo">{x.operador}</span><span className="operacion__valor">{valorTexto(x)}</span></dd>
        </div>
      ))}
      <div className="operacion__fila operacion__fila--resultado">
        <dt>{op.resultado.nombre}{op.redondeado && <span className="operacion__redondeo">Redondeado al céntimo</span>}</dt>
        <dd><span className="operacion__signo">=</span><span className="operacion__valor">{valorTexto(op.resultado)}</span></dd>
      </div>
    </dl>
  );
}

/** Operaciones de un paso: una bajo otra con una flecha si el resultado entra en la siguiente, o lado a lado si son independientes. */
export function Operaciones({ operaciones, pasos, encadenadas = false }) {
  return (
    <div className={cx('operaciones', !encadenadas && operaciones.length > 1 && 'operaciones--pares')}>
      {operaciones.map((op, i) => (
        <div key={`${op.resultado.nombre}-${i}`} className="operaciones__una">
          {encadenadas && i > 0 && <IconPasa className="icono operaciones__flecha" aria-hidden="true" />}
          <Operacion op={op} pasos={pasos} />
        </div>
      ))}
    </div>
  );
}

/** La cuenta de una venta, del precio real a su comisión y su sobreprecio. pasos: explicarVenta(venta). */
export function CuentaVenta({ pasos }) {
  return (
    <section className="cuenta-venta" aria-label="Cálculo de la venta">
      <h3 className="region__titulo">Cálculo de la venta</h3>
      <ol className="cuenta-venta__pasos">
        {pasos.map((p, i) => (
          <li key={p.id} className="cuenta-venta__paso">
            <div className="cuenta-venta__cabecera">
              <span className="cuenta-venta__numero" aria-hidden="true">{i + 1}</span>
              <h4>{p.titulo}</h4>
              <strong>{valorTexto(p.resultado)}</strong>
            </div>
            {p.texto && <p className="nota">{p.texto}</p>}
            {p.operaciones.length > 0 && <Operaciones operaciones={p.operaciones} encadenadas />}
          </li>
        ))}
      </ol>
    </section>
  );
}
