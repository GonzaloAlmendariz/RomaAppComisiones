// Preguntas de la revisión: responde sobre la compra abierta y, aparte, busca en todas las ventas del periodo.

import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { faltaRevisar } from '../domain/calculo.js';
import { compraCompleta, compraDe, liquidacionDe, reglaDe } from '../domain/compras.js';
import { preguntarVentas } from '../lib/buscarVentas.js';
import { cantidad, enLista, fecha, nombrePropio, nombreUnidad, plural, soles } from '../lib/formato.js';
import { IconBuscar, IconIr } from '../lib/icons.js';
import { useDatos } from '../store/DatosContext.jsx';
import { BarraDeMonto, Comparacion, Cobertura, PiezasRevisadas, ReglaDePrecio } from '../ui/dibujos.jsx';
import { PanelLateral, Segmentado } from '../ui/formulario.jsx';
import { Boton, Chip } from '../ui/ui.jsx';
import { BalaCuota, BarraSegmentada } from '../ui/viz.jsx';
import { Antecedentes } from './antecedentes.jsx';
import { Balance, clienteDe, cuenta, detener, nombreDe, PagoDeLaCompra, useCuentaDeLaCompra, veredicto } from './compra.jsx';
import { EfectoDelCaso } from './datosDelCaso.jsx';
import { comparacionDe, repartoDe } from './dibujosCompra.js';
import { gruposDePreguntas, normalizar, preguntarPorCompra } from './preguntasCompra.js';
import { resumenDeVenta } from './textosCaso.js';

const TOPE = 25;
const PAUSA = 250;
const contra = (monto) => (monto < 0 ? 'compra__contra' : undefined);

/** Los tres primeros productos, sin repetir el que figura en dos documentos. */
const nombresDe = (lineas) => {
  const nombres = [...new Set(lineas.map((l) => l.descripcion))];
  return enLista([...nombres.slice(0, 3), ...(nombres.length > 3 ? [`${nombres.length - 3} más`] : [])]);
};

/** Búsquedas que tienen resultado en este periodo. */
function sugerencias(calculo) {
  const hay = (f) => calculo.lineas.some(f);
  return [
    'Compras que no se compensan',
    '¿Quién vendió por debajo del precio real?',
    hay((l) => l.precioReal === null && l.precioVenta > 0) && 'Productos sin precio real',
    hay((l) => l.precioVenta === 0) && 'Obsequios y ventas a precio cero',
    'Compras con varias boletas',
    hay((l) => l.tipoDoc === 'NC') && 'Devoluciones',
    '¿Cómo corrijo un precio?',
  ].filter(Boolean);
}

/** El dibujo de una respuesta o de una de sus filas. */
function Dibujo({ d, compra, liq }) {
  switch (d?.tipo) {
    case 'comparacion': { const datos = comparacionDe(compra); return datos && <Comparacion datos={datos} detalle />; }
    case 'regla': return <ReglaDePrecio {...d} />;
    case 'cobertura': return <Cobertura {...d} />;
    case 'piezas': return <PiezasRevisadas {...d} />;
    case 'monto': return <BarraDeMonto parte={d.parte} />;
    case 'balance': return <Balance monto={d.monto} maximo={d.maximo} />;
    case 'cuota': return liq?.cuotas?.some((c) => c > 0) ? <div className="respuesta__cuota"><p className="nota">Ventas del vendedor frente a su cuota</p><BalaCuota ventas={liq.ventas} cuotas={liq.cuotas} nivelConcedido={liq.cuota?.nivelConcedido} /></div> : null;
    default: return null;
  }
}

/** Cuánto cubriría otra compra de lo que falta en la abierta. */
const siSeUnen = (falta, c) => { const monto = Math.min(falta, c.resultado); return { total: falta, falta: falta - monto, partes: [{ id: c.clave, nombre: 'Lo cubre esta compra', monto }] }; };

/**
 * Una compra hallada, con los productos que cumplen lo que se pidió.
 * @param porCubrir  lo que falta compensar en la compra abierta, si esta podría cubrirlo
 */
function Hallazgo({ c, abierta, porCubrir, onAbrir }) {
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
      {porCubrir > 0 && c.resultado > 0 && <div className="hallazgo__dibujo"><Cobertura titulo="Si se unen, por cubrir" datos={siSeUnen(porCubrir, c)} /></div>}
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

/** Pasos de la guía de uso, si se pregunta cómo hacer algo. */
function Tareas({ tareas, periodo }) {
  const { pathname, search } = useLocation();
  if (!tareas.length) return null;
  return (
    <section className="respuesta">
      <h3>Pasos en la guía de uso</h3>
      <ul className="respuesta__tareas">{tareas.map((t) => <li key={t.id}><div><strong>{t.titulo}</strong><p className="nota">{t.resumen}</p></div><Link className="boton boton--secundario" to={`/guia?${new URLSearchParams({ tarea: t.id, periodo: periodo.id, desde: `${pathname}${search}` })}`} aria-label={`Ver los pasos de ${t.titulo}`}><span>Ver los pasos</span></Link></li>)}</ul>
    </section>
  );
}

const Opciones = ({ opciones, onElegir }) => <ul className="respuesta__opciones">{opciones.map((t) => <li key={t}><Boton onClick={() => onElegir(t)}>{t}</Boton></li>)}</ul>;

/** Las preguntas por grupo. Con una respuesta a la vista van las del mismo grupo y las demás se piden. */
function PreguntasPorGrupo({ grupos, grupo, pregunta, onElegir }) {
  const [todas, setTodas] = useState(false);
  // La que se acaba de responder no se repite, aunque se haya escrito sin tildes ni signos.
  const hecha = normalizar(pregunta);
  const demas = grupos.map((g) => ({ ...g, preguntas: g.preguntas.filter((t) => normalizar(t) !== hecha) })).filter((g) => g.preguntas.length);
  const cerca = demas.filter((g) => g.id === grupo);
  const cortas = Boolean(grupo) && !todas;
  return (
    <section className="respuesta">
      {(!cortas || cerca.length > 0) && <h3>{grupo ? 'Otras preguntas' : 'Preguntas de esta compra'}</h3>}
      <div className="respuesta__grupos">
        {(cortas ? cerca : demas).map((g) => <section key={g.id} aria-label={g.titulo}><h4>{g.titulo}</h4><Opciones opciones={g.preguntas} onElegir={onElegir} /></section>)}
      </div>
      {cortas && <div><Boton onClick={() => setTodas(true)}>Ver todas las preguntas</Boton></div>}
    </section>
  );
}

/** Lo que cambiaría en la compra y en el pago, sin guardarlo. */
function EfectoDelSupuesto({ filas }) {
  return (
    <table className="respuesta__tabla">
      <thead><tr><th scope="col">Dato</th><th scope="col" className="fin">Ahora</th><th scope="col" className="fin">Con el cambio</th></tr></thead>
      <tbody>{filas.map((f) => <tr key={f.nombre}><th scope="row">{f.nombre}</th><td className="fin">{f.antes}</td><td className={`fin ${f.negativo ? 'compra__contra' : ''}`}>{f.igual ? 'Sin cambio' : <strong>{f.despues}</strong>}</td></tr>)}</tbody>
    </table>
  );
}

/** Lo que se contesta sobre la compra abierta. */
function RespuestaCompra({ r, linea, periodo, calculo, onAbrir }) {
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  const pago = useCuentaDeLaCompra(compra, calculo);
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const x = r.respuesta;
  const reparto = x.pago && repartoDe(pago);
  const liq = liquidacionDe(calculo, compra.primera);
  return (
    <>
      <section className="respuesta">
        {(x.titulo || x.veredicto) && <h3>{x.titulo ?? v.titulo}</h3>}
        {x.veredicto && <p>{[v.montos, v.texto].filter(Boolean).join(' ')}</p>}
        {x.texto && <p>{x.texto}</p>}
        <Dibujo d={x.dibujo} compra={compra} liq={liq} />
        {x.comparacion && <EfectoDelSupuesto filas={x.comparacion} />}
        {x.efecto && <EfectoDelCaso linea={x.efecto} periodo={periodo} calculo={calculo} nombre={nombrePropio(x.efecto.nombreVendedor)} />}
        {x.antecedentes && <Antecedentes linea={x.antecedentes} periodo={periodo} />}
        {x.filas?.length > 0 && <ul className="respuesta__productos">{x.filas.map((f) => <li key={f.id}><strong>{f.titulo}</strong>{f.valor !== null && <span className={f.negativo ? 'compra__contra' : undefined}>{f.valor}</span>}<p>{f.texto}</p>{f.dibujo && <div className="respuesta__dibujo"><Dibujo d={f.dibujo} compra={compra} liq={liq} /></div>}</li>)}</ul>}
        {x.nota && <p className="nota">{x.nota}</p>}
        {x.cifras && <dl className="venta-detalle__datos">{x.cifras.map(([n, d]) => <div key={n}><dt>{n}</dt><dd>{d}</dd></div>)}</dl>}
        {reparto && <div className="respuesta__reparto"><p>De {soles(pago.terminos[0].valor)} de comisión</p><BarraSegmentada segmentos={reparto} etiqueta="Reparto de la comisión" formato={soles} /></div>}
        {x.pago && (pago ? <PagoDeLaCompra op={pago} /> : <p>Esta compra no suma un pago: es una devolución, una venta Provis o está excluida.</p>)}
      </section>
      {x.compras && (
        <section className="respuesta">
          {x.tituloCompras && <h3>{x.tituloCompras}</h3>}
          <ul className="hallazgos">{x.compras.map((c) => <Hallazgo key={c.clave} c={c} porCubrir={x.porCubrir} onAbrir={onAbrir} />)}</ul>
        </section>
      )}
    </>
  );
}

/** Cuántas compras se compensan, a cuántas les falta y cuántas no tienen nada bajo el precio real. */
const porResultado = (compras) => {
  const cuantas = (f) => compras.filter(f).length;
  return [
    { id: 'falta', nombre: 'Les falta compensar', valor: cuantas((c) => c.falta > 0), tono: 'negativo' },
    { id: 'compensa', nombre: 'Se compensan', valor: cuantas((c) => !c.falta && c.enContra > 0), tono: 'listo' },
    { id: 'nada', nombre: 'Nada bajo el precio real', valor: cuantas((c) => !c.falta && !c.enContra), tono: 'magnitud' },
  ];
};

function Respuesta({ r, periodo, calculo, linea, onPreguntar, onAbrir }) {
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
      <Tareas tareas={r.tareas} periodo={periodo} />
      {r.tipo === 'compra' && <Explicacion key={r.compras[0].clave} compra={compraCompleta(calculo.lineas, r.compras[0].primera)} calculo={calculo} />}
      {r.tipo === 'pago' && <section className="respuesta"><h3>{nombrePropio(r.liquidacion.vendedor.nombre)}</h3><Cifras filas={[['Comisiones del periodo', soles(r.liquidacion.comisiones)], r.resumen.falta > 0 && ['Sin compensar', soles(r.resumen.falta), 'compra__contra'], ['Total a pagar', soles(r.liquidacion.totalAPagar), contra(r.liquidacion.totalAPagar)]]} /><Link to={`/vendedores/${r.liquidacion.codigoVendedor}?periodo=${periodo.id}`}>Ver liquidación</Link></section>}
      {r.tipo === 'precios' && <Precios productos={r.productos} />}
      {r.tipo === 'vendedores' && <Vendedores vendedores={r.vendedores} onPreguntar={(n) => onPreguntar(`${n} ${otras}`.trim())} />}
      {r.tipo === 'ventas' && <Cifras filas={cifrasDe(r.resumen)} />}
      {r.compras.length > 0 && r.tipo !== 'vendedores' && !(r.compras.length === 1 && r.compras[0].clave === abierta) && (
        <section className="respuesta">
          <h3>{plural(r.compras.length, 'compra', 'compras')}</h3>
          {r.compras.length > 1 && <BarraSegmentada segmentos={porResultado(r.compras)} etiqueta="Compras según su resultado" />}
          <ul className="hallazgos">{r.compras.slice(0, cuantas).map((c) => <Hallazgo key={c.clave} c={c} abierta={c.clave === abierta} onAbrir={onAbrir} />)}</ul>
          {r.compras.length > cuantas && <Boton onClick={() => setCuantas(cuantas + TOPE)}>{`Mostrar ${Math.min(TOPE, r.compras.length - cuantas)} más`}</Boton>}
        </section>
      )}
    </div>
  );
}

/**
 * Preguntas sobre la compra abierta y búsqueda en todo el periodo, en el mismo panel.
 * @returns { boton, preguntar(), panel }  «boton» busca en el periodo y «preguntar» abre las preguntas de la compra
 */
export function useBuscador({ periodo, calculo, linea = null, onAbrir }) {
  const { datos } = useDatos();
  const [abierto, setAbierto] = useState(false);
  const [enPeriodo, setEnPeriodo] = useState(false);
  const [texto, setTexto] = useState('');
  const [pregunta, setPregunta] = useState('');
  const sobreCompra = Boolean(linea) && !enPeriodo;
  const clave = linea && compraDe(linea);
  useEffect(() => { const espera = setTimeout(() => setPregunta(texto), PAUSA); return () => clearTimeout(espera); }, [texto]);
  const preguntar = (t) => { setTexto(t); setPregunta(t); };
  // Lo que se preguntó de una compra no vale para la siguiente.
  useEffect(() => { preguntar(''); }, [periodo.id, clave]);
  const abrir = (periodoEntero) => { if (periodoEntero !== enPeriodo) preguntar(''); setEnPeriodo(periodoEntero); setAbierto(true); };
  const hayCompra = Boolean(linea);
  useEffect(() => {
    const alPulsar = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('.panel, dialog[open]')) { e.preventDefault(); setEnPeriodo(!hayCompra); setAbierto(true); } };
    document.addEventListener('keydown', alPulsar);
    return () => document.removeEventListener('keydown', alPulsar);
  }, [hayCompra]);
  const deCompra = useMemo(() => (abierto && sobreCompra ? preguntarPorCompra(pregunta, { calculo, periodo, datos, linea }) : null), [abierto, sobreCompra, pregunta, calculo, periodo, datos, linea]);
  const dePeriodo = useMemo(() => (abierto && !sobreCompra ? preguntarVentas(pregunta, { calculo, linea }) : null), [abierto, sobreCompra, pregunta, calculo, linea]);
  const ideas = useMemo(() => (!abierto ? [] : sobreCompra ? gruposDePreguntas({ calculo, periodo, linea }) : sugerencias(calculo)), [abierto, sobreCompra, calculo, periodo, linea]);
  const compra = useMemo(() => (abierto && linea ? compraCompleta(calculo.lineas, linea) : null), [abierto, calculo, linea]);
  const cerrar = () => setAbierto(false);
  const irA = (id) => { setAbierto(false); onAbrir(id); };
  const campo = sobreCompra ? 'Pregunta' : 'Cliente, producto, documento, fecha o situación';
  const panel = (
    // El panel se dibuja aparte, pero sus gestos llegan por React a la pantalla que está detrás.
    <span onPointerDown={detener} onWheel={detener}>
      <PanelLateral abierto={abierto} ancho="amplio" titulo={sobreCompra ? 'Preguntas sobre la compra' : 'Búsqueda en el periodo'} onCerrar={cerrar} pie={<Boton onClick={cerrar}>Cerrar</Boton>}>
        <div className="buscador">
          <div className="buscador__ambito">
            {sobreCompra && compra && <p className="buscador__compra"><strong>{clienteDe(compra)}</strong><span className="nota">{fecha(compra.fecha)}, {enLista(compra.documentos.slice(0, 3).map((d) => nombreDe(d.ventas[0])))}, {plural(compra.ventas.length, 'producto', 'productos')}</span></p>}
            {linea && <Segmentado etiqueta="Buscar en" valor={sobreCompra ? 'compra' : 'periodo'} onCambio={(v) => setEnPeriodo(v === 'periodo')} opciones={[['compra', 'Esta compra'], ['periodo', 'Todo el periodo']]} />}
          </div>
          <form role="search" onSubmit={(e) => { e.preventDefault(); setPregunta(texto); }}>
            <label className="campo">
              <span className="campo__etiqueta">{campo}</span>
              <span className="filtro filtro--busqueda buscador__caja"><IconBuscar className="icono" aria-hidden="true" /><input type="search" data-foco maxLength={120} autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} /></span>
            </label>
          </form>
          {deCompra && (
            <div className="respuestas" aria-live="polite">
              {deCompra.fuera && <p><strong>{`"${enLista(deCompra.fuera)}" no está en esta compra.`}</strong></p>}
              {deCompra.tipo === 'nada' && !deCompra.fuera && !deCompra.tareas.length && <p><strong>No hay una respuesta para esa pregunta.</strong> Prueba con otras palabras o elige una de la lista.</p>}
              <Tareas tareas={deCompra.tareas} periodo={periodo} />
              {deCompra.respuesta && <RespuestaCompra key={pregunta} r={deCompra} linea={linea} periodo={periodo} calculo={calculo} onAbrir={irA} />}
              {deCompra.tipo === 'nada' && <div><Boton icono={IconBuscar} onClick={() => setEnPeriodo(true)}>Buscar en todo el periodo</Boton></div>}
              <PreguntasPorGrupo key={`${clave}|${pregunta}`} grupos={ideas} grupo={deCompra.grupo} pregunta={pregunta} onElegir={preguntar} />
            </div>
          )}
          {dePeriodo && (dePeriodo.tipo === 'vacio'
            ? <section className="respuesta"><h3>Ejemplos</h3><Opciones opciones={ideas} onElegir={preguntar} /></section>
            : <Respuesta key={pregunta} r={dePeriodo} periodo={periodo} calculo={calculo} linea={linea} onPreguntar={preguntar} onAbrir={irA} />)}
        </div>
      </PanelLateral>
    </span>
  );
  return {
    panel,
    preguntar: () => abrir(false),
    boton: <Boton icono={IconBuscar} onClick={() => abrir(true)} data-recorrido="buscador">Buscar en el periodo</Boton>,
  };
}
