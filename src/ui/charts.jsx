// Gráficos. Los de ejes usan Recharts, con tooltip al pasar el mouse y colores y medidas de los tokens.
// Al abrir la pantalla las barras se descubren desde su base (styles/movimiento.css). El texto usa tintas; el color va en las marcas.

import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { situacionCuota } from '../domain/analisis.js';
import { marcasDeEje, valorDePieza } from '../domain/piezas.js';
import { fecha, fechaCorta, porcentajeTexto, soles, solesCompacto, textoCuota } from '../lib/formato.js';
import { IconIr } from '../lib/icons.js';
import { useColores, useMedidas } from '../lib/tokens.js';
import { partirEnLineas } from '../lib/texto.js';

function Globo({ titulo, filas }) {
  return (
    <div className="globo">
      <p className="globo__titulo">{titulo}</p>
      {filas.map(([etiqueta, valor, color]) => (
        <p key={etiqueta} className="globo__fila">
          <span className="leyenda__muestra" style={color ? { background: color } : { visibility: 'hidden' }} aria-hidden="true" />
          <span>{etiqueta}</span>
          <strong>{valor}</strong>
        </p>
      ))}
    </div>
  );
}

const ejeTexto = (c, m) => ({ fill: c['tinta-2'], fontSize: m.pie });

/** Etiqueta del eje de nombres: varias líneas centradas en la fila, sin pisarse. Empieza donde el título de la tarjeta. */
function EtiquetaNombre({ y, payload, ancho, c, m }) {
  const lineas = partirEnLineas(payload.value, ancho - m.espacio3, m.pie);
  const alto = m.pie * 1.25;
  return (
    <text x={0} y={y} fill={c['tinta-2']} fontSize={m.pie}>
      {lineas.map((l, i) => (
        <tspan key={l} x={0} dy={i === 0 ? -((lineas.length - 1) * alto) / 2 + m.pie * 0.35 : alto}>{l}</tspan>
      ))}
    </text>
  );
}

/**
 * Barras horizontales con valor escrito al final. Una sola serie: sin leyenda.
 * Si una barra lleva a otra pantalla, toda su fila es un botón.
 * items: [{ id, nombre, valor, texto, detalle?, tono?, onClick? }]
 */
export function GraficoBarras({ items, tono = 'magnitud', etiqueta, vacio }) {
  const max = Math.max(0, ...items.map((i) => Math.abs(i.valor)));
  // Con todo en cero no hay nada que comparar: se dice la causa en lugar de dibujar barras vacías.
  if (!max) return vacio ?? null;
  return (
    <ul className="barras" aria-label={etiqueta}>
      {items.map((i) => {
        const Fila = i.onClick ? 'button' : 'div';
        return (
          <li key={i.id}>
            <Fila {...(i.onClick ? { type: 'button', onClick: i.onClick } : {})} className={`barras__fila${i.onClick ? ' barras__fila--accion' : ''}`}>
              <span className="barras__nombre">{i.nombre}{i.detalle && <span className="nota">{i.detalle}</span>}</span>
              <span className="barras__pista" aria-hidden="true">
                {i.valor !== 0 && <span className={`barras__barra tono-dato--${i.tono ?? tono}`} style={{ inlineSize: `${(Math.abs(i.valor) / max) * 100}%` }} />}
              </span>
              <strong className="barras__valor">{i.texto}</strong>
              {i.onClick && <IconIr className="icono barras__flecha" aria-hidden="true" />}
            </Fila>
          </li>
        );
      })}
    </ul>
  );
}

/** Columnas de ventas por día del periodo. */
export function GraficoVentasDia({ dias }) {
  const c = useColores();
  const m = useMedidas();
  const marcas = marcasDeEje(Math.max(0, ...dias.map((d) => d.ventas)), { cubrir: true });
  // Una fecha cada cinco días: la misma distancia entre todas. Sin año, que está en el nombre del periodo y no cabe en el eje.
  const fechas = dias.filter((_, i) => i % 5 === 0).map((d) => d.fecha);
  return (
    <div className="grafico grafico--alto">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dias} margin={{ top: m.espacio2, right: m.espacio2, bottom: 0, left: m.espacio2 }} barCategoryGap={m.espacio1}>
          <CartesianGrid vertical={false} stroke={c.borde} />
          <XAxis dataKey="fecha" tickFormatter={(f) => fechaCorta(f, Number(f.slice(0, 4)))} tick={ejeTexto(c, m)} tickLine={false}
            axisLine={{ stroke: c['borde-fuerte'] }} ticks={fechas} interval={0} />
          <YAxis domain={[0, marcas.at(-1)]} ticks={marcas} tickFormatter={solesCompacto} tick={ejeTexto(c, m)} tickLine={false} axisLine={false} width={m.ejeValores} />
          <Tooltip cursor={{ fill: c['superficie-2'] }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const d = payload[0].payload;
            return <Globo titulo={fecha(d.fecha)} filas={[['Ventas del día', soles(d.ventas), c['dato-magnitud']], ['Acumulado del periodo', soles(d.acumulado)]]} />;
          }} />
          <Bar dataKey="ventas" fill={c['dato-magnitud']} radius={[m.radioPieza, m.radioPieza, 0, 0]} maxBarSize={m.columnaGrafico} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Una fila del gráfico de cuotas: tramos de fondo por nivel, barra de ventas y la situación escrita. */
function FilaCuota({ y, height, background, payload, max, pieza, c, m }) {
  if (!background) return null;
  const x0 = background.x;
  const k = background.width / max;
  const [n1, n2] = payload.cuotas;
  const medio = y + height / 2;
  const pista = Math.round(height * 0.56);
  const yPista = medio - pista / 2;
  // Una junta cada «pieza» soles, sobre la pista y sobre lo vendido: el largo se puede contar.
  const juntas = Array.from({ length: Math.ceil(max / pieza) - 1 }, (_, i) => (i + 1) * pieza);
  const textoX = x0 + background.width + m.espacio4;
  const tramos = n1
    ? [[0, n1, c['zona-base']], [n1, n2 ?? max, c['zona-nivel-1']], ...(n2 ? [[n2, max, c['zona-nivel-2']]] : [])]
    : [[0, max, c['zona-base']]];
  return (
    <g role="link" tabIndex={0} className="cuota-fila" aria-label={`Ver a ${payload.nombre}`} onClick={payload.onClick}
      onKeyDown={(e) => { if (e.key === 'Enter') payload.onClick(); }}>
      {/* Toda la fila responde, también el nombre y la situación escrita. */}
      <rect className="cuota-fila__zona" x={-m.espacio2} y={y - m.espacio1} width={textoX + m.textoCuota - m.espacio4} height={height + m.espacio2} rx={m.radioInterior} />
      <g style={{ clipPath: 'inset(0 round var(--radio-interior))' }}>
        {tramos.map(([a, b, color], i) => (
          <rect key={i} x={x0 + a * k} y={yPista} width={Math.max(0, (Math.min(b, max) - a) * k)} height={pista} fill={color} />
        ))}
        <rect x={x0} y={yPista} width={Math.max(2, payload.ventas * k)} height={pista} fill={c['dato-total']} />
        {juntas.map((v) => <rect key={v} x={x0 + v * k - 1} y={yPista} width={2} height={pista} fill={c['superficie-1']} />)}
      </g>
      {payload.cuotas.map((n, i) => (
        <rect key={i} x={x0 + n * k - 1} y={yPista - m.espacio1} width={2} height={pista + m.espacio2} fill={c['tinta-1']} stroke={c['superficie-1']} strokeWidth={2} paintOrder="stroke" />
      ))}
      <text x={textoX} y={medio} dominantBaseline="middle" fontSize={m.nota} fontWeight={m.pesoFuerte} fill={c['tinta-1']}>
        {payload.cuotas.length ? porcentajeTexto(payload.avance) : 'Sin cuota'}
      </text>
      <text x={textoX + m.espacio9 + m.espacio1} y={medio} dominantBaseline="middle" fontSize={m.pie} fill={c['tinta-2']}>
        {payload.cuotas.length ? textoCuota(payload.situacion) : ''}
      </text>
    </g>
  );
}

/**
 * Ventas de cada vendedor frente a su cuota, todos en la misma escala.
 * filas: [{ id, nombre, ventas, cuotas: [n1, n2], avance, nivelConcedido?, onClick }]
 */
export function GraficoCuotas({ filas }) {
  const c = useColores();
  const m = useMedidas();
  const datos = filas
    .map((f) => ({ ...f, situacion: situacionCuota(f.ventas, f.cuotas, f.nivelConcedido) }))
    .sort((a, b) => (b.cuotas.length > 0) - (a.cuotas.length > 0) || (b.avance ?? 0) - (a.avance ?? 0));
  const max = Math.max(1, ...datos.map((d) => Math.max(d.ventas, d.cuotas.at(-1) ?? 0))) * 1.08;
  const pieza = valorDePieza(max, 40);
  return (
    <div className="grafico-cuotas">
      <ul className="leyenda" aria-label="Leyenda">
        <li><span className="leyenda__muestra leyenda__muestra--barra" style={{ background: c['dato-total'] }} aria-hidden="true" />Ventas del periodo</li>
        <li><span className="leyenda__muestra" style={{ background: c['zona-base'] }} aria-hidden="true" />Hasta el nivel 1</li>
        <li><span className="leyenda__muestra" style={{ background: c['zona-nivel-1'] }} aria-hidden="true" />Entre el nivel 1 y el 2</li>
        <li><span className="leyenda__muestra" style={{ background: c['zona-nivel-2'] }} aria-hidden="true" />Sobre el nivel 2</li>
        <li>Cada pieza representa {solesCompacto(pieza)}</li>
      </ul>
      <div className="grafico" role="group"
        aria-label={`Avance de cuota. ${datos.map((d) => `${d.nombre}: ${d.cuotas.length ? porcentajeTexto(d.avance) : 'sin cuota'}, ${textoCuota(d.situacion)}`).join('. ')}`}
        style={{ blockSize: `calc(${datos.length} * var(--alto-cta) * 1.25 + var(--espacio-7))` }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} layout="vertical" margin={{ top: 0, right: m.textoCuota, bottom: 0, left: 0 }} barCategoryGap={m.espacio3}>
            <XAxis type="number" domain={[0, max]} tickFormatter={solesCompacto} tick={ejeTexto(c, m)} tickLine={false}
              axisLine={{ stroke: c['borde-fuerte'] }} ticks={marcasDeEje(max)} />
            <YAxis type="category" dataKey="nombre" width={m.ejeNombres} tickLine={false} axisLine={false} interval={0}
              tick={<EtiquetaNombre ancho={m.ejeNombres} c={c} m={m} />} />
            <Tooltip cursor={{ fill: c['superficie-2'] }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload;
              return (
                <Globo titulo={d.nombre} filas={[
                  ['Ventas', soles(d.ventas), c['dato-total']],
                  ...(d.cuotas[0] ? [['Cuota nivel 1', soles(d.cuotas[0]), c['zona-nivel-1']]] : []),
                  ...(d.cuotas[1] ? [['Cuota nivel 2', soles(d.cuotas[1]), c['zona-nivel-2']]] : []),
                  ['Situación', textoCuota(d.situacion)],
                ]} />
              );
            }} />
            <Bar dataKey="ventas" background={{ fill: 'transparent' }} isAnimationActive={false}
              shape={(props) => <FilaCuota {...props} max={max} pieza={pieza} c={c} m={m} />} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
