// Hoja de la compra, en tres zonas con lugar fijo: la tabla, con una fila por producto y solo cifras; la suma, bajo sus mismas
// columnas; y la ficha del producto elegido, con tres tarjetas iguales. Cada tarjeta responde una pregunta (precio,
// compensación, qué revisar) con el mismo orden: título, resultado, gráfico o texto y los botones que cambian ese dato.
// Lo que se consulta de vez en cuando se abre en el panel lateral.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { liquidacionDe, reglaDe, seAjusta } from '../domain/compras.js';
import { enConsulta } from '../domain/consultas.js';
import { contextoDeVenta } from '../domain/contexto.js';
import { sumar } from '../domain/dinero.js';
import { explicarVenta } from '../domain/explicacion.js';
import { TEXTO_OBS } from '../domain/observaciones.js';
import { cantidad, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconBuscar, IconDocumento, IconMarcarRevisada } from '../lib/icons.js';
import { marcarRevisada, registrar, todos } from '../store/mutators.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { CuentaVenta } from '../ui/cuenta.jsx';
import { Comparacion, Cobertura, ReglaDePrecio } from '../ui/dibujos.jsx';
import { PanelLateral, Segmentado } from '../ui/formulario.jsx';
import { mostrarTramo } from '../ui/movimiento.js';
import { Boton, Chip } from '../ui/ui.jsx';
import { CambiosDeLaCompra, DescuentoDeLaCompra } from './ajustes.jsx';
import { CambioVenta, CompararVenta, PromocionDeLaVenta, VersionesVenta } from './apoyoRevision.jsx';
import { Antecedentes, hayAntecedentes } from './antecedentes.jsx';
import { DatosDelCaso, EfectoDelCaso } from './datosDelCaso.jsx';
import { DetalleCorreccion, documento, NotaRevisada, useRevision } from './comun.jsx';
import { clienteDe, cuenta, detener, nombreDe, Notas, ObsequioDeLaCompra, PagoDeLaCompra, PanelUnir, ResultadoVenta, SugerenciaDeUnir, useAcciones, useCuentaDeLaCompra, useUrlDeVenta, veredicto } from './compra.jsx';
import { DatosDeSieerp, MotivosDeLaVenta, PreciosDeLaVenta } from './detalleVenta.jsx';
import { comparacionDe, coberturaDe, enRegla } from './dibujosCompra.js';
import { cuentaDelSobreprecio, pasosDe, recomendar, resumenDeVenta, YA_EXPLICADAS } from './textosCaso.js';

const cx = (...c) => c.filter(Boolean).join(' ');
const ACEPTAR = 'Está bien';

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
function Celdas({ l, url, actual }) {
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
        {!suma ? 'No cuenta' : comparada ? conSigno(l.sobreprecio) : 'Sin comparar'}
      </td>
      <td className="fin">{soles(l.comision)}</td>
    </>
  );
}

/** Una tarjeta de la ficha: título, resultado, lo que lo explica y, al pie, los botones que lo cambian. */
function Tarjeta({ titulo, resultado, className, acciones, children }) {
  return (
    <section className={cx('hoja__tarjeta', className)} aria-label={titulo}>
      <h3>{titulo}</h3>
      <p className="hoja__resultado">{resultado}</p>
      <div className="hoja__explicacion">{children}</div>
      <div className="hoja__botones">{acciones}</div>
    </section>
  );
}

/** Cuánto más barato o más caro se vendió. */
function resultadoDelPrecio(l, compra) {
  const c = cuentaDelSobreprecio(l);
  if (!c) return resumenDeVenta(l, compra);
  return <>{cantidad(l.cantidad, l.unidad)} × {soles(Math.abs(c.diferencia))} {c.diferencia < 0 ? 'menos' : 'más'} = <strong className={contra(l.sobreprecio)}>{conSigno(l.sobreprecio)}</strong></>;
}

/** Si a este producto le falta, cuánto cubren los demás. Si no, con cuánto aporta a la compra. */
function resultadoDeLaCompensacion(l, compra, cubierto) {
  if (cubierto) return cubierto.falta === cubierto.total ? <strong className="compra__contra">Faltan {soles(cubierto.falta)}</strong> : cubierto.falta ? <><strong className="compra__contra">Faltan {soles(cubierto.falta)}</strong> de {soles(cubierto.total)}</> : <><strong>Cubierto</strong> por la compra</>;
  if (!cuenta(l)) return 'Este producto no cuenta';
  if (l.precioReal === null) return 'Falta el precio real';
  return l.sobreprecio > 0 ? <>Aporta <strong>{soles(l.sobreprecio)}</strong> a la compra</> : 'No necesita compensación';
}

/** Qué hacer ante una observación, un caso por línea. */
function Pasos({ texto }) {
  const { antes, casos } = pasosDe(texto);
  return <div className="hoja__pasos">{antes && <p>{antes}</p>}{casos.length > 0 && <ul>{casos.map((c) => <li key={c}>{c}</li>)}</ul>}</div>;
}

const TEMAS = [['precios', 'Precios'], ['pago', 'Pago al vendedor'], ['calculo', 'Cálculo'], ['decisiones', 'Decisiones anteriores'], ['datos', 'Datos de la venta']];

/** Todo el detalle de un producto en el panel lateral, un tema a la vez. Un tema sin nada que mostrar no se ofrece. */
function DetallePorTemas({ l, compra, periodo, calculo, pago, editable, nombre, abierto, onCerrar }) {
  const { datos } = useDatos();
  const { perfil, guardar } = usePerfil();
  const otras = useMemo(() => contextoDeVenta(calculo.lineas, l).producto.ventas, [calculo, l]);
  const conDecisiones = useMemo(() => hayAntecedentes(datos, periodo, l), [datos, periodo, l]);
  const temas = TEMAS.filter(([id]) => id !== 'decisiones' || conDecisiones);
  const tema = temas.some(([id]) => id === perfil.temaDelDetalle) ? perfil.temaDelDetalle : 'precios';
  const comparacion = comparacionDe(compra);
  return (
    <PanelLateral abierto={abierto} ancho="amplio" antetitulo={`${nombreDe(l)}, ${fecha(l.fecha)}`} titulo={l.descripcion} onCerrar={onCerrar} pie={<Boton onClick={onCerrar}>Cerrar</Boton>}>
      <div className="hoja__detalle">
        <Segmentado etiqueta="Detalle de la venta" valor={tema} onCambio={(id) => guardar({ temaDelDetalle: id })} opciones={temas} />
        <div key={tema} className="hoja__tema">
          {tema === 'precios' && <><PromocionDeLaVenta linea={l} periodo={periodo} /><PreciosDeLaVenta linea={l} otras={otras} /><CompararVenta linea={l} calculo={calculo} enCaso /></>}
          {tema === 'pago' && <><ResultadoVenta linea={l} calculo={calculo} />{pago && <PagoDeLaCompra op={pago} />}{comparacion && <Comparacion datos={comparacion} detalle />}{editable && <EfectoDelCaso linea={l} periodo={periodo} calculo={calculo} nombre={nombre} />}</>}
          {tema === 'calculo' && <CuentaVenta pasos={explicarVenta(l)} />}
          {tema === 'decisiones' && <Antecedentes linea={l} periodo={periodo} />}
          {tema === 'datos' && <><DatosDelCaso linea={l} vendedor={datos.vendedores.find((v) => v.codigo === l.codigoVendedor)} /><DatosDeSieerp linea={l} /></>}
        </div>
      </div>
    </PanelLateral>
  );
}

/** Un producto que no está elegido. Si no tiene nada por resolver, se da por revisado desde su fila. */
function Fila({ l, url, editable, onAceptar }) {
  const falta = editable && faltaRevisar(l) && !enConsulta(l);
  return (
    <tr className={cx('hoja__fila', !cuenta(l) && 'hoja__fila--excluida')} data-venta={l.id} onClick={(e) => { if (!e.target.closest('a, button')) e.currentTarget.querySelector('a').click(); }}>
      <Celdas l={l} url={url} />
      <td className="hoja__estado">
        {!falta ? (editable || !faltaRevisar(l)) && <Estado l={l} />
          : l.observaciones.length ? <Boton onClick={(e) => e.currentTarget.closest('tr').querySelector('a').click()} aria-label={`Revisar ${l.descripcion}`}>Revisar</Boton>
            : <Boton icono={IconMarcarRevisada} onClick={() => onAceptar(l)} aria-label={`${ACEPTAR}, marcar como revisada ${l.descripcion}`}>{ACEPTAR}</Boton>}
      </td>
    </tr>
  );
}

/** La fila del producto elegido. Su botón es la decisión principal, en la misma columna que los demás. */
function FilaElegida({ l, url, enFila, editable }) {
  return (
    <tr className={cx('hoja__fila hoja__fila--actual', !cuenta(l) && 'hoja__fila--excluida')} data-venta={l.id}>
      <Celdas l={l} url={url} actual />
      <td className="hoja__estado">{enFila ? <span data-accion="revisada" className="accion-recomendada">{enFila.boton}</span> : (editable || !faltaRevisar(l)) && <Estado l={l} />}</td>
    </tr>
  );
}

/** Dónde va cada decisión: junto al dato que cambia. Las que faltan aquí van en "Qué revisar". */
const LUGAR = { corregir: 'precio', 'editar-producto': 'precio', quitar: 'precio', excluir: 'producto', incluir: 'producto', pendiente: 'producto', equivalentes: 'producto' };

/** El producto elegido: qué pasó con su precio, quién lo compensa y qué hay que revisar, en tres tarjetas iguales. */
function FichaDelProducto({ l, compra, periodo, calculo, pago, editable, nombre, r, acciones, onUnir, onResuelta }) {
  const [detalle, setDetalle] = useState(false);
  useEffect(() => setDetalle(false), [l.id]);
  const escribiendo = Boolean(r.consultando || r.corrigiendo);
  const en = (lugar) => acciones.filter((a) => (LUGAR[a.id] ?? 'revisar') === lugar).map(({ id, boton }) => <span key={id} data-accion={id} className={id === r.recomendada ? 'accion-recomendada' : undefined}>{boton}</span>);
  const pendiente = editable && faltaRevisar(l);
  const conRegla = cuenta(l) && l.tipoDoc !== 'NC' && l.precioReal;
  const cubierto = conRegla ? coberturaDe(l, compra) : null;
  const comparacion = comparacionDe(compra);
  const paquete = cuentaDelSobreprecio(l)?.paquete;
  const observaciones = r.motivos.filter((o) => o !== 'EN_CONSULTA');
  return (
    <section className="hoja__ficha" aria-label={l.descripcion} data-recorrido="caso-decision">
      <div key={l.id} className="hoja__decidir">
        <header className="hoja__producto">
          <h3>{l.descripcion}</h3>
          {en('producto').filter((b) => b.key === 'equivalentes')}
          {!escribiendo && r.motivo}
          {en('producto').filter((b) => b.key !== 'equivalentes')}
          <Boton onClick={() => setDetalle(true)} data-recorrido="caso-datos">Ver todo el detalle</Boton>
        </header>
        {l.version && <VersionesVenta linea={l} />}
        {l.cambio && <CambioVenta cambio={l.cambio} />}
        {r.borradores}
        {r.formularioConsulta}
        {r.formularioCorreccion}
        {!escribiendo && <ObsequioDeLaCompra linea={l} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} />}
        {!escribiendo && editable && <SugerenciaDeUnir compra={compra} linea={l} calculo={calculo} onUnir={onUnir} />}
        {r.consulta}
        {!escribiendo && (
          <div className="hoja__tarjetas">
            <Tarjeta titulo="Precio" className="hoja__tarjeta--precio" resultado={resultadoDelPrecio(l, compra)} acciones={en('precio')}>
              {conRegla && <ReglaDePrecio marcas={enRegla(l.precioReal, l.precioVenta)} centro={{ nombre: 'Precio real', valor: l.precioReal }} precio={{ nombre: 'Se vendió a', valor: l.precioVenta }} />}
              {l.listaPrecio && <p>Lista: {l.listaPrecio.lista ?? 'Sin nombre'}, desde el {fecha(l.listaPrecio.desde)}</p>}
              {paquete && <p>{paquete}</p>}
              <DetalleCorreccion linea={l} />
            </Tarjeta>
            <Tarjeta titulo="Compensación" resultado={resultadoDeLaCompensacion(l, compra, cubierto)} acciones={editable && (
              <>
                {l.tipoDoc !== 'NC' && <Boton onClick={() => onUnir({})} data-recorrido="unir-compra">Unir con otra compra</Boton>}
                {seAjusta(compra, calculo) && <DescuentoDeLaCompra compra={compra} periodo={periodo} calculo={calculo} cliente={clienteDe(compra)} />}
              </>
            )}>
              {cubierto ? <Cobertura datos={cubierto} titulo={null} /> : comparacion && <Comparacion datos={comparacion} />}
            </Tarjeta>
            <Tarjeta titulo="Qué revisar" className="hoja__tarjeta--revisar" acciones={en('revisar')}
              resultado={l.estado === ESTADO_LINEA.EXCLUIDA ? 'Producto excluido' : !faltaRevisar(l) ? 'Producto revisado' : observaciones.length === 0 ? 'Sin observaciones' : observaciones.length === 1 ? TEXTO_OBS[observaciones[0]].nombre : `${observaciones.length} observaciones`}>
              <MotivosDeLaVenta linea={l} periodo={periodo} calculo={calculo} saldo={compra.resultado} resumidos={YA_EXPLICADAS} sinNombre={observaciones.length === 1}
                pasos={(o) => pendiente && <Pasos texto={recomendar(o, compra, l)} />} />
              {pendiente && !observaciones.length && <p>Si los precios son correctos, haz clic en "Está bien".</p>}
              <NotaRevisada linea={l} />
              {!editable && <p>El periodo está cerrado y sus ventas no se pueden corregir.</p>}
            </Tarjeta>
          </div>
        )}
      </div>
      {r.panelProducto}
      {/* Los gestos del panel llegan a la hoja por React: sin esto, deslizar en él cambiaría de compra. */}
      <span onPointerDown={detener} onWheel={detener}><DetallePorTemas l={l} compra={compra} periodo={periodo} calculo={calculo} pago={pago} editable={editable} nombre={nombre} abierto={detalle} onCerrar={() => setDetalle(false)} /></span>
    </section>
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
        </span>
        {unido?.fecha && <span className="nota">{['Unida a mano', unido.persona && `por ${unido.persona}`].filter(Boolean).join(' ')}{unido.motivo ? `. Motivo: ${unido.motivo}` : ''}</span>}
      </th>
      <td className={cx('fin hoja__sobreprecio', contra(sobreprecio))}>{conSigno(sobreprecio)}</td>
      <td className="fin">{soles(sumar(suyas.map((l) => l.comision)))}</td>
      <td className="hoja__estado">{onSeparar && l0.tipoDoc !== 'NC' && compra.documentos.length > 1 && <Boton onClick={() => onSeparar(clave, l0)} aria-label={`Separar ${nombreDe(l0)} de la compra`}>Separar</Boton>}</td>
    </tr>
  );
}

/** La suma de la compra, bajo las columnas que suma: si se compensa, cuánto sobra o falta y qué recibe el vendedor. */
function Suma({ compra, calculo, pago }) {
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const montos = [
    ['Suma del sobreprecio', compra.resultado],
    ['Suma de la comisión', sumar(compra.ventas.filter(cuenta).map((l) => l.comision))],
    pago && ['El vendedor recibe', pago.resultado.valor],
  ].filter(Boolean);
  return (
    <footer className={`hoja__suma hoja__suma--${v.tono}`} aria-label="Resultado de la compra" data-recorrido="caso-pago">
      <div className="hoja__veredicto compra__resultado" aria-live="polite"><h3>{v.titulo}</h3><p>{v.texto}</p></div>
      <dl className="hoja__montos">
        {montos.map(([nombre, valor], i) => <div key={nombre}><dt><span className="solo-lectores">{nombre}</span>{i === 2 && <span aria-hidden="true">Recibe</span>}</dt><dd className={contra(valor)}>{soles(valor)}</dd></div>)}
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
  const [unir, setUnir] = useState(null);
  const url = useUrlDeVenta();
  const { compra } = useMemo(() => contextoDeVenta(calculo.lineas, linea), [calculo, linea]);
  const pago = useCuentaDeLaCompra(compra, calculo);
  const acciones = useAcciones({ compra, linea, periodo, calculo });
  const r = useRevision({ linea, periodo, calculo, editable, onResuelta });
  const disponibles = editable && !r.consultando && !r.corrigiendo ? r.accionesDisponibles(ACEPTAR) : [];
  const enFila = disponibles.find((a) => a.id === r.recomendada && a.id === 'revisada');
  const hoja = useRef(null);
  const vista = useRef(null);
  // Al abrir la compra o pasar a otro producto, sus decisiones quedan a la vista. Si se decidió con el teclado, Enter sirve otra vez para el siguiente.
  useEffect(() => {
    if (vista.current === linea.id) return;
    const primera = !vista.current;
    vista.current = linea.id;
    const en = (s) => hoja.current.querySelector(s);
    const mostrar = () => { if (hoja.current) mostrarTramo(en('.hoja__cuerpo'), en('.hoja__fila--actual'), en('.hoja__fila--actual'), en('.hoja__tabla thead').offsetHeight); };
    mostrar();
    // Al entrar, la letra puede llegar después y mover las filas.
    if (primera && document.fonts.status !== 'loaded') document.fonts.ready.then(mostrar);
    if (!primera && document.activeElement === document.body) (en(':is(.hoja__fila--actual, .hoja__ficha) .accion-recomendada button') ?? en('.hoja__fila--actual a')).focus({ preventScroll: true });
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
        <CambiosDeLaCompra compra={compra} periodo={periodo} cliente={clienteDe(compra)} />
        <Boton icono={IconBuscar} onClick={() => onPreguntar()} data-recorrido="preguntar">Preguntar sobre esta compra</Boton>
      </header>
      <div className="hoja__cuerpo">
        <table className="hoja__tabla" data-recorrido="caso-sobreprecio">
          <caption className="solo-lectores">Sobreprecio de cada producto</caption>
          <thead><tr><th scope="col">Producto</th><th scope="col" className="fin">Cantidad</th><th scope="col" className="fin">Precio de venta</th><th scope="col" className="fin">Precio real</th><th scope="col" className="fin">Sobreprecio</th><th scope="col" className="fin">Comisión</th><th scope="col" className="hoja__estado">Revisión</th></tr></thead>
          {compra.documentos.map(({ clave, ventas }) => (
            <tbody key={clave}>
              {(varios || unidos[clave]?.fecha) && <FilaDocumento compra={compra} clave={clave} ventas={ventas} unido={unidos[clave]} onSeparar={editable ? acciones.separar : undefined} />}
              {ventas.map((l) => (l.id === linea.id
                ? <FilaElegida key={l.id} l={l} url={url} enFila={enFila} editable={editable} />
                : <Fila key={l.id} l={l} url={url} editable={editable} onAceptar={aceptar} />))}
            </tbody>
          ))}
        </table>
        <Notas compra={compra} calculo={calculo} />
      </div>
      <Suma compra={compra} calculo={calculo} pago={pago} />
      <FichaDelProducto l={linea} compra={compra} periodo={periodo} calculo={calculo} pago={pago} editable={editable} nombre={nombre} r={r} acciones={disponibles.filter((a) => a !== enFila)} onUnir={setUnir} onResuelta={onResuelta} />
      {/* El panel se dibuja fuera de la hoja, pero sus gestos llegan a ella por React: sin esto, deslizar en él cambiaría de compra. */}
      <span onPointerDown={detener} onWheel={detener}><PanelUnir abierto={Boolean(unir)} inicial={unir?.clave} compra={compra} periodo={periodo} calculo={calculo} onCerrar={() => setUnir(null)} onUnir={acciones.unir} /></span>
    </section>
  );
}
