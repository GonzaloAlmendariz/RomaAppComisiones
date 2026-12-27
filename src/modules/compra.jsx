// La compra de un cliente completa: todos los productos que un vendedor le vendió en un día, en uno o varios
// documentos. Lo vendido por debajo del precio real se compensa dentro de ella, y eso solo se ve con todo junto.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { compraCompleta, comprasParaUnir, deOtrosVendedores, liquidacionDe, obsequioPosible, reglaDe, resumirCompra, seAjusta, sinPrecio } from '../domain/compras.js';
import { porcentaje, sumar } from '../domain/dinero.js';
import { accionRecomendada } from '../domain/observaciones.js';
import { resultadoDeVenta } from '../domain/resultadoVenta.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { cantidad, enLista, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAlDia, IconDocumento, IconExcluir, IconInfo, IconMarcarRevisada, IconObservacion } from '../lib/icons.js';
import { corregirLinea, marcarRevisada, registrar, separarDeCompra, todos, unirACompra } from '../store/mutators.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { Operacion } from '../ui/cuenta.jsx';
import { Comparacion } from '../ui/dibujos.jsx';
import { CampoParrafo, PanelLateral } from '../ui/formulario.jsx';
import { llevarALaVista } from '../ui/movimiento.js';
import { Boton, Chip } from '../ui/ui.jsx';
import { CambiosDeLaCompra, DescuentoDeLaCompra } from './ajustes.jsx';
import { seReviso } from './comun.jsx';
import { DetalleVenta } from './detalleVenta.jsx';
import { comparacionDe } from './dibujosCompra.js';
import { porUnidad } from './textosCaso.js';

const cx = (...c) => c.filter(Boolean).join(' ');
export const nombreDe = (l) => `${TIPOS_DOC[l.tipoDoc]} ${l.serie}-${l.numero}`;
export const cuenta = (l) => l.estado !== ESTADO_LINEA.EXCLUIDA;
export const clienteDe = (compra) => (compra.clientes.length ? enLista(compra.clientes.map(nombrePropio)) : 'Cliente sin nombre');

/** Si unos productos de la compra cubren lo que otros se vendieron por debajo del precio real. */
export function veredicto(compra, regla = 'compra') {
  const { compensacion, aFavor, enContra, resultado, falta, asumido } = compra;
  if (compra.ventas.every((l) => l.tipoDoc === 'NC')) return { tono: 'neutro', titulo: 'Devolución sin su venta en el periodo', texto: 'No se descuenta sobreprecio al vendedor.' };
  const montos = `Hay ${soles(enContra)} por debajo del precio real y ${aFavor ? `${soles(aFavor)} por encima` : 'ningún producto por encima'}.`;
  const devuelta = !compra.total && !resultado && compra.ventas.some((l) => cuenta(l) && l.tipoDoc === 'NC') && compra.ventas.some((l) => cuenta(l) && l.tipoDoc !== 'NC');
  if (devuelta) return { tono: 'neutro', titulo: 'La compra se devolvió completa', texto: 'Las devoluciones dejan el sobreprecio en cero. No se descuenta nada al vendedor.' };
  const incompletos = sinPrecio(compra);
  if (incompletos.length) {
    return { tono: 'advertencia', titulo: `Falta el precio real de ${incompletos.length === 1 ? incompletos[0].descripcion : `${incompletos.length} productos`}`, montos: enContra ? montos : undefined,
      texto: compra.ventas.length > 1 ? 'Con ese dato se sabe si la compra se compensa.' : 'Con ese dato se sabe si se vendió por debajo.' };
  }
  if (compensacion === 'nada') return { tono: 'neutro', titulo: 'Ningún producto bajo el precio real', texto: aFavor ? `Hay ${soles(aFavor)} de sobreprecio para la empresa.` : 'No hay nada por compensar.' };
  if (compensacion === 'completa') return { tono: 'exito', titulo: 'La compra se compensa', montos, texto: resultado ? `Sobran ${soles(resultado)} para la empresa.` : 'El resultado es cero.' };
  const destino = regla === 'excel' ? 'Se eligió el descuento del Excel de comisiones.' : regla === 'vendedor' ? 'El periodo se cerró cuando esa diferencia se compensaba con otras compras del vendedor.'
    : asumido ? (falta ? `Se descuentan ${soles(falta)} y la empresa asume ${soles(asumido)}.` : 'La empresa lo asume. No se descuenta nada.')
      : 'Se descuentan de la comisión, antes de la retención.';
  return { tono: falta ? 'advertencia' : 'neutro', titulo: `Faltan ${soles(-resultado)} por compensar`, montos, texto: destino };
}

/** Sobreprecio de una venta como una barra desde el centro: a la derecha suma, a la izquierda resta. */
export function Balance({ monto, maximo }) {
  const ancho = maximo ? (Math.abs(monto) / maximo) * 50 : 0;
  return (
    <span className="balance" aria-hidden="true">
      {monto !== 0 && <span className={cx('balance__barra', monto < 0 ? 'balance__barra--contra' : 'balance__barra--favor')} style={{ inlineSize: `${ancho}%` }} />}
    </span>
  );
}

/** Un dato de la venta con su rótulo y, debajo, lo que ayuda a leerlo. */
function Cifra({ nombre, valor, nota, contra = false, children }) {
  return (
    <div className="compra__cifra">
      <dt>{nombre}</dt>
      <dd className={contra ? 'compra__contra' : undefined}>{valor}{children}</dd>
      {nota && <dd className="nota">{nota}</dd>}
    </div>
  );
}

/** Una venta en su propio contenedor: qué se vendió, a qué precio, contra cuál se compara y qué deja. */
function ProductoDeLaCompra({ l, actual, url, maximo, onElegir }) {
  const suma = cuenta(l);
  const comparada = l.precioReal !== null;
  const diferencia = comparada ? l.precioVenta - l.precioReal : 0;
  return (
    // Los datos de la venta también la eligen al hacer clic. El teclado y los lectores de pantalla usan su botón.
    <div data-venta={l.id} className={cx('compra__producto', actual && 'compra__producto--actual', !suma && 'compra__producto--excluido')}
      onClick={(e) => { if (!e.target.closest('a, button')) e.currentTarget.querySelector('a')?.click(); }}>
      <div className="compra__nombre">
        <div>
          <strong aria-current={actual || undefined}>{l.descripcion}</strong>
          <span className="nota">{cantidad(l.cantidad, l.unidad)}, código {l.codigoProducto}</span>
        </div>
        {(!suma || l.estado === ESTADO_LINEA.POR_REVISAR || l.provis || seReviso(l)) && (
          <span className="lista-chips">
            {l.estado === ESTADO_LINEA.POR_REVISAR && <Chip tono="advertencia">Con observación</Chip>}
            {seReviso(l) && <Chip tono="exito">Revisada</Chip>}
            {!suma && <Chip tono="neutro">Excluida</Chip>}
            {l.provis && <Chip tono="neutro">Provis</Chip>}
          </span>
        )}
        {actual ? <span className="compra__elegida">Venta elegida</span>
          : <Link className="boton boton--secundario" to={url} onClick={onElegir} aria-label={`${faltaRevisar(l) ? 'Revisar' : 'Cambiar'} ${l.descripcion}`}><span>{faltaRevisar(l) ? 'Revisar esta venta' : 'Cambiar esta venta'}</span></Link>}
      </div>
      <dl className="compra__cifras">
        <Cifra nombre="Precio de venta" valor={soles(l.precioVenta)} nota={`Total ${soles(l.total)}`} />
        <Cifra nombre="Precio real" valor={comparada ? soles(l.precioReal) : 'Sin dato'} />
        <Cifra nombre="Sobreprecio" valor={!suma ? 'No cuenta' : comparada ? soles(l.sobreprecio) : 'Sin comparar'} contra={suma && l.sobreprecio < 0}
          nota={comparada && (diferencia ? `${soles(Math.abs(diferencia))} ${diferencia < 0 ? 'menos' : 'más'} ${porUnidad(l)}` : 'Vendido al precio real')}>
          <Balance monto={suma ? l.sobreprecio ?? 0 : 0} maximo={maximo} />
        </Cifra>
        <Cifra nombre="Comisión" valor={soles(l.comision)} />
      </dl>
    </div>
  );
}

/** La misma pantalla con otra venta elegida. */
export function useUrlDeVenta() {
  const lugar = useLocation();
  return (id) => { const p = new URLSearchParams(lugar.search); p.set('linea', id); return `${lugar.pathname}?${p}`; };
}
/** La escala común de las barras de la compra. */
export const mayorSobreprecio = (compra) => compra.ventas.reduce((a, l) => Math.max(a, cuenta(l) ? Math.abs(l.sobreprecio ?? 0) : 0), 0);

/**
 * Los productos de la compra: un contenedor por documento y, dentro, uno por venta.
 * @param contenido  (venta) => su detalle, siempre a la vista
 * @param decision   en el panel lateral, lo que se puede hacer con la venta elegida
 * @param onSeparar  solo si se puede cambiar
 */
function Productos({ compra, linea, unidos = {}, contenido, decision, onElegir, onSeparar }) {
  const url = useUrlDeVenta();
  const maximo = mayorSobreprecio(compra);
  return (
    <div className="compra__documentos">
      {compra.documentos.map(({ clave, ventas }) => {
        const [l0] = ventas;
        const datos = [nombreDe(l0), l0.fecha !== compra.fecha && fecha(l0.fecha), compra.clientes.length > 1 && l0.cliente && nombrePropio(l0.cliente)].filter(Boolean);
        const unido = unidos[clave];
        return (
          <section key={clave} className="compra__boleta" aria-label={nombreDe(l0)}>
            <header className="compra__documento">
              <IconDocumento className="icono" aria-hidden="true" />
              <h4>{datos.join(', ')}</h4>
              <p className="nota">{plural(ventas.length, 'producto', 'productos')}, {soles(sumar(ventas.filter(cuenta).map((l) => l.total)))}</p>
              {onSeparar && l0.tipoDoc !== 'NC' && compra.documentos.length > 1 && <Boton onClick={() => onSeparar(clave, l0)} aria-label={`Separar ${nombreDe(l0)} de la compra`}>Separar de la compra</Boton>}
              {unido?.fecha && <p className="nota compra__union">{['Unida a mano', unido.persona && `por ${unido.persona}`].filter(Boolean).join(' ')}{unido.motivo ? `. Motivo: ${unido.motivo}` : ''}</p>}
            </header>
            <ul>
              {ventas.map((l) => {
                const actual = l.id === linea.id;
                return (
                  <li key={l.id} className={cx('compra__venta', actual && 'compra__venta--actual')}>
                    <ProductoDeLaCompra l={l} actual={actual} url={url(l.id)} maximo={maximo} onElegir={onElegir} />
                    {decision && actual && <div className="compra__decision">{decision}</div>}
                    {contenido(l)}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Comisión, retención y diferencia de precio de una venta, en una sola cuenta. */
function cuentaDeLaVenta(linea, r) {
  const mas = (nombre, valor) => valor > 0 && { nombre, valor, tipo: 'soles', operador: '+' };
  const menos = (nombre, valor) => valor > 0 && { nombre, valor, tipo: 'soles', operador: '−' };
  const nombreComision = !linea.nivelComision ? 'Comisión, sin alcanzar la cuota'
    : `${linea.comisionNivel === linea.comision2 && linea.nivelComision > 1 ? 'Comisión 2' : 'Comisión 1'}, ${soles(linea.comisionNivel)} por ${cantidad(linea.cantidad, linea.unidad)}`;
  return {
    terminos: [
      { nombre: nombreComision, valor: r.comisionBruta, tipo: 'soles' },
      menos('Rebaja por el precio de venta', r.rebaja),
      menos('Diferencia con el precio real', r.diferencia),
      mas('Compensado con la compra', r.enDocumento + r.enOtras),
      mas('Asumido por la empresa', r.asumido),
      menos(`Retención de ${String(r.porcentaje).replace('.', ',')} %`, r.retencion),
      mas('Retención que baja en sus otras comisiones', -r.retencion),
    ].filter(Boolean),
    resultado: { nombre: 'Resultado para el vendedor', valor: r.resultado, tipo: 'soles' },
  };
}

/** Lo que la compra le deja al vendedor, como una cuenta. */
export function useCuentaDeLaCompra(compra, calculo) {
  const liq = liquidacionDe(calculo, compra.primera);
  return useMemo(() => {
    const partes = compra.ventas.map((l) => [l, resultadoDeVenta(l, calculo.lineas, liq)]).filter(([, r]) => r);
    if (!partes.length) return null;
    if (partes.length === 1) return cuentaDeLaVenta(...partes[0]);
    const suma = (campo) => sumar(partes.map(([, r]) => r[campo]));
    const pct = partes[0][1].porcentaje;
    const falta = Math.max(0, suma('diferencia') - suma('enDocumento') - suma('enOtras') - suma('asumido'));
    // Cada venta redondea su retención: en la compra se redondea una sola vez, para que la cuenta se pueda rehacer.
    const enConjunto = porcentaje(suma('comision') - falta, pct);
    const retencion = Math.abs(enConjunto - suma('retencion')) <= partes.length ? enConjunto : suma('retencion');
    return {
      terminos: [
        { nombre: `Comisión de ${plural(partes.length, 'producto', 'productos')}`, valor: suma('comision'), tipo: 'soles' },
        falta > 0 && { nombre: 'Sobreprecio sin compensar', valor: falta, tipo: 'soles', operador: '−' },
        retencion !== 0 && { nombre: `Retención de ${String(pct).replace('.', ',')} %`, valor: Math.abs(retencion), tipo: 'soles', operador: retencion < 0 ? '+' : '−' },
      ].filter(Boolean),
      resultado: { nombre: 'Pago por la compra', valor: suma('comision') - falta - retencion, tipo: 'soles' },
    };
  }, [compra, calculo, liq]);
}

/** La cuenta completa del pago, después de las ventas que la forman. */
export function PagoDeLaCompra({ op }) {
  return (
    <section className="compra__pago" aria-label="Pago al vendedor por la compra" data-recorrido="caso-pago">
      <h3>Pago al vendedor por la compra</h3>
      <Operacion op={op} />
    </section>
  );
}

/** Notas de lo que el resultado no dice por sí solo. */
export function Notas({ compra, calculo }) {
  const ajenas = useMemo(() => deOtrosVendedores(calculo.lineas, compra), [calculo, compra]);
  const con = (motivo) => compra.ventas.some((l) => cuenta(l) && l.observaciones.includes(motivo));
  // Lo que ya dice el resultado no se repite.
  const otros = sinPrecio(compra).length ? [] : compra.sinComparar;
  const ajuste = compra.asumido ? compra.descuento : null;
  const notas = [
    ajuste && `Motivo del ajuste: ${ajuste.motivo}`,
    ajuste && ajuste.faltaba !== compra.sinCubrir && `La compra cambió después del ajuste: entonces faltaban ${soles(ajuste.faltaba)} y ahora ${soles(compra.sinCubrir)}. Comprueba si el ajuste sigue valiendo.`,
    otros.length > 0 && `El resultado no incluye ${enLista(otros.map((l) => l.descripcion))}, sin precio real para comparar.`,
    con('BAJO_PRECIO_MINIMO') && 'Lo vendido bajo el precio mínimo requiere aprobación de gerencia, aunque se compense.',
    con('VERSIONES') && 'Un producto tiene varias versiones por decidir y todas están sumadas.',
    ajenas.length > 0 && `El documento tiene además ${plural(ajenas.length, 'producto', 'productos')} de ${enLista([...new Set(ajenas.map((l) => nombrePropio(l.nombreVendedor)))])}, que no ${ajenas.length === 1 ? 'suma' : 'suman'} aquí.`,
  ].filter(Boolean);
  return notas.length > 0 && <div className="compra__notas">{notas.map((n) => <p key={n} className="nota">{n}</p>)}</div>;
}

const ICONO_VEREDICTO = { exito: IconAlDia, advertencia: IconObservacion };

/** El resultado de la compra: qué se vendió por debajo, qué lo cubre y qué falta o sobra. */
function Resultado({ compra, linea, periodo, calculo, pago, editable }) {
  const url = useUrlDeVenta();
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const Icono = ICONO_VEREDICTO[v.tono] ?? IconInfo;
  const comparacion = comparacionDe(compra);
  return (
    <section className={`compra__resultado compra__resultado--${v.tono}`} aria-label="Resultado de la compra">
      <span key={v.tono} className="compra__sello" aria-hidden="true"><Icono className="icono" /></span>
      <div><h3>{v.titulo}</h3><p>{v.texto}</p></div>
      {comparacion && <Comparacion datos={comparacion} />}
      {compra.ventas.length > 1 && <SobreprecioPorProducto compra={compra} linea={linea} editable={editable} url={url} />}
      {editable && seAjusta(compra, calculo) && <div className="compra__ajuste"><DescuentoDeLaCompra compra={compra} periodo={periodo} calculo={calculo} cliente={clienteDe(compra)} /></div>}
      {pago && <p className="compra__recibe">El vendedor recibe por esta compra <strong className={pago.resultado.valor < 0 ? 'compra__contra' : undefined}>{soles(pago.resultado.valor)}</strong></p>}
    </section>
  );
}

/** El estado de la revisión de un producto: su número si falta, o cómo quedó. */
function EstadoDelProducto({ l, n, editable }) {
  const [tono, nombre] = editable && faltaRevisar(l) ? ['falta', 'Por revisar'] : cuenta(l) ? ['listo', 'Revisado'] : ['excluido', 'Excluido'];
  const Icono = { listo: IconMarcarRevisada, excluido: IconExcluir }[tono];
  return <span className={`compra__orden compra__orden--${tono}`} title={nombre}>{Icono ? <Icono className="icono" aria-hidden="true" /> : n}<span className="solo-lectores">, {nombre}</span></span>;
}

/** El sobreprecio de cada producto y la suma que da el resultado de la compra. Una fila lleva a su producto. */
function SobreprecioPorProducto({ compra, linea, editable, url }) {
  const ventas = compra.documentos.flatMap((d) => d.ventas);
  const maximo = mayorSobreprecio(compra);
  return (
    <table className="compra__suma" data-recorrido="caso-sobreprecio">
      <caption>Sobreprecio de cada producto</caption>
      <thead><tr><th scope="col">Producto</th><th scope="col" className="fin compra__suma-precio">Precio de venta</th><th scope="col" className="fin compra__suma-precio">Precio real</th><th scope="col" className="compra__suma-barra"><span className="solo-lectores">Gráfico</span></th><th scope="col" className="fin">Sobreprecio</th></tr></thead>
      <tbody>
        {ventas.map((l, i) => {
          const actual = l.id === linea.id;
          const monto = cuenta(l) ? l.sobreprecio : null;
          return (
            <tr key={l.id} aria-current={actual || undefined} onClick={(e) => { if (!e.target.closest('a')) e.currentTarget.querySelector('a').click(); }}>
              <th scope="row"><span><EstadoDelProducto l={l} n={i + 1} editable={editable} /><Link to={url(l.id)}>{l.descripcion}</Link></span></th>
              <td className="fin compra__suma-precio">{soles(l.precioVenta)}</td>
              <td className="fin compra__suma-precio">{l.precioReal === null ? 'Sin dato' : soles(l.precioReal)}</td>
              <td className="compra__suma-barra"><Balance monto={monto ?? 0} maximo={maximo} /></td>
              <td className={cx('fin', monto < 0 && 'compra__contra')}>{!cuenta(l) ? 'No cuenta' : l.precioReal === null ? 'Sin comparar' : soles(monto)}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot><tr><th scope="row">Sobreprecio de la compra</th><td className="compra__suma-precio" /><td className="compra__suma-precio" /><td className="compra__suma-barra" /><td className={cx('fin', compra.resultado < 0 && 'compra__contra')}>{soles(compra.resultado)}</td></tr></tfoot>
    </table>
  );
}

/** Unir la compra con otra: del mismo cliente, o de otro si la encargada lo decide, con su motivo. */
export function PanelUnir({ abierto, inicial = null, compra, periodo, calculo, onCerrar, onUnir }) {
  const [clave, setClave] = useState(null);
  useEffect(() => { if (abierto) setClave(inicial); }, [abierto, inicial]);
  const [motivo, setMotivo] = useState('');
  const [intentado, setIntentado] = useState(false);
  const lista = useRef(null);
  const opciones = useMemo(() => (abierto ? comprasParaUnir(calculo.lineas, compra) : []), [abierto, calculo, compra]);
  const elegida = opciones.find((c) => c.clave === clave);
  const juntas = elegida && resumirCompra(compra.clave, [...compra.ventas, ...elegida.ventas]);
  const faltaMotivo = Boolean(elegida && !elegida.mismoCliente && !motivo.trim());
  const cerrar = () => { setClave(null); setMotivo(''); setIntentado(false); onCerrar(); };
  const unir = () => {
    setIntentado(true);
    if (faltaMotivo) lista.current?.querySelector('textarea')?.focus();
    if (!elegida || faltaMotivo) return;
    onUnir(elegida, motivo.trim());
    cerrar();
  };
  const grupos = [
    ['Del mismo cliente', opciones.filter((c) => c.mismoCliente)],
    ['De otros clientes, el mismo día', opciones.filter((c) => !c.mismoCliente && c.mismoDia)],
    ['De otros clientes, con sobreprecio a favor', opciones.filter((c) => !c.mismoCliente && !c.mismoDia)],
  ].filter(([, suyas]) => suyas.length);
  return (
    <PanelLateral abierto={abierto} ancho="amplio" antetitulo={`${clienteDe(compra)}, ${fecha(compra.fecha)}`} titulo="Unir con otra compra" onCerrar={cerrar} hayCambios={Boolean(motivo.trim())}
      pie={<><Boton variante="primario" disabled={!elegida} title={elegida ? undefined : 'Falta elegir una compra'} onClick={unir}>Unir compras</Boton><Boton onClick={cerrar}>Cerrar</Boton></>}>
      <div className="unir-compra" ref={lista}>
        {!grupos.length && <p>El vendedor no tiene otra compra que se pueda unir en {periodo.estado === 'cerrado' ? 'ese periodo' : 'el periodo'}.</p>}
        {grupos.map(([titulo, suyas]) => (
          <fieldset key={titulo}>
            <legend className="region__titulo">{titulo}</legend>
            {suyas.map((c) => (
              <Fragment key={c.clave}>
              <label className="unir-compra__opcion">
                <input type="radio" name="compra" checked={c.clave === clave} onChange={() => setClave(c.clave)} />
                <span><strong>{clienteDe(c)}</strong><span className="nota">{fecha(c.fecha)}. {enLista(c.documentos.map((d) => nombreDe(d.ventas[0])))}</span></span>
                <span className="fin"><strong className={c.resultado < 0 ? 'compra__contra' : undefined}>{soles(c.resultado)}</strong><span className="nota">Sobreprecio</span></span>
              </label>
              {c === elegida && (
                <div className="unir-compra__resultado">
                  <p><strong>Juntas:</strong> {juntas.resultado < 0 ? `faltan ${soles(-juntas.resultado)} por compensar` : juntas.resultado ? `sobran ${soles(juntas.resultado)}` : 'el resultado es cero'}.</p>
                  {!c.mismoCliente && <CampoParrafo etiqueta="Motivo para compensar con otro cliente" valor={motivo} onCambio={setMotivo} error={faltaMotivo ? 'Escribe el motivo, por ejemplo la movilidad de una entrega.' : undefined} mostrar={intentado} />}
                </div>
              )}
              </Fragment>
            ))}
          </fieldset>
        ))}
      </div>
    </PanelLateral>
  );
}

/** Lo que se puede cambiar en una compra. Cada cambio se puede deshacer y queda en el historial. */
export function useAcciones({ compra, linea, periodo, calculo }) {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  const lugar = useLocation();
  const navegar = useNavigate();
  const p = new URLSearchParams(lugar.search);
  p.set('linea', linea.id);
  const url = `${lugar.pathname}?${p}`;
  // Al unir o separar cambia el orden de las compras: con la venta en la dirección, la pantalla sigue en ella.
  const quedarse = () => navegar(url, { replace: true });
  const opciones = { volver: { url }, pagos: { periodo, calculo, vendedor: { codigo: linea.codigoVendedor, nombre: liquidacionDe(calculo, linea)?.vendedor.nombre ?? linea.nombreVendedor } } };
  return {
    unir: (otra, motivo) => {
      const detalle = { persona: perfil.nombre, fecha: new Date().toISOString(), ...(motivo ? { motivo } : {}), ...(otra.mismoCliente ? {} : { otroCliente: true }) };
      quedarse();
      const con = enLista(otra.documentos.map((d) => nombreDe(d.ventas[0])));
      mutate(todos(unirACompra(periodo.id, otra.documentos.map((d) => d.clave), compra.clave, detalle),
        registrar({ accion: 'unir-compras', linea: linea.id, con, ...(motivo ? { motivo } : {}), ...(otra.mismoCliente ? {} : { otroCliente: true }) })), { mensaje: `Uniste ${con} a la compra.`, ...opciones });
    },
    separar: (documento, l) => {
      quedarse();
      mutate(todos(separarDeCompra(periodo.id, documento), registrar({ accion: 'separar-compra', linea: l.id, compraDe: linea.id })), { mensaje: `Separaste ${nombreDe(l)} de la compra.`, ...opciones });
    },
    obsequio: ({ precioReal }) => mutate(todos(
      corregirLinea(periodo.id, linea.id, { precioReal }, { motivo: 'Obsequio cubierto por la compra', persona: perfil.nombre, fecha: new Date().toISOString() }),
      registrar({ accion: 'registrar-obsequio', linea: linea.id })), { mensaje: `Registraste ${linea.descripcion} como obsequio.`, ...opciones }),
  };
}

/**
 * La compra dentro del caso: el resultado con lo que recibe el vendedor y sus productos.
 * @param unir     null si el panel está cerrado; si no, { clave } de la compra con que se abre, o {}
 * @param decision           lo que se propone para la compra entera, si va junto al resultado
 * @param decisionDeLaVenta  en el panel lateral, lo que se puede hacer con la venta elegida
 */
export function CompraDelCaso({ compra, linea, periodo, calculo, editable, decision, decisionDeLaVenta, unir, onUnir }) {
  const pago = useCuentaDeLaCompra(compra, calculo);
  const acciones = useAcciones({ compra, linea, periodo, calculo });
  const caja = useRef(null);
  const antes = useRef({ documentos: compra.documentos.length, linea: linea.id });
  // Al unir o separar, lo que cambió está arriba y el resultado vuelve a la vista cuando el panel termina de cerrarse.
  // Al elegir otro producto, su fila queda a la vista aunque se haya cerrado un detalle más arriba.
  useEffect(() => {
    const cambio = antes.current.documentos !== compra.documentos.length ? ['.compra__resultado', 200] : antes.current.linea !== linea.id ? ['.compra__venta--actual', 0] : null;
    antes.current = { documentos: compra.documentos.length, linea: linea.id };
    if (!cambio) return undefined;
    const espera = setTimeout(() => llevarALaVista(caja.current?.querySelector(cambio[0]), cambio[1] ? 'center' : 'start'), cambio[1]);
    return () => clearTimeout(espera);
  }, [compra.documentos.length, linea.id]);
  return (
    <section ref={caja} className="compra" aria-label="Productos de la compra" data-recorrido="caso-compra">
      <Resultado compra={compra} linea={linea} periodo={periodo} calculo={calculo} pago={pago} editable={editable} />
      {decision}
      <Productos compra={compra} linea={linea} unidos={periodo.compras} contenido={(l) => <DetalleVenta linea={l} compra={compra} periodo={periodo} calculo={calculo} />} decision={decisionDeLaVenta} onSeparar={editable ? acciones.separar : undefined} />
      {pago && <PagoDeLaCompra op={pago} />}
      <Notas compra={compra} calculo={calculo} />
      <div className="compra__otras">
        {editable && linea.tipoDoc !== 'NC' && <Boton onClick={() => onUnir({})} data-recorrido="unir-compra">Unir con otra compra</Boton>}
        <CambiosDeLaCompra compra={compra} periodo={periodo} cliente={clienteDe(compra)} />
      </div>
      {/* El panel se dibuja fuera del caso, pero sus gestos llegan a él por React: sin esto, deslizar en él cambiaría de caso. */}
      <span onPointerDown={detener} onWheel={detener}><PanelUnir abierto={Boolean(unir)} inicial={unir?.clave} compra={compra} periodo={periodo} calculo={calculo} onCerrar={() => onUnir(null)} onUnir={acciones.unir} /></span>
    </section>
  );
}
export const detener = (e) => e.stopPropagation();

/** Ventas que solo esperan un visto bueno. Las que necesitan un dato quedan por revisar. */
const porConfirmar = (ventas) => ventas.filter((l) => faltaRevisar(l) && !l.observaciones.includes('EN_CONSULTA') && !l.observaciones.includes('CLIENTE_EXCLUIDO') && accionRecomendada(l.observaciones) === 'revisada');

/** Si todavía no se sabe cuánto se compensa por falta de un precio real. */
export const faltaPrecioReal = (compra) => sinPrecio(compra).length > 0;

/** Las que solo falta confirmar. Sin un precio real no se sabe si la compra se compensa: primero se completa ese dato. */
export const confirmables = (compra) => (sinPrecio(compra).length ? [] : porConfirmar(compra.ventas));

/** Si a la compra le falta compensar y otra del mismo cliente ayuda, se propone unirlas. */
export function SugerenciaDeUnir({ compra, linea, calculo, onUnir }) {
  const falta = reglaDe(liquidacionDe(calculo, linea)) === 'compra' ? compra.falta : 0;
  const otra = useMemo(() => (falta ? comprasParaUnir(calculo.lineas, compra).find((c) => c.mismoCliente && c.resultado > 0) : null), [calculo, compra, falta]);
  if (!otra) return null;
  const quedaria = compra.resultado + otra.resultado;
  return (
    <section className="caso-paso caso-paso__sugerencia" aria-label="Compra del mismo cliente">
      <p>El mismo cliente compró el {fecha(otra.fecha)} con {soles(otra.resultado)} a favor. {quedaria < 0 ? `Juntas, faltarían ${soles(-quedaria)}.` : 'Juntas se compensan.'}</p>
      <Boton onClick={() => onUnir({ clave: otra.clave })}>Unir con esa compra</Boton>
    </section>
  );
}

/** El producto que se revisa, su lugar en la compra y su sobreprecio, junto a la decisión. */
export function ProductoEnRevision({ compra, linea, nivel: Titulo = 'h3' }) {
  const ventas = compra.documentos.flatMap((d) => d.ventas);
  const diferencia = linea.precioReal === null ? 0 : linea.precioVenta - linea.precioReal;
  return (
    <header className="en-revision">
      {ventas.length > 1 && <p className="nota">Producto {ventas.findIndex((l) => l.id === linea.id) + 1} de {ventas.length}</p>}
      <Titulo>{linea.descripcion}</Titulo>
      <p className="en-revision__monto">
        <span>Sobreprecio</span>
        <strong className={linea.sobreprecio < 0 ? 'compra__contra' : undefined}>{!cuenta(linea) ? 'No cuenta' : linea.precioReal === null ? 'Sin precio real' : soles(linea.sobreprecio)}</strong>
      </p>
      {linea.precioReal !== null && <p className="nota">{diferencia ? `${soles(Math.abs(diferencia))} ${diferencia < 0 ? 'menos' : 'más'} ${porUnidad(linea)}, por ${cantidad(linea.cantidad, linea.unidad)}` : 'Vendido al precio real'}</p>}
    </header>
  );
}

/** Un producto a precio cero que la compra puede cubrir como obsequio. */
export function ObsequioDeLaCompra({ linea, periodo, calculo, editable, onResuelta }) {
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  const { obsequio } = useAcciones({ compra, linea, periodo, calculo });
  const o = obsequioPosible(linea, compra);
  if (!o || !editable) return null;
  return (
    <section className="obsequio" aria-label="Obsequio" data-recorrido="obsequio">
      <p><strong>{o.alcanza ? 'La compra alcanza para cubrirlo como obsequio.' : 'La compra no alcanza para cubrirlo como obsequio.'}</strong> Vale {soles(o.valor)} y la compra tiene {soles(Math.max(0, compra.resultado))} a favor.{o.alcanza ? ' El producto conserva su comisión.' : ` Faltarían ${soles(o.valor - compra.resultado)}, que se descuentan.`}</p>
      <Boton onClick={() => { obsequio(o); onResuelta?.(new Set([linea.id])); }}>Registrar como obsequio</Boton>
    </section>
  );
}

/** Lo que un producto le deja al vendedor, con la comisión, la retención y la diferencia de precio en una sola cuenta. */
export function ResultadoVenta({ linea, calculo, className }) {
  const r = useMemo(() => resultadoDeVenta(linea, calculo.lineas, liquidacionDe(calculo, linea)), [calculo, linea]);
  if (!r) return null;
  const op = cuentaDeLaVenta(linea, r);
  const titulo = r.resultado > 0 ? `Este producto le deja ${soles(r.resultado)} al vendedor` : r.resultado < 0 ? `Este producto le resta ${soles(-r.resultado)} al vendedor` : 'Este producto no le deja comisión al vendedor';
  return (
    <section className={cx('resultado-venta', className)} aria-label="Pago al vendedor" data-recorrido="resultado-venta">
      <h5>{titulo}</h5>
      <Operacion op={op} />
    </section>
  );
}
