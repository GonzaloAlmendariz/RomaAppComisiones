// Buscador de la revisión: responde preguntas sobre las ventas del periodo, dice qué entendió y lleva a cada compra.

import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { faltaRevisar } from '../domain/calculo.js';
import { compraDe, compraCompleta } from '../domain/compras.js';
import { preguntarVentas } from '../lib/buscarVentas.js';
import { cantidad, enLista, fecha, nombrePropio, nombreUnidad, plural, soles } from '../lib/formato.js';
import { IconBuscar, IconIr } from '../lib/icons.js';
import { PanelLateral } from '../ui/formulario.jsx';
import { Boton, Chip } from '../ui/ui.jsx';
import { clienteDe, cuenta, detener, liquidacionDe, nombreDe, reglaDe, useCuentaDeLaCompra, veredicto } from './compra.jsx';
import { resumenDeVenta } from './textosCaso.js';

const TOPE = 25;
const PAUSA = 250;
const contra = (monto) => (monto < 0 ? 'compra__contra' : undefined);

/** Los tres primeros productos, sin repetir el que figura en dos documentos. */
const nombresDe = (lineas) => {
  const nombres = [...new Set(lineas.map((l) => l.descripcion))];
  return enLista([...nombres.slice(0, 3), ...(nombres.length > 3 ? [`${nombres.length - 3} más`] : [])]);
};

/** Preguntas que ya tienen respuesta en este periodo, primero las de la compra abierta. */
function sugerencias(calculo, linea) {
  const hay = (f) => calculo.lineas.some(f);
  const nombre = linea && nombrePropio(linea.nombreVendedor).split(' ').slice(0, 2).join(' ');
  return [
    linea && '¿Por qué queda así esta compra?',
    linea && '¿A qué precio se vendió este producto?',
    linea && `¿Cuánto recibe ${nombre}?`,
    linea && `Compras de ${nombre} que no se compensan`,
    '¿Quién vendió por debajo del precio real?',
    hay((l) => l.precioReal === null && l.precioVenta > 0) && 'Productos sin precio real',
    hay((l) => l.precioVenta === 0) && 'Obsequios y ventas a precio cero',
    'Compras con varias boletas',
    hay((l) => l.tipoDoc === 'NC') && 'Devoluciones',
    '¿Cómo corrijo un precio?',
  ].filter(Boolean);
}

/** Una compra hallada, con los productos que cumplen lo que se pidió. */
function Hallazgo({ c, abierta, onAbrir }) {
  const destino = c.halladas.find(faltaRevisar) ?? c.halladas[0];
  const falta = c.ventas.filter(faltaRevisar).length;
  return (
    <li className="hallazgo">
      <div>
        <strong>{clienteDe(c)}</strong>
        <span className="nota">{fecha(c.fecha)}, {c.documentos.length > 2 ? `${c.documentos.length} documentos` : enLista(c.documentos.map((d) => nombreDe(d.ventas[0])))}</span>
        <span className="nota">Vendedor: {nombrePropio(c.primera.nombreVendedor)}</span>
        <span>{nombresDe(c.halladas)}</span>
      </div>
      <dl>
        <dt>Sobreprecio</dt><dd className={contra(c.resultado)}>{soles(c.resultado)}</dd>
      </dl>
      <span className="hallazgo__estado">{falta ? <Chip tono="advertencia">{plural(falta, 'por revisar', 'por revisar')}</Chip> : <Chip tono="exito">Revisada</Chip>}</span>
      {abierta ? <span className="nota">Es la compra abierta</span> : <Boton icono={IconIr} className="boton--ir" onClick={() => onAbrir(destino.id)} aria-label={`Abrir la compra de ${clienteDe(c)}, ${fecha(c.fecha)}`}>Abrir compra</Boton>}
    </li>
  );
}

function Cifras({ filas }) {
  return <dl className="respuesta__cifras">{filas.filter(Boolean).map(([n, v, clase]) => <div key={n}><dt>{n}</dt><dd className={clase}>{v}</dd></div>)}</dl>;
}

const cifrasDe = (r) => [
  ['Compras', r.compras], ['Ventas', r.ventas], ['Vendido', soles(r.total)], ['Sobreprecio', soles(r.sobreprecio), contra(r.sobreprecio)],
  r.falta > 0 && ['Sin compensar', soles(r.falta), 'compra__contra'], ['Comisión', soles(r.comision)],
];

/** Por qué una compra queda como queda: el resultado y lo que aportó cada producto. */
function Explicacion({ compra, calculo }) {
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const pago = useCuentaDeLaCompra(compra, calculo);
  return (
    <section className="respuesta">
      <h3>{v.titulo}</h3>
      <p>{[v.montos, v.texto].filter(Boolean).join(' ')}</p>
      <ul className="respuesta__productos">
        {compra.ventas.map((l) => <li key={l.id}><strong>{l.descripcion}</strong><span className={cuenta(l) ? contra(l.sobreprecio) : undefined}>{!cuenta(l) ? 'No cuenta' : l.precioReal === null ? 'Sin comparar' : soles(l.sobreprecio)}</span><p>{resumenDeVenta(l, compra)}</p></li>)}
      </ul>
      <Cifras filas={[['Suma del sobreprecio', soles(compra.resultado), contra(compra.resultado)], pago && ['El vendedor recibe', soles(pago.resultado.valor), contra(pago.resultado.valor)]]} />
    </section>
  );
}

function Precios({ productos }) {
  return (
    <section className="respuesta">
      <h3>{productos.length === 1 ? 'Precio del producto' : `Precios de ${productos.length} productos`}</h3>
      <ul className="respuesta__productos">
        {productos.slice(0, 5).map((p) => (
          <li key={p.codigo}>
            <strong>{p.descripcion}</strong>
            <p>{p.minimo === p.maximo ? `Se vendió a ${soles(p.minimo)}` : `Se vendió entre ${soles(p.minimo)} y ${soles(p.maximo)}`}{p.unidad ? ` por ${nombreUnidad(p.unidad) === 'und.' ? 'unidad' : nombreUnidad(p.unidad)}` : ''}, en {plural(p.ventas, 'venta', 'ventas')}. {p.reales.length ? `Precio real: ${enLista(p.reales.map(soles))}.` : 'No tiene precio real.'}</p>
          </li>
        ))}
      </ul>
      {productos.length > 5 && <p className="nota">Y {productos.length - 5} más. Escribe más palabras del producto para verlo.</p>}
    </section>
  );
}

function Vendedores({ vendedores, onPreguntar }) {
  return (
    <section className="respuesta">
      <h3>{plural(vendedores.length, 'vendedor', 'vendedores')}</h3>
      <table className="respuesta__tabla">
        <thead><tr><th scope="col">Vendedor</th><th scope="col" className="fin">Compras</th><th scope="col" className="fin">Sobreprecio</th><th scope="col" className="fin">Sin compensar</th><th scope="col"><span className="solo-lectores">Acción</span></th></tr></thead>
        <tbody>{vendedores.map((v) => <tr key={v.codigo}><th scope="row">{v.nombre}</th><td className="fin">{cantidad(v.compras)}</td><td className={`fin ${contra(v.sobreprecio) ?? ''}`}>{soles(v.sobreprecio)}</td><td className="fin">{soles(v.falta)}</td><td className="fin"><Boton onClick={() => onPreguntar(v.nombre)} aria-label={`Ver las compras de ${v.nombre}`}>Ver compras</Boton></td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Respuesta({ r, periodo, calculo, linea, onPreguntar, onAbrir }) {
  const { pathname, search } = useLocation();
  const [cuantas, setCuantas] = useState(TOPE);
  const abierta = linea && compraDe(linea);
  // «Quién vendió bajo el precio real»: cada vendedor abre sus compras con las mismas condiciones.
  const otras = r.criterios.filter((c) => !/^(Vendedor|Compra abierta)/.test(c)).map((c) => c.replace(/^[^:]+: /, '').toLowerCase()).join(' ');
  return (
    <div className="respuestas" aria-live="polite">
      {r.criterios.length > 0 && <div className="respuesta__entendido"><span className="nota">Búsqueda</span>{r.criterios.map((c) => <Chip key={c} tono="info">{c}</Chip>)}</div>}
      {r.desconocidas.length > 0 && <p className="nota">Sin resultados para {enLista(r.desconocidas.map((p) => `"${p}"`))}{r.compras.length ? '. Se buscó con lo demás.' : ' en las ventas del periodo.'}</p>}
      {r.tipo === 'nada' && !r.desconocidas.length && <p><strong>{r.criterios.length ? 'Ninguna venta cumple todo eso.' : 'No se entendió la pregunta.'}</strong> {r.criterios.length ? '' : 'Escribe un nombre, un producto, un documento, una fecha o una situación.'}</p>}
      {r.alternativas.length > 0 && <ul className="respuesta__opciones">{r.alternativas.map((a) => <li key={a.nombre}><Boton onClick={() => onPreguntar(a.nombre.replace(/[^:,]+: /g, ' '))}>{`${a.nombre}: ${plural(a.compras, 'compra', 'compras')}`}</Boton></li>)}</ul>}
      {r.tareas.length > 0 && (
        <section className="respuesta">
          <h3>Pasos en la guía de uso</h3>
          <ul className="respuesta__tareas">{r.tareas.map((t) => <li key={t.id}><div><strong>{t.titulo}</strong><p className="nota">{t.resumen}</p></div><Link className="boton boton--secundario" to={`/guia?${new URLSearchParams({ tarea: t.id, periodo: periodo.id, desde: `${pathname}${search}` })}`} aria-label={`Ver los pasos de ${t.titulo}`}><span>Ver los pasos</span></Link></li>)}</ul>
        </section>
      )}
      {r.tipo === 'compra' && <Explicacion key={r.compras[0].clave} compra={compraCompleta(calculo.lineas, r.compras[0].primera)} calculo={calculo} />}
      {r.tipo === 'pago' && <section className="respuesta"><h3>{nombrePropio(r.liquidacion.vendedor.nombre)}</h3><Cifras filas={[['Comisiones del periodo', soles(r.liquidacion.comisiones)], r.resumen.falta > 0 && ['Sin compensar', soles(r.resumen.falta), 'compra__contra'], ['Total a pagar', soles(r.liquidacion.totalAPagar), contra(r.liquidacion.totalAPagar)]]} /><Link to={`/vendedores/${r.liquidacion.codigoVendedor}?periodo=${periodo.id}`}>Ver liquidación</Link></section>}
      {r.tipo === 'precios' && <Precios productos={r.productos} />}
      {r.tipo === 'vendedores' && <Vendedores vendedores={r.vendedores} onPreguntar={(n) => onPreguntar(`${n} ${otras}`.trim())} />}
      {r.tipo === 'ventas' && <Cifras filas={cifrasDe(r.resumen)} />}
      {r.compras.length > 0 && r.tipo !== 'vendedores' && !(r.compras.length === 1 && r.compras[0].clave === abierta) && (
        <section className="respuesta">
          <h3>{plural(r.compras.length, 'compra', 'compras')}</h3>
          <ul className="hallazgos">{r.compras.slice(0, cuantas).map((c) => <Hallazgo key={c.clave} c={c} abierta={c.clave === abierta} onAbrir={onAbrir} />)}</ul>
          {r.compras.length > cuantas && <Boton onClick={() => setCuantas(cuantas + TOPE)}>{`Mostrar ${Math.min(TOPE, r.compras.length - cuantas)} más`}</Boton>}
        </section>
      )}
    </div>
  );
}

/** Botón y atajo que abren el buscador. @returns { boton, abrir(pregunta), panel } */
export function useBuscador({ periodo, calculo, linea = null, onAbrir }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [pregunta, setPregunta] = useState('');
  useEffect(() => { const espera = setTimeout(() => setPregunta(texto), PAUSA); return () => clearTimeout(espera); }, [texto]);
  useEffect(() => { setTexto(''); setPregunta(''); }, [periodo.id]);
  useEffect(() => {
    const alPulsar = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('.panel, dialog[open]')) { e.preventDefault(); setAbierto(true); } };
    document.addEventListener('keydown', alPulsar);
    return () => document.removeEventListener('keydown', alPulsar);
  }, []);
  const preguntar = (t) => { setTexto(t); setPregunta(t); };
  const respuesta = useMemo(() => (abierto ? preguntarVentas(pregunta, { calculo, linea }) : null), [abierto, pregunta, calculo, linea]);
  const ideas = useMemo(() => (abierto ? sugerencias(calculo, linea) : []), [abierto, calculo, linea]);
  const cerrar = () => setAbierto(false);
  const panel = (
    // El panel se dibuja aparte, pero sus gestos llegan por React a la pantalla que está detrás.
    <span onPointerDown={detener} onWheel={detener}>
      <PanelLateral abierto={abierto} ancho="amplio" titulo="Buscar o preguntar" onCerrar={cerrar} pie={<Boton onClick={cerrar}>Cerrar</Boton>}>
        <div className="buscador">
          <form role="search" onSubmit={(e) => { e.preventDefault(); setPregunta(texto); }}>
            <label className="campo">
              <span className="campo__etiqueta">Pregunta, cliente, producto, documento o fecha</span>
              <span className="filtro filtro--busqueda buscador__caja"><IconBuscar className="icono" aria-hidden="true" /><input type="search" data-foco maxLength={120} autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} /></span>
            </label>
          </form>
          {respuesta?.tipo === 'vacio' ? (
            <section className="respuesta"><h3>Ejemplos</h3><ul className="respuesta__opciones">{ideas.map((t) => <li key={t}><Boton onClick={() => preguntar(t)}>{t}</Boton></li>)}</ul></section>
          ) : respuesta && <Respuesta key={pregunta} r={respuesta} periodo={periodo} calculo={calculo} linea={linea} onPreguntar={preguntar} onAbrir={(id) => { setAbierto(false); onAbrir(id); }} />}
        </div>
      </PanelLateral>
    </span>
  );
  return {
    panel,
    abrir: (t = '') => { if (t) preguntar(t); setAbierto(true); },
    boton: <Boton icono={IconBuscar} onClick={() => setAbierto(true)} data-recorrido="buscador">Buscar o preguntar</Boton>,
  };
}
