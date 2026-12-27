// Hoja de la compra: una fila por producto, agrupadas por documento, y la suma siempre a la vista. La fila elegida dice qué
// pasó con el precio y ofrece las decisiones. Se lee como el Excel de la encargada.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { liquidacionDe, reglaDe, seAjusta } from '../domain/compras.js';
import { enConsulta } from '../domain/consultas.js';
import { contextoDeVenta } from '../domain/contexto.js';
import { sumar } from '../domain/dinero.js';
import { explicarVenta } from '../domain/explicacion.js';
import { cantidad, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAlDia, IconBuscar, IconDocumento, IconInfo, IconMarcarRevisada, IconObservacion } from '../lib/icons.js';
import { marcarRevisada, registrar, todos } from '../store/mutators.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { CuentaVenta } from '../ui/cuenta.jsx';
import { Comparacion, Cobertura, ReglaDePrecio } from '../ui/dibujos.jsx';
import { Segmentado } from '../ui/formulario.jsx';
import { mostrarTramo } from '../ui/movimiento.js';
import { Boton, Chip } from '../ui/ui.jsx';
import { CambiosDeLaCompra, DescuentoDeLaCompra } from './ajustes.jsx';
import { CambioVenta, CompararVenta, PromocionDeLaVenta, VersionesVenta } from './apoyoRevision.jsx';
import { Antecedentes, hayAntecedentes } from './antecedentes.jsx';
import { DatosDelCaso, EfectoDelCaso } from './datosDelCaso.jsx';
import { DetalleCorreccion, documento, NotaRevisada, useRevision } from './comun.jsx';
import { Balance, clienteDe, cuenta, detener, mayorSobreprecio, nombreDe, Notas, ObsequioDeLaCompra, PagoDeLaCompra, PanelUnir, ResultadoVenta, SugerenciaDeUnir, useAcciones, useCuentaDeLaCompra, useUrlDeVenta, veredicto } from './compra.jsx';
import { DatosDeSieerp, MotivosDeLaVenta, PreciosDeLaVenta } from './detalleVenta.jsx';
import { comparacionDe, coberturaDe, enRegla } from './dibujosCompra.js';
import { cuentaDelSobreprecio, pasosDe, porUnidad, recomendar, resumenDeVenta, YA_EXPLICADAS } from './textosCaso.js';

const cx = (...c) => c.filter(Boolean).join(' ');
const ACEPTAR = 'Está bien';
const COLUMNAS = 7;

const contra = (monto) => (monto < 0 ? 'compra__contra' : undefined);
const conSigno = (monto) => `${monto > 0 ? '+ ' : ''}${soles(monto)}`;

/** Cómo quedó un producto, con icono y palabra. */
function Estado({ l }) {
  if (enConsulta(l)) return <Chip tono="info">En consulta</Chip>;
  if (l.estado === ESTADO_LINEA.EXCLUIDA) return <Chip tono="neutro">Excluido</Chip>;
  if (faltaRevisar(l)) return <Chip tono="advertencia">Por resolver</Chip>;
  return <Chip tono="exito">{l.estado === ESTADO_LINEA.CORREGIDA ? 'Corregido' : l.provis ? 'Provis' : 'Revisado'}</Chip>;
}

/** Los datos de un producto, en las mismas columnas que los demás. */
function Celdas({ l, maximo, url, actual }) {
  const { state } = useLocation();
  const suma = cuenta(l);
  const comparada = l.precioReal !== null;
  const senas = [l.tipoDoc === 'NC' && 'Devolución', l.provis && 'Provis', l.paquete && 'Paquete', l.tipoDoc !== 'NC' && l.precioVenta === 0 && comparada && 'Obsequio'].filter(Boolean);
  return (
    <>
      <th scope="row">
        <Link to={url(l.id)} replace state={state} aria-current={actual || undefined}>{l.descripcion}</Link>
        {senas.length > 0 && <span className="hoja__sena">{senas.join(', ')}</span>}
      </th>
      <td className="fin">{cantidad(l.cantidad, l.unidad)}</td>
      <td className="fin">{soles(l.precioVenta)}</td>
      <td className="fin">{comparada ? soles(l.precioReal) : <strong className="compra__contra">Falta</strong>}</td>
      <td className={cx('fin hoja__sobreprecio', suma && contra(l.sobreprecio))}>
        <span><Balance monto={suma ? l.sobreprecio ?? 0 : 0} maximo={maximo} />{!suma ? 'No cuenta' : comparada ? conSigno(l.sobreprecio) : 'Sin comparar'}</span>
      </td>
      <td className="fin">{soles(l.comision)}</td>
    </>
  );
}

/** De dónde sale el sobreprecio de la fila. */
function Cuenta({ l, compra }) {
  const c = cuentaDelSobreprecio(l);
  if (!c) return <p className="hoja__resumen">{resumenDeVenta(l, compra)}</p>;
  return (
    <p className="hoja__resumen">
      <span className="hoja__cuenta"><strong className={contra(c.diferencia)}>{soles(Math.abs(c.diferencia))} {c.diferencia < 0 ? 'menos' : 'más'}</strong> {porUnidad(l)} × {cantidad(l.cantidad, l.unidad)} = <strong className={contra(l.sobreprecio)}>{conSigno(l.sobreprecio)}</strong></span>
      {c.paquete && <span>{c.paquete}</span>}
    </p>
  );
}

/** Una parte de lo que se lee de un producto, con su título. */
function Zona({ titulo, className, children }) {
  return <section className={cx('hoja__zona', className)} aria-label={titulo}><h3>{titulo}</h3>{children}</section>;
}

/** El precio de venta frente al precio real y, si fue menor, qué productos cubren la diferencia. */
function PrecioYCompensacion({ l, compra }) {
  const conRegla = cuenta(l) && l.tipoDoc !== 'NC' && l.precioReal;
  const cubierto = conRegla ? coberturaDe(l, compra) : null;
  return (
    <>
      <Zona titulo="Precio" className="hoja__precio">
        <Cuenta l={l} compra={compra} />
        {conRegla && <ReglaDePrecio marcas={enRegla(l.precioReal, l.precioVenta)} centro={{ nombre: 'Precio real', valor: l.precioReal }} precio={{ nombre: 'Se vendió a', valor: l.precioVenta }} />}
      </Zona>
      {cubierto && <Zona titulo="Compensación"><Cobertura datos={cubierto} /></Zona>}
    </>
  );
}

/** Qué hacer ante una observación, un caso por línea. */
function Pasos({ texto }) {
  const { antes, casos } = pasosDe(texto);
  return <div className="hoja__pasos">{antes && <p>{antes}</p>}{casos.length > 0 && <ul>{casos.map((c) => <li key={c}>{c}</li>)}</ul>}</div>;
}

/** Los botones por su propósito: cambiar datos, dejar para después y excluir. Lo que no está aquí va primero. */
const PROPOSITO = { provis: 1, corregir: 1, 'editar-producto': 1, consultar: 2, pendiente: 3, quitar: 3, incluir: 3, excluir: 3 };
const enGrupos = (acciones) => [0, 1, 2, 3].map((n) => acciones.filter((a) => (PROPOSITO[a.id] ?? 0) === n));

const TEMAS = [['precios', 'Precios'], ['pago', 'Pago al vendedor'], ['calculo', 'Cálculo'], ['decisiones', 'Decisiones anteriores'], ['datos', 'Datos de la venta']];

/** Todo el detalle de un producto, un tema a la vez. Un tema sin nada que mostrar no se ofrece. */
function DetallePorTemas({ l, compra, periodo, calculo, pago, editable, nombre }) {
  const { datos } = useDatos();
  const { perfil, guardar } = usePerfil();
  const otras = useMemo(() => contextoDeVenta(calculo.lineas, l).producto.ventas, [calculo, l]);
  const conDecisiones = useMemo(() => hayAntecedentes(datos, periodo, l), [datos, periodo, l]);
  const temas = TEMAS.filter(([id]) => id !== 'decisiones' || conDecisiones);
  const tema = temas.some(([id]) => id === perfil.temaDelDetalle) ? perfil.temaDelDetalle : 'precios';
  return (
    <div className="hoja__detalle" data-recorrido="caso-datos">
      <Segmentado etiqueta="Detalle de la venta" valor={tema} onCambio={(id) => guardar({ temaDelDetalle: id })} opciones={temas} />
      <div key={tema} className="hoja__tema">
        {tema === 'precios' && <><PromocionDeLaVenta linea={l} periodo={periodo} /><PreciosDeLaVenta linea={l} otras={otras} /><CompararVenta linea={l} calculo={calculo} enCaso /></>}
        {tema === 'pago' && <><ResultadoVenta linea={l} calculo={calculo} />{pago && <PagoDeLaCompra op={pago} />}{editable && <EfectoDelCaso linea={l} periodo={periodo} calculo={calculo} nombre={nombre} />}</>}
        {tema === 'calculo' && <CuentaVenta pasos={explicarVenta(l)} />}
        {tema === 'decisiones' && <Antecedentes linea={l} periodo={periodo} />}
        {tema === 'datos' && <><DatosDelCaso linea={l} vendedor={datos.vendedores.find((v) => v.codigo === l.codigoVendedor)} /><DatosDeSieerp linea={l} /></>}
      </div>
    </div>
  );
}

/** Un producto que no está elegido. Si no tiene nada por resolver, se da por revisado desde su fila. */
function Fila({ l, maximo, url, editable, onAceptar }) {
  const falta = editable && faltaRevisar(l) && !enConsulta(l);
  return (
    <tr className={cx('hoja__fila', !cuenta(l) && 'hoja__fila--excluida')} data-venta={l.id} onClick={(e) => { if (!e.target.closest('a, button')) e.currentTarget.querySelector('a').click(); }}>
      <Celdas l={l} maximo={maximo} url={url} />
      <td className="hoja__estado">
        {!falta ? (editable || !faltaRevisar(l)) && <Estado l={l} />
          : l.observaciones.length ? <Boton onClick={(e) => e.currentTarget.closest('tr').querySelector('a').click()} aria-label={`Revisar ${l.descripcion}`}>Revisar</Boton>
            : <Boton icono={IconMarcarRevisada} onClick={() => onAceptar(l)} aria-label={`${ACEPTAR}, marcar como revisada ${l.descripcion}`}>{ACEPTAR}</Boton>}
      </td>
    </tr>
  );
}

/** El producto elegido: su fila y, debajo, qué pasó, qué se recomienda y las decisiones. */
function FilaElegida({ l, compra, maximo, url, periodo, calculo, pago, editable, nombre, conDetalle, onDetalle, onResuelta }) {
  const r = useRevision({ linea: l, periodo, calculo, editable, onResuelta });
  const escribiendo = Boolean(r.consultando || r.corrigiendo);
  const pendiente = editable && faltaRevisar(l);
  const acciones = editable && !escribiendo ? r.accionesDisponibles(ACEPTAR) : [];
  const enFila = acciones.find((a) => a.id === r.recomendada && a.id === 'revisada');
  const grupos = enGrupos(acciones.filter((a) => a !== enFila));
  const consejos = pendiente ? r.motivos.filter((o) => o !== 'SOBREPRECIO_NEGATIVO' || compra.falta) : [];
  const consejo = (o) => !escribiendo && consejos.includes(o) && <Pasos key={o} texto={recomendar(o, compra, l)} />;
  const porLeer = l.version || l.cambio || r.motivos.some((o) => o !== 'EN_CONSULTA' && !YA_EXPLICADAS.includes(o)) || (!escribiendo && consejos.length > 0);
  return (
    <>
      <tr className={cx('hoja__fila hoja__fila--actual', !cuenta(l) && 'hoja__fila--excluida')} data-venta={l.id}>
        <Celdas l={l} maximo={maximo} url={url} actual />
        <td className="hoja__estado">{enFila ? <span data-accion="revisada" className="accion-recomendada">{enFila.boton}</span> : (editable || !faltaRevisar(l)) && <Estado l={l} />}</td>
      </tr>
      <tr className="hoja__decision" data-recorrido="caso-decision">
        <td colSpan={COLUMNAS}>
          <div key={l.id} className="hoja__decidir">
            <div className="hoja__zonas">
              <PrecioYCompensacion l={l} compra={compra} />
              {porLeer && (
                <Zona titulo="Qué revisar" className="hoja__revisar">
                  {l.version && <VersionesVenta linea={l} />}
                  {l.cambio && <CambioVenta cambio={l.cambio} />}
                  <MotivosDeLaVenta linea={l} periodo={periodo} calculo={calculo} saldo={compra.resultado} sin={YA_EXPLICADAS} pasos={consejo} />
                  {consejos.filter((o) => YA_EXPLICADAS.includes(o)).map(consejo)}
                </Zona>
              )}
            </div>
            {r.borradores}
            {r.formularioConsulta}
            {r.formularioCorreccion}
            {!escribiendo && <ObsequioDeLaCompra linea={l} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} />}
            {!escribiendo && (
              <div className="hoja__acciones" role="group" aria-label={`Decisión sobre ${l.descripcion}`}>
                {grupos.map((grupo, n) => (grupo.length > 0 || (n === 2 && r.motivo)) && (
                  <Fragment key={n}>
                    {n > 0 && grupos.slice(0, n).some((g) => g.length) && <i className="hoja__corte" />}
                    {grupo.map(({ id, boton }) => <span key={id} data-accion={id} className={id === r.recomendada ? 'accion-recomendada' : undefined}>{boton}</span>)}
                    {n === 2 && r.motivo}
                  </Fragment>
                ))}
                <Boton onClick={onDetalle} data-recorrido={conDetalle ? undefined : 'caso-datos'}>{conDetalle ? 'Ocultar el detalle' : 'Ver todo el detalle'}</Boton>
              </div>
            )}
            {r.consulta}
            {!escribiendo && <NotaRevisada linea={l} />}
            {!escribiendo && <DetalleCorreccion linea={l} />}
            {!editable && <p className="nota">El periodo está cerrado y sus ventas no se pueden corregir.</p>}
          </div>
          {conDetalle && <DetallePorTemas key={`detalle-${l.id}`} l={l} compra={compra} periodo={periodo} calculo={calculo} pago={pago} editable={editable} nombre={nombre} />}
          {r.panelProducto}
        </td>
      </tr>
    </>
  );
}

/** Un documento de la compra, con lo que suma o resta por sí solo. */
function FilaDocumento({ compra, clave, ventas, unido, onSeparar }) {
  const [l0] = ventas;
  const suyas = ventas.filter(cuenta);
  const sobreprecio = sumar(suyas.map((l) => l.sobreprecio ?? 0));
  const datos = [nombreDe(l0), l0.fecha !== compra.fecha && fecha(l0.fecha), compra.clientes.length > 1 && l0.cliente && nombrePropio(l0.cliente), plural(ventas.length, 'producto', 'productos')].filter(Boolean);
  return (
    <tr className="hoja__documento">
      <th scope="rowgroup" colSpan={4}>
        <span className="hoja__boleta">
          <IconDocumento className="icono" aria-hidden="true" />
          <strong>{datos.join(', ')}</strong>
          {onSeparar && l0.tipoDoc !== 'NC' && compra.documentos.length > 1 && <Boton onClick={() => onSeparar(clave, l0)} aria-label={`Separar ${nombreDe(l0)} de la compra`}>Separar</Boton>}
        </span>
        {unido?.fecha && <span className="nota">{['Unida a mano', unido.persona && `por ${unido.persona}`].filter(Boolean).join(' ')}{unido.motivo ? `. Motivo: ${unido.motivo}` : ''}</span>}
      </th>
      <td className={cx('fin hoja__sobreprecio', contra(sobreprecio))}>{conSigno(sobreprecio)}</td>
      <td className="fin">{soles(sumar(suyas.map((l) => l.comision)))}</td>
      <td />
    </tr>
  );
}

const ICONO = { exito: IconAlDia, advertencia: IconObservacion };

/** La suma de la compra, siempre a la vista: si se compensa, cuánto sobra o falta y qué recibe el vendedor. */
function Suma({ compra, periodo, calculo, pago, editable }) {
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const Icono = ICONO[v.tono] ?? IconInfo;
  const comparacion = comparacionDe(compra);
  return (
    <footer className={`compra__resultado compra__resultado--${v.tono} hoja__suma`} aria-label="Resultado de la compra" data-recorrido="caso-pago">
      {!comparacion && <span key={v.tono} className="compra__sello" aria-hidden="true"><Icono className="icono" /></span>}
      <div aria-live="polite"><h3>{v.titulo}</h3><p>{v.texto}</p>{editable && seAjusta(compra, calculo) && <DescuentoDeLaCompra compra={compra} periodo={periodo} calculo={calculo} cliente={clienteDe(compra)} />}</div>
      {comparacion && <Comparacion datos={comparacion} />}
      <dl className="hoja__montos">
        <div><dt>Suma del sobreprecio</dt><dd className={contra(compra.resultado)}>{soles(compra.resultado)}</dd></div>
        {pago && <div><dt>El vendedor recibe</dt><dd className={contra(pago.resultado.valor)}>{soles(pago.resultado.valor)}</dd></div>}
      </dl>
    </footer>
  );
}

/**
 * @param nombre       del vendedor
 * @param onPreguntar  abre las preguntas sobre la compra
 * @param arrastre     desliza la hoja desde su cabecera
 */
export function HojaCompra({ linea, periodo, calculo, editable, nombre, onResuelta, onPreguntar, arrastre }) {
  const { mutate } = useDatos();
  const { perfil, guardar } = usePerfil();
  const [unir, setUnir] = useState(null);
  const url = useUrlDeVenta();
  const { compra } = useMemo(() => contextoDeVenta(calculo.lineas, linea), [calculo, linea]);
  const maximo = mayorSobreprecio(compra);
  const pago = useCuentaDeLaCompra(compra, calculo);
  const acciones = useAcciones({ compra, linea, periodo, calculo });
  const hoja = useRef(null);
  const vista = useRef(null);
  // Al abrir la compra o pasar a otro producto, sus decisiones quedan a la vista. Si se decidió con el teclado, Enter sirve otra vez para el siguiente.
  useEffect(() => {
    if (vista.current === linea.id) return;
    const primera = !vista.current;
    vista.current = linea.id;
    const en = (s) => hoja.current.querySelector(s);
    const mostrar = () => { if (hoja.current) mostrarTramo(en('.hoja__cuerpo'), en('.hoja__fila--actual'), en('.hoja__decidir'), en('.hoja__tabla thead').offsetHeight); };
    mostrar();
    // Al entrar, la letra puede llegar después y mover las filas.
    if (primera && document.fonts.status !== 'loaded') document.fonts.ready.then(mostrar);
    if (!primera && document.activeElement === document.body) (en(':is(.hoja__fila--actual, .hoja__decision) .accion-recomendada button') ?? en('.hoja__fila--actual a')).focus({ preventScroll: true });
  }, [linea.id]);
  const aceptar = (l) => mutate(todos(marcarRevisada(periodo.id, l.id), registrar({ accion: 'marcar-revisada', linea: l.id })),
    { mensaje: `Marcaste como revisada ${l.descripcion} (${documento(l)}).`, volver: { url: url(l.id) } });
  const varios = compra.documentos.length > 1;
  const unidos = periodo.compras ?? {};
  const porRevisar = editable ? compra.ventas.filter(faltaRevisar).length : 0;
  return (
    <section ref={hoja} className="caso hoja" aria-labelledby="caso-titulo" data-recorrido="caso-compra"
      // Mantener Enter apretado no debe marcar un producto tras otro.
      onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat && e.target.closest('button')) e.preventDefault(); }}>
      <header className="caso__cabecera" onPointerDown={(e) => { if (!e.target.closest('button')) arrastre(e); }}>
        <div>
          <h2 id="caso-titulo">{clienteDe(compra)}</h2>
          <p>{compra.primera.tipoDoc === 'NC' ? 'Devolución' : 'Compra'} del {fecha(compra.fecha)}, {varios ? `${compra.documentos.length} documentos` : nombreDe(compra.primera)}, <span className="caso__total">{soles(compra.total)}</span></p>
        </div>
        {editable && <p className="nota">{porRevisar ? `${porRevisar} de ${compra.ventas.length} por revisar` : 'Compra revisada'}</p>}
        {editable && linea.tipoDoc !== 'NC' && <Boton onClick={() => setUnir({})} data-recorrido="unir-compra">Unir con otra compra</Boton>}
        <CambiosDeLaCompra compra={compra} cliente={clienteDe(compra)} />
        <Boton icono={IconBuscar} onClick={() => onPreguntar()} data-recorrido="preguntar">Preguntar sobre esta compra</Boton>
      </header>
      <div className="hoja__cuerpo">
        {editable && <SugerenciaDeUnir compra={compra} linea={linea} calculo={calculo} onUnir={setUnir} />}
        <table className="hoja__tabla" data-recorrido="caso-sobreprecio">
          <caption className="solo-lectores">Sobreprecio de cada producto</caption>
          <thead><tr><th scope="col">Producto</th><th scope="col" className="fin">Cantidad</th><th scope="col" className="fin">Precio de venta</th><th scope="col" className="fin">Precio real</th><th scope="col" className="fin">Sobreprecio</th><th scope="col" className="fin">Comisión</th><th scope="col" className="hoja__estado">Revisión</th></tr></thead>
          {compra.documentos.map(({ clave, ventas }) => (
            <tbody key={clave}>
              {(varios || unidos[clave]?.fecha) && <FilaDocumento compra={compra} clave={clave} ventas={ventas} unido={unidos[clave]} onSeparar={editable ? acciones.separar : undefined} />}
              {ventas.map((l) => (l.id === linea.id
                ? <FilaElegida key={l.id} l={l} compra={compra} maximo={maximo} url={url} periodo={periodo} calculo={calculo} pago={pago} editable={editable} nombre={nombre} conDetalle={perfil.detalleCompleto === true} onDetalle={() => guardar({ detalleCompleto: !perfil.detalleCompleto })} onResuelta={onResuelta} />
                : <Fila key={l.id} l={l} maximo={maximo} url={url} editable={editable} onAceptar={aceptar} />))}
            </tbody>
          ))}
        </table>
        <Notas compra={compra} calculo={calculo} />
      </div>
      <Suma compra={compra} periodo={periodo} calculo={calculo} pago={pago} editable={editable} />
      {/* El panel se dibuja fuera de la hoja, pero sus gestos llegan a ella por React: sin esto, deslizar en él cambiaría de compra. */}
      <span onPointerDown={detener} onWheel={detener}><PanelUnir abierto={Boolean(unir)} inicial={unir?.clave} compra={compra} periodo={periodo} calculo={calculo} onCerrar={() => setUnir(null)} onUnir={acciones.unir} /></span>
    </section>
  );
}
