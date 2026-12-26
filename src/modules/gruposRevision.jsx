// Ventas que se resuelven juntas: bajo el precio real de un vendedor, devoluciones que coinciden con su venta y
// posibles Provis. Primero se dice el resultado, después los montos, y la persona confirma.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ESTADO_LINEA } from '../domain/calculo.js';
import { sumar } from '../domain/dinero.js';
import { devolucionesQueCoinciden, DIFERENCIA_ALTA, grupoBajoPrecio, vendedoresBajoPrecio } from '../domain/gruposRevision.js';
import { OBS } from '../domain/observaciones.js';
import { posiblesProvis } from '../domain/posiblesProvis.js';
import { CONCEPTO_PROVIS } from '../domain/reglas.js';
import { plural, porcentajeTexto, soles } from '../lib/formato.js';
import { IconComision, IconMarcarRevisada } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { descartarProvis, marcarProvis, marcarRevisada, registrar, todos } from '../store/mutators.js';
import { Boton } from '../ui/ui.jsx';
import { POSIBLES_PROVIS } from './antecedentes.jsx';

function Grupo({ titulo, children, acciones, ...resto }) {
  return (
    <section className="grupo-ventas" aria-label={titulo} {...resto}>
      <div className="grupo-ventas__texto"><h2>{titulo}</h2>{children}</div>
      <div className="grupo-ventas__acciones">{acciones}</div>
    </section>
  );
}

/** Vendedores con posibles Provis, en el orden de su código: Map(código → posibles). */
export function posiblesPorVendedor(datos, periodo, calculo) {
  const m = new Map();
  for (const p of posiblesProvis(datos, periodo, calculo.lineas)) m.set(p.linea.codigoVendedor, [...(m.get(p.linea.codigoVendedor) ?? []), p]);
  return new Map([...m].sort(([a], [b]) => a.localeCompare(b)));
}

function BajoPrecio({ grupo, vendedor, nombre, periodo, calculo, onHecho }) {
  const { mutate } = useDatos();
  const { ventas, diferencia, compensado, enContra, porDescontar, altas, productos, elegido } = grupo;
  const demas = enContra + diferencia; // «diferencia» es negativa
  const aceptar = () => {
    const ids = ventas.map((l) => l.id);
    mutate(todos(marcarRevisada(periodo.id, ids), registrar({ accion: 'aceptar-bajo-precio', lineas: ids })),
      { mensaje: `Marcaste como revisadas ${ids.length} ventas de ${nombre} bajo el precio real.`, pagos: { periodo, calculo, vendedor: { codigo: vendedor, nombre } } });
    onHecho();
  };
  return (
    <Grupo data-recorrido="grupo-bajo-precio" titulo={elegido !== undefined ? `A ${nombre} se le ${elegido ? `descuentan ${soles(elegido)}` : 'descuenta S/ 0,00'}, como en el Excel de comisiones` : porDescontar ? `A ${nombre} se le descontarían ${soles(porDescontar)}` : `Las compras de ${nombre} compensan sus ventas bajo el precio real`}
      acciones={<Boton variante="primario" icono={IconMarcarRevisada} onClick={aceptar}>Marcar las {ventas.length} como revisadas</Boton>}>
      <p>
        Estas {ventas.length} ventas suman {soles(diferencia)}{demas > 0 ? ` y otras de sus ventas, ${soles(-demas)}` : ''}. En esas compras, otros productos cubren {soles(compensado)}.
        {' '}Marcarlas no cambia el pago.
      </p>
      {altas > 0 && <p className="nota">{plural(altas, 'venta se revisa', 'ventas se revisan')} aparte, por estar más de {porcentajeTexto(DIFERENCIA_ALTA)} por debajo del precio real.</p>}
      {productos.map((p) => (
        <p key={p.codigo} className="grupo-ventas__alerta">
          {p.bajas} de las {p.ventas} ventas de {p.descripcion} están bajo el precio real. <Link to={rutaDe('productos', { periodo: periodo.id, producto: p.codigo })}>Comprobar su precio en la lista</Link>
        </p>
      ))}
    </Grupo>
  );
}

/** otras: las que no coinciden con su venta y quedan por revisar. */
function Devoluciones({ notas, otras, periodo, calculo, onHecho }) {
  const { mutate } = useDatos();
  const resta = sumar(notas.map((l) => l.comision));
  const aceptar = () => {
    const ids = notas.map((l) => l.id);
    mutate(todos(marcarRevisada(periodo.id, ids), registrar({ accion: 'aceptar-devoluciones', lineas: ids })),
      { mensaje: `Marcaste como ${ids.length === 1 ? 'revisada 1 devolución' : `revisadas ${ids.length} devoluciones`}.`, pagos: { periodo, calculo } });
    onHecho();
  };
  return (
    <Grupo data-recorrido="grupo-devoluciones" titulo={notas.length === 1 ? '1 devolución coincide con su venta' : `${notas.length} devoluciones coinciden con su venta`}
      acciones={<Boton variante="primario" icono={IconMarcarRevisada} onClick={aceptar}>{notas.length === 1 ? 'Marcarla como revisada' : `Marcar las ${notas.length} como revisadas`}</Boton>}>
      <p>
        {notas.length === 1 ? 'Tiene el mismo vendedor, producto y precio, y no devuelve' : 'Tienen el mismo vendedor, producto y precio, y no devuelven'} más de lo vendido.
        {' '}{resta ? `${notas.length === 1 ? 'Resta' : 'Restan'} ${soles(-resta)} de comisión.` : 'No cambia la comisión.'}
        {otras > 0 && ` ${otras === 1 ? 'Otra se revisa' : `Otras ${otras} se revisan`} aparte, porque no ${otras === 1 ? 'coincide' : 'coinciden'}.`}
      </p>
    </Grupo>
  );
}

/**
 * Sobre la lista de «Por revisar»: el grupo del motivo elegido o, sin filtro, los que hay.
 * @param nombreDe código de vendedor => nombre
 */
export function useGrupoPorRevisar({ periodo, calculo, obs, vendedor, carga, nombreDe, cambiar }) {
  const { datos } = useDatos();
  const vendedores = useMemo(() => vendedoresBajoPrecio(calculo.lineas), [calculo]);
  const grupo = useMemo(() => (vendedor && obs === OBS.SOBREPRECIO_NEGATIVO ? grupoBajoPrecio(calculo.lineas, vendedor, calculo.liquidaciones.find((l) => l.codigoVendedor === vendedor)) : null), [calculo, vendedor, obs]);
  const notas = useMemo(() => devolucionesQueCoinciden(datos, calculo.lineas), [datos, calculo]);
  const provis = useMemo(() => posiblesPorVendedor(datos, periodo, calculo), [datos, periodo, calculo]);
  // Un grupo es de todo el periodo: con el filtro de una carga mostraría ventas que no están en la lista.
  if (periodo.estado === 'cerrado' || carga) return null;

  const primero = [...vendedores.keys()].sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es'));
  if (grupo) {
    const siguiente = primero.find((c) => c !== vendedor && nombreDe(c).localeCompare(nombreDe(vendedor), 'es') > 0) ?? primero.find((c) => c !== vendedor);
    return <BajoPrecio grupo={grupo} vendedor={vendedor} nombre={nombreDe(vendedor)} periodo={periodo} calculo={calculo} onHecho={() => cambiar({ vendedor: siguiente ?? '', linea: '' })} />;
  }
  const suyas = notas.filter((l) => !vendedor || l.codigoVendedor === vendedor);
  if (obs === OBS.NOTA_DE_CREDITO && suyas.length) {
    const todas = calculo.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR && l.observaciones.includes(OBS.NOTA_DE_CREDITO) && (!vendedor || l.codigoVendedor === vendedor));
    return <Devoluciones notas={suyas} otras={todas.length - suyas.length} periodo={periodo} calculo={calculo} onHecho={() => cambiar({ linea: '' })} />;
  }
  const bajas = [...vendedores].filter(([c]) => !vendedor || c === vendedor);
  const posibles = [...provis].filter(([c]) => !vendedor || c === vendedor);
  const cuantas = (pares) => pares.reduce((a, [, v]) => a + v.length, 0);
  const atajos = [
    bajas.length > 0 && (!obs || obs === OBS.SOBREPRECIO_NEGATIVO)
      && <Boton key="b" onClick={() => cambiar({ obs: OBS.SOBREPRECIO_NEGATIVO, vendedor: vendedor || primero[0], linea: '' })}>Bajo el precio real, por vendedor <span className="filtro__cantidad">{cuantas(bajas)}</span></Boton>,
    suyas.length > 0 && !obs
      && <Boton key="d" onClick={() => cambiar({ obs: OBS.NOTA_DE_CREDITO, linea: '' })}>Devoluciones que coinciden <span className="filtro__cantidad">{suyas.length}</span></Boton>,
    posibles.length > 0 && (!obs || obs === OBS.PRECIO_CERO)
      && <Link key="p" className="boton boton--secundario" to={rutaDe('vendedores', { codigo: posibles[0][0], periodo: periodo.id, vista: 'lineas', estado: POSIBLES_PROVIS })}><span>Posibles Provis <span className="filtro__cantidad">{cuantas(posibles)}</span></span></Link>,
  ].filter(Boolean);
  if (!atajos.length) return null;
  return (
    <div className="grupos-atajos" role="group" aria-label="Ventas que se resuelven juntas" data-recorrido="grupos-revision">
      <span>Se resuelven juntas</span>{atajos}
    </div>
  );
}

/** Por qué se propone una venta como Provis. */
export function motivoProvis({ ventas, provis, enPeriodo }) {
  if (provis) return `Provis en ${provis} de sus ${ventas} ventas anteriores`;
  return enPeriodo === 1 ? 'Marcaste Provis otra venta de este producto' : `Marcaste Provis otras ${enPeriodo} ventas de este producto`;
}

/** Elección de las posibles Provis de un vendedor. Parte de las que vienen marcadas. */
export function useEleccionProvis(posibles) {
  const [cambios, setCambios] = useState({});
  const elegida = (p) => cambios[p.linea.id] ?? p.marcada;
  return {
    elegidas: posibles.filter(elegida).map((p) => p.linea),
    casilla: (p) => (
      <input type="checkbox" className="casilla-tabla" checked={elegida(p)} aria-label={`Es Provis: ${p.linea.descripcion}, documento ${p.linea.serie}-${p.linea.numero}`}
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); }}
        onChange={(e) => setCambios((x) => ({ ...x, [p.linea.id]: e.target.checked }))} />
    ),
  };
}

export function GrupoProvis({ posibles, elegidas, liq, nombre, periodo, calculo, onHecho }) {
  const { mutate } = useDatos();
  const ids = elegidas.map((l) => l.id);
  const marcar = marcarProvis(periodo.id, ids);
  const efecto = useEfecto(calculo, periodo.id, ids.length ? marcar : null, ids.join());
  const comision = efecto ? sumar(ids.map((id) => efecto.lineas.get(id)?.comision ?? 0)) : 0;
  const maximo = periodo.config.conceptos.find((c) => c.codigo === CONCEPTO_PROVIS)?.maximo ?? null;
  const pasa = maximo !== null && liq.provis.ventas + comision > maximo;
  const vendedor = { codigo: liq.codigoVendedor, nombre };
  const varias = (n) => (n === 1 ? '1 venta' : `${n} ventas`);
  return (
    <Grupo data-recorrido="grupo-provis" titulo={posibles.length === 1 ? '¿Esta venta es Provis?' : `¿Cuáles de estas ${posibles.length} ventas son Provis?`}
      acciones={(
        <>
          <Boton onClick={() => {
            mutate(todos(descartarProvis(periodo.id, posibles.map((p) => p.linea.id)), registrar({ accion: 'descartar-provis', lineas: posibles.map((p) => p.linea.id) })),
              { mensaje: `Descartaste ${varias(posibles.length)} de ${nombre}. No se vuelven a proponer.` });
            onHecho();
          }}>{posibles.length === 1 ? 'No es Provis' : 'Ninguna es Provis'}</Boton>
          <Boton variante="primario" icono={IconComision} disabled={!ids.length} motivo="Elige al menos una venta" onClick={() => {
            mutate(todos(marcar, registrar({ accion: 'marcar-varias-provis', lineas: ids })),
              { mensaje: `Marcaste como Provis ${varias(ids.length)} de ${nombre}.`, pagos: { periodo, calculo, vendedor } });
            if (ids.length === posibles.length) onHecho();
          }}>{ids.length ? `Marcar ${ids.length} como Provis` : 'Marcar como Provis'}</Boton>
        </>
      )}>
      <p>{ids.length
        ? `La comisión de ${ids.length === 1 ? 'la elegida' : `las ${ids.length} elegidas`}, ${soles(comision)}, va a su tarjeta Provis. No depende de la cuota.${pasa ? ` La tarjeta recibe hasta ${soles(maximo)} en el periodo.` : ''}`
        : 'Se proponen por lo que marcaste antes en el mismo producto. Elige las que sí lo son.'}</p>
    </Grupo>
  );
}
