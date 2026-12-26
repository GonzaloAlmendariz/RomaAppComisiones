// Panel lateral de la revisión: la compra completa, con el producto elegido abierto debajo de su fila. Muestra lo mismo
// que la pantalla completa, junto a la lista.

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ESTADO_LINEA } from '../domain/calculo.js';
import { compraCompleta } from '../domain/compras.js';
import { explicarVenta } from '../domain/explicacion.js';
import { SUGERENCIA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { cantidad, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAmpliar, IconAnterior, IconCerrar, IconSiguiente } from '../lib/icons.js';
import { CuentaVenta } from '../ui/cuenta.jsx';
import { useDeslizar } from '../ui/movimiento.js';
import { Boton, Chip, Ficha, IconButton, Monto } from '../ui/ui.jsx';
import { ComparadorPrecio } from '../ui/viz.jsx';
import { Antecedentes, OtrasProvis } from './antecedentes.jsx';
import { CambioVenta, CompararVenta, documento, PromocionDeLaVenta, VersionesVenta } from './apoyoRevision.jsx';
import { DetalleCorreccion, EstadoLinea, NotaRevisada, useRevision } from './comun.jsx';
import { clienteDe, CompraDelCaso, confirmables, DecisionDeLaCompra, ObsequioDeLaCompra, ResultadoVenta } from './compra.jsx';
import { explicarMotivo } from './textosCaso.js';

/** Por qué está por revisar, qué conviene hacer y con qué se compara la venta elegida. */
function DetalleDeLaVenta({ linea, compra, periodo, calculo, editable, onResuelta, revision, acciones }) {
  const { consultando, corrigiendo, equivalentes, motivos, borradores, formularioConsulta, consulta, formularioCorreccion, motivo } = revision;
  const pendiente = linea.estado === ESTADO_LINEA.POR_REVISAR;
  if (corrigiendo) return formularioCorreccion;
  return (
    <>
      {!pendiente && <EstadoLinea estado={linea.estado} />}
      {linea.provis && <p className="nota"><Chip tono="info">Venta Provis</Chip> Su comisión no depende de la cuota y se deposita en su tarjeta.</p>}
      {linea.paquete && !linea.paquete.faltan && <p className="nota"><Chip tono="info">Paquete</Chip> Se vendió con {linea.paquete.otras.join(' y ')}. {linea.paquete.lleva ? 'La comisión del paquete va en esta venta.' : 'La comisión del paquete va en otra de sus ventas.'}</p>}
      {borradores}
      {formularioConsulta}
      {consulta}
      <VersionesVenta linea={linea} />
      <CambioVenta cambio={linea.cambio} />
      {motivos.length > 0 && (
        <div className="guia">
          {motivos.map((o) => (
            <div key={o} className="guia__item">
              <p className="guia__que"><strong>{TEXTO_OBS[o].nombre}.</strong> {o === 'CLIENTE_EXCLUIDO' ? explicarMotivo(o, linea, { periodo }) : TEXTO_OBS[o].ayuda}</p>
              {pendiente && <p className="guia__hacer"><span>Recomendación</span>{SUGERENCIA_OBS[o].texto}</p>}
            </div>
          ))}
          <PromocionDeLaVenta linea={linea} periodo={periodo} />
        </div>
      )}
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
        <details className="detalle-plegable">
          <summary>{plural(equivalentes.length, 'venta igual', 'ventas iguales')} por revisar</summary>
          <p className="nota">Mismo producto, precio y observación.</p>
          <ul>{equivalentes.slice(0, 40).map((l) => <li key={l.id}><strong>{l.nombreVendedor}</strong> <span className="nota">{documento(l)}, {fecha(l.fecha)}, {cantidad(l.cantidad, l.unidad)}</span></li>)}
            {equivalentes.length > 40 && <li className="nota">Y {equivalentes.length - 40} más</li>}</ul>
        </details>
      )}
      <ComparadorPrecio venta={linea.precioVenta} real={linea.precioReal} minimo={linea.precioMinimo} />
      <CompararVenta key={`comparar|${linea.id}`} linea={linea} calculo={calculo} />
      <details className="detalle-plegable">
        <summary>Más datos de la venta</summary>
        <div className="caso-mas">
          {compra.ventas.length > 1 && <ResultadoVenta linea={linea} calculo={calculo} />}
          <CuentaVenta pasos={explicarVenta(linea)} />
          <Ficha filas={[
            ['Producto', `Código ${linea.codigoProducto}`],
            ['Cantidad', cantidad(linea.cantidad, linea.unidad)],
            ['Total de la venta', <Monto key="t" centimos={linea.total} simbolo />],
            linea.formaPago && ['Forma de pago', linea.formaPago.trim()],
            linea.listaPrecio && ['Lista de precios', `${linea.listaPrecio.lista ?? 'Lista sin nombre'}, desde el ${fecha(linea.listaPrecio.desde)}`],
            ['Comisión 1 por unidad', <Monto key="c1" centimos={linea.comision1 ?? 0} simbolo />],
            ['Comisión 2 por unidad', <Monto key="c2" centimos={linea.comision2 ?? 0} simbolo />],
          ]} />
        </div>
      </details>
    </>
  );
}

/**
 * @param linea   venta elegida: su detalle se abre dentro de la compra
 * @param unidad  qué se recorre con anterior y siguiente: 'compra' o 'venta'
 */
export function InspectorCompra({ linea, unidad = 'venta', periodo, calculo, editable, onCerrar, onAmpliar, posicion, onAnterior, onSiguiente, onResuelta, onContinuar, quedan }) {
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  const revision = useRevision({ linea, periodo, calculo, editable, onResuelta });
  const [unir, setUnir] = useState(null);
  const escribiendo = Boolean(revision.consultando || revision.corrigiendo);
  // Lo recomendado queda siempre a la vista, al pie. Lo demás va con el detalle, para que el panel no se quede sin espacio.
  const acciones = editable && !escribiendo ? revision.accionesDisponibles({ principal: confirmables(compra).length < 2 }) : [];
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
          <IconButton etiqueta={`${Unidad} anterior`} icono={IconAnterior} onClick={onAnterior} disabled={!onAnterior} motivo={`Es la primera ${unidad} de la lista`} />
          <span>{Unidad} <strong>{posicion.actual}</strong> de {posicion.total}</span>
          <IconButton etiqueta={`${Unidad} siguiente`} icono={IconSiguiente} onClick={onSiguiente} disabled={!onSiguiente} motivo={`Es la última ${unidad} de la lista`} />
        </div>
      )}
      {!posicion && onContinuar && linea.estado !== ESTADO_LINEA.POR_REVISAR && (
        <div className="inspector__navegacion">
          <span>{plural(quedan, `${unidad} por revisar`, `${unidad}s por revisar`)}</span>
          <Boton icono={IconSiguiente} onClick={onContinuar}>Revisar la siguiente</Boton>
        </div>
      )}
      <div className="inspector__cabecera">
        <div>
          <h2 className="inspector__titulo">{clienteDe(compra)}</h2>
          <p className="nota">{compra.primera.tipoDoc === 'NC' ? 'Devolución' : 'Compra'} del {fecha(compra.fecha)}, {plural(compra.ventas.length, 'producto', 'productos')}, {soles(compra.total)}</p>
          <p className="nota">Vendedor: {vendedor}</p>
        </div>
        <div className="inspector__botones">
          {onAmpliar && <IconButton etiqueta="Ver en pantalla completa" icono={IconAmpliar} onClick={onAmpliar} />}
          <IconButton etiqueta="Cerrar detalle" icono={IconCerrar} onClick={onCerrar} />
        </div>
      </div>

      <div className="inspector__cuerpo" ref={cuerpo}>
        <CompraDelCaso key={compra.clave} compra={compra} linea={linea} periodo={periodo} calculo={calculo} editable={editable} unir={unir} onUnir={setUnir}
          decision={editable && !escribiendo && <DecisionDeLaCompra compra={compra} linea={linea} periodo={periodo} calculo={calculo} onResuelta={onResuelta} onUnir={setUnir} />}
          detalle={<div key={linea.id} className="inspector__venta"><DetalleDeLaVenta linea={linea} compra={compra} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} revision={revision} acciones={acciones.filter((a) => a !== recomendada)} /></div>} />
      </div>

      {recomendada && (
        <div className="inspector__acciones" data-recorrido="accion-recomendada">
          {compra.ventas.length > 1 && <p className="inspector__producto">Solo {linea.descripcion}</p>}
          <span data-accion={recomendada.id} className="accion-recomendada">{recomendada.boton}</span>
        </div>
      )}
      {!editable && <p className="nota inspector__nota">El periodo está cerrado y sus ventas no se pueden corregir.</p>}
      {revision.panelProducto}
    </motion.aside>
  );
}
