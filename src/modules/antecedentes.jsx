// Lo que se decidió antes en casos parecidos a una venta. Solo informa: la decisión sigue siendo de la persona.

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { casosParecidos, DECISION } from '../domain/antecedentes.js';
import { ventasExcluidasDe } from '../domain/clientes.js';
import { posiblesProvis } from '../domain/posiblesProvis.js';
import { fechaCorta, nombrePropio, plural, soles } from '../lib/formato.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';

const NOMBRE = {
  [DECISION.REVISADA]: 'Revisada', [DECISION.PROVIS]: 'Provis', [DECISION.OBSEQUIO]: 'Obsequio', [DECISION.CORREGIDA]: 'Corregida', [DECISION.EXCLUIDA]: 'Excluida',
};
const FRASE = {
  [DECISION.REVISADA]: 'como revisada', [DECISION.PROVIS]: 'como Provis', [DECISION.OBSEQUIO]: 'como obsequio, con su precio real', [DECISION.CORREGIDA]: 'con montos corregidos', [DECISION.EXCLUIDA]: 'como excluida',
};
/** Valor del filtro de ventas de un vendedor que muestra las posibles Provis. */
export const POSIBLES_PROVIS = 'posibles-provis';
const TOPE = 5;

const lista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/** «Resolviste 6 casos parecidos: 4 como Provis y 2 como revisada.» */
function resumen({ casos, conteo, siempre }) {
  const cuantos = plural(casos.length, 'caso parecido', 'casos parecidos');
  if (siempre) return <>Resolviste {cuantos}, <strong>todos {FRASE[siempre]}</strong>.</>;
  if (casos.length === 1) return <>Resolviste {cuantos} {FRASE[casos[0].decision]}.</>;
  return <>Resolviste {cuantos}: {lista(conteo.map((c) => `${c.cantidad} ${FRASE[c.decision]}`))}.</>;
}

function Casos({ titulo, casos, valor }) {
  return (
    <div className="bloque-datos">
      <h4>{titulo}</h4>
      <ul className="comparar">
        {casos.slice(0, TOPE).map((c) => (
          <li key={`${c.periodo}|${c.linea.id}`}>
            <Link to={rutaDe('vendedores', { codigo: c.linea.codigoVendedor, periodo: c.periodo, vista: 'lineas', linea: c.linea.id })}>{c.linea.serie}-{c.linea.numero}, {fechaCorta(c.linea.fecha)}</Link>
            <strong>{valor(c)}</strong>
            <span className="nota">{nombrePropio(c.linea.nombreVendedor)}{c.linea.motivoDecision ? `. ${c.linea.motivoDecision.motivo}` : ''}</span>
            <span className="nota">{soles(c.linea.precioVenta)}</span>
          </li>
        ))}
      </ul>
      {casos.length > TOPE && <p className="nota">Y {casos.length - TOPE} más, de fechas anteriores.</p>}
    </div>
  );
}

/** Si hay decisiones anteriores que mostrar de una venta. */
export const hayAntecedentes = (datos, periodo, linea) => linea.estado === 'por-revisar'
  && Boolean(casosParecidos(datos, periodo, linea) || (linea.clienteExcluido && ventasExcluidasDe(datos, periodo, linea.codigoCliente).length));

export function Antecedentes({ linea, periodo }) {
  const { datos } = useDatos();
  const pendiente = linea.estado === 'por-revisar';
  const parecidos = useMemo(() => (pendiente ? casosParecidos(datos, periodo, linea) : null), [datos, periodo, linea, pendiente]);
  const excluidas = useMemo(() => (pendiente && linea.clienteExcluido ? ventasExcluidasDe(datos, periodo, linea.codigoCliente) : []), [datos, periodo, linea, pendiente]);
  if (!parecidos && !excluidas.length) return null;
  const suyos = parecidos?.casos.filter((c) => c.mismoVendedor).length ?? 0;
  return (
    <section className="antecedentes" aria-label="Decisiones anteriores" data-recorrido="antecedentes">
      <h3>Decisiones anteriores</h3>
      {parecidos && (
        <>
          <p>{resumen(parecidos)}</p>
          <p className="nota">Mismo producto y mismo motivo.{suyos > 0 && ` ${suyos === parecidos.casos.length ? (suyos === 1 ? 'Es de este vendedor.' : 'Son de este vendedor.') : `${suyos} ${suyos === 1 ? 'es' : 'son'} de este vendedor.`}`}</p>
          <Casos titulo={parecidos.casos.length === 1 ? 'Venta' : 'Ventas'} casos={parecidos.casos} valor={(c) => NOMBRE[c.decision]} />
        </>
      )}
      {excluidas.length > 0 && <Casos titulo={`${plural(excluidas.length, 'venta excluida', 'ventas excluidas')} de este cliente`} casos={excluidas} valor={() => 'Excluida'} />}
    </section>
  );
}

/** Al marcar una venta como Provis: las otras del mismo producto y vendedor que todavía no lo están. */
export function OtrasProvis({ linea, periodo, calculo }) {
  const { datos } = useDatos();
  const otras = useMemo(() => posiblesProvis(datos, periodo, calculo.lineas)
    .filter((p) => p.linea.codigoProducto === linea.codigoProducto && p.linea.codigoVendedor === linea.codigoVendedor).length, [datos, periodo, calculo, linea]);
  if (!otras) return null;
  return (
    <section className="antecedentes" aria-label="Otras ventas de este producto">
      <p>{otras === 1 ? 'Hay otra venta' : `Hay otras ${otras} ventas`} de este producto sin marcar.</p>
      <Link to={rutaDe('vendedores', { codigo: linea.codigoVendedor, periodo: periodo.id, vista: 'lineas', estado: POSIBLES_PROVIS })}>Ver posibles Provis</Link>
    </section>
  );
}
