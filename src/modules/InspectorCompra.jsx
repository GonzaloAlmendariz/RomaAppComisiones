// Panel lateral de la revisión: la compra completa, con el producto elegido abierto debajo de su fila. Muestra lo mismo
// que la pantalla completa, junto a la lista.

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { faltaRevisar } from '../domain/calculo.js';
import { compraCompleta } from '../domain/compras.js';
import { explicarVenta } from '../domain/explicacion.js';
import { SUGERENCIA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { cantidad, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAmpliar, IconBuscar, IconCerrar, IconIr, IconSiguiente, IconVolver } from '../lib/icons.js';
import { CuentaVenta } from '../ui/cuenta.jsx';
import { useDeslizar } from '../ui/movimiento.js';
import { Boton, Chip } from '../ui/ui.jsx';
import { Antecedentes, OtrasProvis } from './antecedentes.jsx';
import { CompararVenta, documento } from './apoyoRevision.jsx';
import { DetalleCorreccion, EstadoLinea, NotaRevisada, useRevision } from './comun.jsx';
import { clienteDe, CompraDelCaso, ObsequioDeLaCompra, ProductoEnRevision, SugerenciaDeUnir } from './compra.jsx';

const TOPE = 5;

/** Qué conviene hacer con la venta elegida, con las decisiones y lo que ya se anotó. Sus datos van debajo, como en las demás. */
function DecisionDeLaVenta({ linea, periodo, calculo, editable, onResuelta, revision, acciones }) {
  const { consultando, corrigiendo, equivalentes, motivos, borradores, formularioConsulta, consulta, formularioCorreccion, motivo } = revision;
  const pendiente = editable && faltaRevisar(linea);
  if (corrigiendo) return formularioCorreccion;
  return (
    <>
      {!pendiente && <EstadoLinea estado={linea.estado} />}
      {linea.provis && <p className="nota"><Chip tono="info">Venta Provis</Chip> Su comisión no depende de la cuota y se deposita en su tarjeta.</p>}
      {linea.paquete && !linea.paquete.faltan && <p className="nota"><Chip tono="info">Paquete</Chip> Se vendió con {linea.paquete.otras.join(' y ')}. {linea.paquete.lleva ? 'La comisión del paquete va en esta venta.' : 'La comisión del paquete va en otra de sus ventas.'}</p>}
      {borradores}
      {formularioConsulta}
      {consulta}
      {pendiente && motivos.map((o) => <p key={o}><strong>{TEXTO_OBS[o].nombre}.</strong> {SUGERENCIA_OBS[o].texto}</p>)}
      {acciones.length > 0 && (
        <div className="inspector__acciones inspector__acciones--venta" role="group" aria-label={`Decisión sobre ${linea.descripcion}`} data-recorrido="acciones-venta">
          {acciones.map(({ id, boton }) => <span key={id} data-accion={id}>{boton}</span>)}
        </div>
      )}
      {!consultando && <ObsequioDeLaCompra linea={linea} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} />}
      <Antecedentes linea={linea} periodo={periodo} />
      {editable && linea.provis && <OtrasProvis linea={linea} periodo={periodo} calculo={calculo} />}
      <NotaRevisada linea={linea} />
      <DetalleCorreccion linea={linea} />
      {!consultando && motivo}
      {pendiente && equivalentes.length > 0 && !linea.observaciones.includes('NOTA_DE_CREDITO') && (
        <section className="bloque-datos">
          <h4>{plural(equivalentes.length, 'venta igual', 'ventas iguales')} con la misma observación</h4>
          <p className="nota">Mismo producto, precio y observación.</p>
          <ul>{equivalentes.slice(0, TOPE).map((l) => <li key={l.id}><strong>{l.nombreVendedor}</strong> <span className="nota">{documento(l)}, {fecha(l.fecha)}, {cantidad(l.cantidad, l.unidad)}</span></li>)}</ul>
          {equivalentes.length > TOPE && <p className="nota">Y {equivalentes.length - TOPE} más.</p>}
        </section>
      )}
    </>
  );
}

/**
 * @param linea   venta elegida: su detalle se abre dentro de la compra
 * @param unidad  qué se recorre con anterior y siguiente: 'compra' o 'venta'
 */
export function InspectorCompra({ linea, unidad = 'venta', periodo, calculo, editable, onCerrar, onAmpliar, onPreguntar, posicion, onAnterior, onSiguiente, onResuelta, onContinuar, quedan }) {
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  const revision = useRevision({ linea, periodo, calculo, editable, onResuelta });
  const [unir, setUnir] = useState(null);
  const escribiendo = Boolean(revision.consultando || revision.corrigiendo);
  // Lo recomendado queda siempre a la vista, al pie. Lo demás va con el detalle, para que el panel no se quede sin espacio.
  const acciones = editable && !escribiendo ? revision.accionesDisponibles() : [];
  const recomendada = acciones.find(({ id }) => id === revision.recomendada);
  const cuerpo = useRef(null);
  useEffect(() => { cuerpo.current?.closest('.inspector').scrollTo({ top: 0 }); }, [compra.clave]);
  useDeslizar(cuerpo, compra.clave, posicion?.actual);
  const Unidad = `${unidad[0].toUpperCase()}${unidad.slice(1)}`;
  const vendedor = nombrePropio(calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor)?.vendedor.nombre ?? linea.nombreVendedor);

  return (
    <motion.aside className="inspector inspector--compra" aria-label="Detalle de la compra" data-recorrido="inspector" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}>
      {posicion && (
        <div className="inspector__navegacion">
          <Boton icono={IconVolver} aria-label={`${Unidad} anterior`} onClick={onAnterior} disabled={!onAnterior} title={onAnterior ? undefined : `Es la primera ${unidad} de la lista`}>Anterior</Boton>
          <span>{Unidad} <strong>{posicion.actual}</strong> de {posicion.total}</span>
          <Boton icono={IconIr} className="boton--ir" aria-label={`${Unidad} siguiente`} onClick={onSiguiente} disabled={!onSiguiente} title={onSiguiente ? undefined : `Es la última ${unidad} de la lista`}>Siguiente</Boton>
        </div>
      )}
      {!posicion && onContinuar && !faltaRevisar(linea) && (
        <div className="inspector__navegacion">
          <span>{plural(quedan, `${unidad} por revisar`, `${unidad}s por revisar`)}</span>
          <Boton icono={IconSiguiente} onClick={onContinuar}>Revisar la siguiente</Boton>
        </div>
      )}
      <div className="inspector__cabecera">
        <h2 className="inspector__titulo">{clienteDe(compra)}</h2>
        <span className="inspector__botones">
          {onPreguntar && <Boton icono={IconBuscar} aria-label="Preguntar sobre esta compra" onClick={onPreguntar} data-recorrido="preguntar">Preguntar</Boton>}
          <Boton icono={IconCerrar} aria-label="Cerrar detalle" onClick={onCerrar}>Cerrar</Boton>
        </span>
        <div>
          <p className="nota">{compra.primera.tipoDoc === 'NC' ? 'Devolución' : 'Compra'} del {fecha(compra.fecha)}, {plural(compra.ventas.length, 'producto', 'productos')}, {soles(compra.total)}</p>
          <p className="nota">Vendedor: {vendedor}</p>
        </div>
        {onAmpliar && <Boton icono={IconAmpliar} aria-label="Ver en pantalla completa" onClick={onAmpliar}>Pantalla completa</Boton>}
      </div>

      <div className="inspector__cuerpo" ref={cuerpo}>
        <CompraDelCaso key={compra.clave} compra={compra} linea={linea} periodo={periodo} calculo={calculo} editable={editable} unir={unir} onUnir={setUnir}
          decision={editable && !escribiendo && <SugerenciaDeUnir compra={compra} linea={linea} calculo={calculo} onUnir={setUnir} />}
          decisionDeLaVenta={<div key={linea.id} className="inspector__venta"><DecisionDeLaVenta linea={linea} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} revision={revision} acciones={acciones.filter((a) => a !== recomendada)} /></div>} />
        <section className="inspector__venta" aria-labelledby="venta-calculo">
          <h3 id="venta-calculo">Cálculo y otras ventas de {linea.descripcion}</h3>
          <CuentaVenta pasos={explicarVenta(linea)} />
          <CompararVenta linea={linea} calculo={calculo} enCaso />
        </section>
      </div>

      {recomendada && (
        <div className="inspector__acciones" data-recorrido="accion-recomendada">
          <ProductoEnRevision compra={compra} linea={linea} />
          <span data-accion={recomendada.id} className="accion-recomendada">{recomendada.boton}</span>
        </div>
      )}
      {!editable && <p className="nota inspector__nota">El periodo está cerrado y sus ventas no se pueden corregir.</p>}
      {revision.panelProducto}
    </motion.aside>
  );
}
