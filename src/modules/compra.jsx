// La compra de un cliente completa: todos los productos que un vendedor le vendió en un día, en uno o varios
// documentos. Lo vendido por debajo del precio real se compensa dentro de ella, y eso solo se ve con todo junto.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ESTADO_LINEA } from '../domain/calculo.js';
import { compraCompleta, comprasParaUnir, deOtrosVendedores, obsequioPosible, resumirCompra } from '../domain/compras.js';
import { porcentaje, sumar } from '../domain/dinero.js';
import { accionRecomendada } from '../domain/observaciones.js';
import { resultadoDeVenta } from '../domain/resultadoVenta.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { cantidad, enLista, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAlDia, IconDesplegar, IconDocumento, IconInfo, IconMarcarRevisada, IconObservacion } from '../lib/icons.js';
import { corregirLinea, marcarRevisada, registrar, separarDeCompra, todos, unirACompra } from '../store/mutators.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { Operacion } from '../ui/cuenta.jsx';
import { CampoParrafo, PanelLateral } from '../ui/formulario.jsx';
import { sinMovimiento } from '../ui/movimiento.js';
import { Boton, Chip } from '../ui/ui.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
const nombreDe = (l) => `${TIPOS_DOC[l.tipoDoc]} ${l.serie}-${l.numero}`;
const cuenta = (l) => l.estado !== ESTADO_LINEA.EXCLUIDA;
const clienteDe = (compra) => (compra.clientes.length ? enLista(compra.clientes.map(nombrePropio)) : 'Cliente sin nombre');
const liquidacionDe = (calculo, linea) => calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor);

/** Cómo se decide lo que falta compensar: en la compra, por el monto del Excel o, en periodos cerrados antes de esta regla, entre todas las ventas. */
function reglaDe(liq) {
  if (liq?.filas.some((f) => f.tipo === 'sobreprecio' && f.elegido)) return 'excel';
  return liq && liq.sinCompensar === undefined ? 'vendedor' : 'compra';
}

/** Vendidos con un precio que todavía no se puede comparar. A precio cero se decide aparte, como obsequio o Provis. */
const sinPrecio = (compra) => compra.sinComparar.filter((l) => l.precioVenta > 0 && l.tipoDoc !== 'NC' && l.estado === ESTADO_LINEA.POR_REVISAR);

/** Si unos productos de la compra cubren lo que otros se vendieron por debajo del precio real. */
export function veredicto(compra, regla = 'compra') {
  const { compensacion, aFavor, enContra, resultado, falta } = compra;
  if (compra.ventas.every((l) => l.tipoDoc === 'NC')) return { tono: 'neutro', titulo: 'Devolución sin su venta en el periodo', texto: 'No se descuenta sobreprecio al vendedor.' };
  const montos = `Hay ${soles(enContra)} por debajo del precio real y ${aFavor ? `${soles(aFavor)} por encima` : 'ningún producto por encima'}.`;
  const devuelta = !compra.total && !resultado && compra.ventas.some((l) => cuenta(l) && l.tipoDoc === 'NC') && compra.ventas.some((l) => cuenta(l) && l.tipoDoc !== 'NC');
  if (devuelta) return { tono: 'neutro', titulo: 'La compra se devolvió completa', texto: 'Las devoluciones dejan el sobreprecio en cero. No se descuenta nada al vendedor.' };
  const incompletos = sinPrecio(compra);
  if (incompletos.length) {
    return { tono: 'advertencia', titulo: `Falta el precio real de ${incompletos.length === 1 ? incompletos[0].descripcion : `${incompletos.length} productos`}`, montos: enContra ? montos : undefined,
      texto: compra.ventas.length > 1 ? 'Con ese dato se sabe si la compra se compensa.' : 'Con ese dato se sabe si se vendió por debajo.' };
  }
  if (compensacion === 'nada') return { tono: 'neutro', titulo: 'Ningún producto bajo el precio real', texto: aFavor ? `Hay ${soles(aFavor)} de sobreprecio, que quedan para la empresa.` : 'No hay nada por compensar.' };
  if (compensacion === 'completa') return { tono: 'exito', titulo: 'La compra se compensa', montos, texto: resultado ? `Sobran ${soles(resultado)}, que quedan para la empresa.` : 'El resultado es cero.' };
  const destino = regla === 'excel' ? 'Se eligió el descuento del Excel de comisiones.' : regla === 'vendedor' ? 'El periodo se cerró cuando esa diferencia se compensaba con otras compras del vendedor.'
    : 'Se descuentan de la comisión, antes de la retención.';
  return { tono: falta ? 'advertencia' : 'neutro', titulo: `Faltan ${soles(-resultado)} por compensar`, montos, texto: destino };
}

/** Sobreprecio de una venta como una barra desde el centro: a la derecha suma, a la izquierda resta. */
function Balance({ monto, maximo }) {
  const ancho = maximo ? (Math.abs(monto) / maximo) * 50 : 0;
  return (
    <span className="balance" aria-hidden="true">
      {monto !== 0 && <span className={cx('balance__barra', monto < 0 ? 'balance__barra--contra' : 'balance__barra--favor')} style={{ inlineSize: `${ancho}%` }} />}
    </span>
  );
}

/**
 * Los productos de la compra, reunidos por documento. El detalle del elegido se abre debajo de su fila.
 * @param onSeparar  solo si se puede cambiar
 */
function Productos({ compra, linea, unidos = {}, detalle, onElegir, onSeparar }) {
  const lugar = useLocation();
  const url = (id) => { const p = new URLSearchParams(lugar.search); p.set('linea', id); return `${lugar.pathname}?${p}`; };
  const maximo = compra.ventas.reduce((a, l) => Math.max(a, cuenta(l) ? Math.abs(l.sobreprecio ?? 0) : 0), 0);
  const monto = (l) => (!cuenta(l) ? 'No cuenta' : l.precioReal === null ? 'Sin comparar' : soles(l.sobreprecio));
  return (
    <div className="compra__marco">
      <table className="tabla-ficha compra__tabla" aria-label="Productos de la compra">
        <thead><tr>
          <th scope="col">Producto</th><th scope="col" className="fin">Precio de venta</th><th scope="col" className="fin">Precio real</th>
          <th scope="col" colSpan={2} className="fin">Sobreprecio</th><th scope="col" className="fin">Comisión</th>
        </tr></thead>
        {compra.documentos.map(({ clave, ventas }) => {
          const [l0] = ventas;
          const datos = [nombreDe(l0), l0.fecha !== compra.fecha && fecha(l0.fecha), compra.clientes.length > 1 && l0.cliente && nombrePropio(l0.cliente)].filter(Boolean);
          const unido = unidos[clave];
          return (
            <tbody key={clave}>
              <tr className="compra__documento">
                <th scope="rowgroup" colSpan={6}>
                  <div>
                    <span><IconDocumento className="icono" aria-hidden="true" /><strong>{datos.join(', ')}</strong></span>
                    {onSeparar && l0.tipoDoc !== 'NC' && compra.documentos.length > 1 && <Boton variante="fantasma" onClick={() => onSeparar(clave, l0)} aria-label={`Separar ${nombreDe(l0)} de la compra`}>Separar</Boton>}
                  </div>
                  {unido?.fecha && <p className="nota">{['Unida a mano', unido.persona && `por ${unido.persona}`].filter(Boolean).join(' ')}{unido.motivo ? `. Motivo: ${unido.motivo}` : ''}</p>}
                </th>
              </tr>
              {ventas.map((l) => (
                <Fragment key={l.id}>
                {/* Toda la fila abre el producto. El teclado y los lectores de pantalla usan su enlace. */}
                <tr data-venta={l.id} className={cx('compra__producto', l.id === linea.id && 'compra__producto--actual', !cuenta(l) && 'compra__producto--excluido')}
                  onClick={(e) => { if (!e.target.closest('a, button')) e.currentTarget.querySelector('a')?.click(); }}>
                  <th scope="row">
                    <IconDesplegar className="icono compra__flecha" aria-hidden="true" />
                    {l.id === linea.id ? <strong aria-current="true">{l.descripcion}</strong> : <Link to={url(l.id)} onClick={onElegir}>{l.descripcion}</Link>}
                    <span className="nota">{cantidad(l.cantidad, l.unidad)}</span>
                    {(!cuenta(l) || l.estado === ESTADO_LINEA.POR_REVISAR || l.provis) && (
                      <span className="lista-chips">
                        {l.estado === ESTADO_LINEA.POR_REVISAR && <Chip tono="advertencia">Por revisar</Chip>}
                        {!cuenta(l) && <Chip tono="neutro">Excluida</Chip>}
                        {l.provis && <Chip tono="neutro">Provis</Chip>}
                      </span>
                    )}
                  </th>
                  <td className="fin">{soles(l.precioVenta)}</td>
                  <td className="fin">{l.precioReal === null ? 'Sin dato' : soles(l.precioReal)}</td>
                  <td className="compra__balance"><Balance monto={cuenta(l) ? l.sobreprecio ?? 0 : 0} maximo={maximo} /></td>
                  <td className={cx('fin', cuenta(l) && l.sobreprecio < 0 && 'compra__contra')}>{monto(l)}</td>
                  <td className="fin">{soles(l.comision)}</td>
                </tr>
                {detalle && l.id === linea.id && <tr className="compra__detalle"><td colSpan={6}><div>{detalle}</div></td></tr>}
                </Fragment>
              ))}
            </tbody>
          );
        })}
        {compra.ventas.length > 1 && (
          <tfoot><tr><th scope="row" colSpan={3}>Resultado de la compra</th><td colSpan={2} className="fin"><strong>{soles(compra.resultado)}</strong></td><td className="fin"><strong>{soles(compra.comision)}</strong></td></tr></tfoot>
        )}
      </table>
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
      menos(`Retención de ${String(r.porcentaje).replace('.', ',')} %`, r.retencion),
      mas('Retención que baja en sus otras comisiones', -r.retencion),
    ].filter(Boolean),
    resultado: { nombre: 'Resultado para el vendedor', valor: r.resultado, tipo: 'soles' },
  };
}

/** Lo que la compra le deja al vendedor: el monto a la vista y su cuenta al abrirlo. */
function PagoDeLaCompra({ compra, calculo }) {
  const liq = liquidacionDe(calculo, compra.primera);
  const op = useMemo(() => {
    const partes = compra.ventas.map((l) => [l, resultadoDeVenta(l, calculo.lineas, liq)]).filter(([, r]) => r);
    if (!partes.length) return null;
    if (partes.length === 1) return cuentaDeLaVenta(...partes[0]);
    const suma = (campo) => sumar(partes.map(([, r]) => r[campo]));
    const pct = partes[0][1].porcentaje;
    const falta = Math.max(0, suma('diferencia') - suma('enDocumento') - suma('enOtras'));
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
  if (!op) return null;
  return (
    <details className="compra__pago" data-recorrido="caso-pago">
      <summary><IconDesplegar className="icono compra__flecha" aria-hidden="true" /><span>Pago al vendedor por la compra</span><strong className={op.resultado.valor < 0 ? 'compra__contra' : undefined}>{soles(op.resultado.valor)}</strong></summary>
      <Operacion op={op} />
    </details>
  );
}

/** Notas de lo que el resultado no dice por sí solo. */
function Notas({ compra, calculo }) {
  const ajenas = useMemo(() => deOtrosVendedores(calculo.lineas, compra), [calculo, compra]);
  const con = (motivo) => compra.ventas.some((l) => cuenta(l) && l.observaciones.includes(motivo));
  // Lo que ya dice el resultado no se repite.
  const otros = sinPrecio(compra).length ? [] : compra.sinComparar;
  const notas = [
    otros.length > 0 && `El resultado no incluye ${enLista(otros.map((l) => l.descripcion))}, sin precio real para comparar.`,
    con('BAJO_PRECIO_MINIMO') && 'Lo vendido bajo el precio mínimo requiere aprobación de gerencia, aunque se compense.',
    con('VERSIONES') && 'Un producto tiene varias versiones por decidir y todas están sumadas.',
    ajenas.length > 0 && `El documento tiene además ${plural(ajenas.length, 'producto', 'productos')} de ${enLista([...new Set(ajenas.map((l) => nombrePropio(l.nombreVendedor)))])}, que no ${ajenas.length === 1 ? 'suma' : 'suman'} aquí.`,
  ].filter(Boolean);
  return notas.length > 0 && <div className="compra__notas">{notas.map((n) => <p key={n} className="nota">{n}</p>)}</div>;
}

const ICONO_VEREDICTO = { exito: IconAlDia, advertencia: IconObservacion };

/** El resultado de la compra: qué se vendió por debajo, qué lo cubre y qué falta o sobra. */
function Resultado({ compra, calculo }) {
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, compra.primera)));
  const Icono = ICONO_VEREDICTO[v.tono] ?? IconInfo;
  return (
    <section className={`compra__resultado compra__resultado--${v.tono}`} aria-label="Resultado de la compra">
      <span key={v.tono} className="compra__sello" aria-hidden="true"><Icono className="icono" /></span>
      <div><h3>{v.titulo}</h3><p>{v.texto}</p></div>
      {v.montos && <Compensacion compra={compra} />}
      <PagoDeLaCompra compra={compra} calculo={calculo} />
    </section>
  );
}

/** Lo vendido por debajo frente a lo que lo cubre, en la misma escala. Cada tramo es un producto. */
function Compensacion({ compra }) {
  const { aFavor, enContra, resultado } = compra;
  const tope = Math.max(aFavor, enContra);
  const pct = (v) => `${(v / tope) * 100}%`;
  const lados = [
    { id: 'contra', nombre: 'Por debajo del precio real', valor: enContra, de: compra.ventas.filter((l) => cuenta(l) && l.sobreprecio < 0) },
    { id: 'favor', nombre: 'Por encima del precio real', valor: aFavor, de: compra.ventas.filter((l) => cuenta(l) && l.sobreprecio > 0) },
  ];
  return (
    <dl className="compensa">
      {lados.map(({ id, nombre, valor, de }) => (
        <div key={id} className={`compensa__fila compensa__fila--${id}`}>
          <dt>{nombre}</dt>
          <dd className="compensa__pista" aria-hidden="true">
            {de.map((l) => <span key={l.id} className="compensa__tramo" data-venta={l.id} title={`${l.descripcion}, ${soles(l.sobreprecio)}`} style={{ inlineSize: pct(Math.abs(l.sobreprecio)) }} />)}
            {id === 'favor' && resultado < 0 && <span className="compensa__falta" style={{ inlineSize: pct(-resultado) }} />}
            {id === 'favor' && resultado > 0 && <span className="compensa__limite" style={{ insetInlineStart: pct(enContra) }} />}
          </dd>
          <dd className="compensa__monto">{soles(valor)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Al señalar un producto en la tabla o en la barra se resalta en los dos lugares. */
const senalar = (e) => {
  const caja = e.currentTarget;
  const id = e.type === 'pointerover' ? e.target.closest('[data-venta]')?.dataset.venta : undefined;
  const conTramo = id && [...caja.querySelectorAll('.compensa__tramo')].some((n) => n.dataset.venta === id);
  caja.toggleAttribute('data-senalado', Boolean(conTramo));
  for (const n of caja.querySelectorAll('[data-venta]')) n.toggleAttribute('data-actual', Boolean(conTramo) && n.dataset.venta === id);
};
const SENALAR = { onPointerOver: senalar, onPointerLeave: senalar };

/** Unir la compra con otra: del mismo cliente, o de otro si la encargada lo decide, con su motivo. */
function PanelUnir({ abierto, inicial = null, compra, periodo, calculo, onCerrar, onUnir }) {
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
function useAcciones({ compra, linea, periodo, calculo }) {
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
      mutate(todos(separarDeCompra(periodo.id, documento), registrar({ accion: 'separar-compra', linea: l.id })), { mensaje: `Separaste ${nombreDe(l)} de la compra.`, ...opciones });
    },
    revisar: (ids) => mutate(todos(marcarRevisada(periodo.id, ids), registrar({ accion: 'marcar-revisadas', lineas: ids })), { mensaje: `Marcaste como revisados ${ids.length} productos de la compra.`, ...opciones }),
    obsequio: ({ precioReal }) => mutate(todos(
      corregirLinea(periodo.id, linea.id, { precioReal }, { motivo: 'Obsequio cubierto por la compra', persona: perfil.nombre, fecha: new Date().toISOString() }),
      registrar({ accion: 'registrar-obsequio', linea: linea.id })), { mensaje: `Registraste ${linea.descripcion} como obsequio.`, ...opciones }),
  };
}

/**
 * La compra dentro del caso: el resultado con lo que recibe el vendedor y sus productos.
 * @param unir     null si el panel está cerrado; si no, { clave } de la compra con que se abre, o {}
 * @param detalle  lo que se muestra debajo del producto elegido
 */
export function CompraDelCaso({ compra, linea, periodo, calculo, editable, detalle, unir, onUnir }) {
  const acciones = useAcciones({ compra, linea, periodo, calculo });
  const caja = useRef(null);
  const antes = useRef({ documentos: compra.documentos.length, linea: linea.id });
  // Al unir o separar, lo que cambió está arriba y el resultado vuelve a la vista cuando el panel termina de cerrarse.
  // Al elegir otro producto, su fila queda a la vista aunque se haya cerrado un detalle más arriba.
  useEffect(() => {
    const cambio = antes.current.documentos !== compra.documentos.length ? ['.compra__resultado', 200] : antes.current.linea !== linea.id ? ['.compra__producto--actual', 0] : null;
    antes.current = { documentos: compra.documentos.length, linea: linea.id };
    if (!cambio) return undefined;
    const espera = setTimeout(() => caja.current?.querySelector(cambio[0])?.scrollIntoView({ block: 'center', behavior: sinMovimiento() ? 'auto' : 'smooth' }), cambio[1]);
    return () => clearTimeout(espera);
  }, [compra.documentos.length, linea.id]);
  return (
    <section ref={caja} className="compra" aria-label="Productos de la compra" data-recorrido="caso-compra" {...SENALAR}>
      <Resultado compra={compra} calculo={calculo} />
      <Productos compra={compra} linea={linea} unidos={periodo.compras} detalle={detalle} onSeparar={editable ? acciones.separar : undefined} />
      <Notas compra={compra} calculo={calculo} />
      {editable && linea.tipoDoc !== 'NC' && <div data-recorrido="unir-compra"><Boton onClick={() => onUnir({})}>Unir con otra compra</Boton></div>}
      {/* El panel se dibuja fuera del caso, pero sus gestos llegan a él por React: sin esto, deslizar en él cambiaría de caso. */}
      <span onPointerDown={detener} onWheel={detener}><PanelUnir abierto={Boolean(unir)} inicial={unir?.clave} compra={compra} periodo={periodo} calculo={calculo} onCerrar={() => onUnir(null)} onUnir={acciones.unir} /></span>
    </section>
  );
}
const detener = (e) => e.stopPropagation();

/** Ventas que solo esperan un visto bueno. Las que necesitan un dato quedan por revisar. */
const porConfirmar = (ventas) => ventas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR && !l.observaciones.includes('EN_CONSULTA') && !l.observaciones.includes('CLIENTE_EXCLUIDO') && accionRecomendada(l.observaciones) === 'revisada');

/** Las que se pueden confirmar juntas. Sin un precio real no se sabe si la compra se compensa: primero se completa ese dato. */
export const confirmables = (compra) => (sinPrecio(compra).length ? [] : porConfirmar(compra.ventas));

/** Lo que corresponde hacer con la compra entera, con lo que pasa al hacerlo. */
export function DecisionDeLaCompra({ compra, linea, periodo, calculo, onResuelta, onUnir }) {
  const { revisar } = useAcciones({ compra, linea, periodo, calculo });
  const ids = confirmables(compra).map((l) => l.id);
  const falta = reglaDe(liquidacionDe(calculo, linea)) === 'compra' ? compra.falta : 0;
  // Solo se propone la que ayuda: del mismo cliente y con sobreprecio a favor.
  const otra = useMemo(() => (falta ? comprasParaUnir(calculo.lineas, compra).find((c) => c.mismoCliente && c.resultado > 0) : null), [calculo, compra, falta]);
  const quedaria = otra && compra.resultado + otra.resultado;
  if (ids.length < 2 && !otra) return null;
  return (
    <section className="caso-paso" aria-label="Decisión sobre la compra">
      {otra && (
        <div className="caso-paso__sugerencia">
          <p>El mismo cliente compró el {fecha(otra.fecha)} con {soles(otra.resultado)} a favor. {quedaria < 0 ? `Juntas, faltarían ${soles(-quedaria)}.` : 'Juntas se compensan.'}</p>
          <Boton onClick={() => onUnir({ clave: otra.clave })}>Unir con esa compra</Boton>
        </div>
      )}
      {ids.length > 1 && (
        <>
          <p>{falta ? `Si ninguna otra compra lo justifica, confirma los precios. Al vendedor se le descuentan ${soles(falta)}.` : 'Si los precios están bien, confirma la compra. No se descuenta nada al vendedor.'}</p>
          <Boton variante="primario" icono={IconMarcarRevisada} onClick={() => { revisar(ids); onResuelta?.(new Set(ids)); }}>Marcar {ids.length} como revisados</Boton>
        </>
      )}
    </section>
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

/** Botón con el panel de la compra, para la lista de ventas. Lo que se escribe en el botón lo decide quien lo usa. */
function AbrirCompra({ linea, calculo, boton }) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  return (
    <>
      {boton({ onClick: () => setAbierto(true), 'aria-haspopup': 'dialog' })}
      <PanelLateral abierto={abierto} ancho="amplio" antetitulo={`${fecha(compra.fecha)}. ${plural(compra.ventas.length, 'producto', 'productos')}, ${soles(compra.total)}`} titulo={`Compra de ${clienteDe(compra)}`} onCerrar={cerrar}>
        <div className="compra" {...SENALAR}>
          <Resultado compra={compra} calculo={calculo} />
          <Productos compra={compra} linea={linea} onElegir={cerrar} />
          <Notas compra={compra} calculo={calculo} />
        </div>
      </PanelLateral>
    </>
  );
}

/** El número del documento, que abre la compra completa. */
export function EnlaceDocumento({ linea, calculo }) {
  return <AbrirCompra key={linea.id} linea={linea} calculo={calculo} boton={(p) => <button type="button" className="enlace-documento" data-recorrido="enlace-documento" title="Ver la compra completa" {...p}>{nombreDe(linea)}</button>} />;
}

/** Junto al motivo de una venta por debajo del precio real: si su compra la compensa. */
export function CompensacionEnCompra({ linea, calculo }) {
  const compra = useMemo(() => compraCompleta(calculo.lineas, linea), [calculo, linea]);
  if (linea.tipoDoc === 'NC' || !linea.observaciones.some((o) => o === 'SOBREPRECIO_NEGATIVO' || o === 'BAJO_PRECIO_MINIMO') || !cuenta(linea)) return null;
  const v = veredicto(compra, reglaDe(liquidacionDe(calculo, linea)));
  return (
    <div className="compensacion-compra" data-recorrido="compensacion-compra">
      <p><strong>{v.titulo}.</strong> {compra.ventas.length < 2 ? 'Es el único producto de la compra.' : `${v.montos} ${v.texto}`}</p>
      {compra.ventas.length > 1 && <AbrirCompra key={linea.id} linea={linea} calculo={calculo} boton={(p) => <Boton {...p}>Ver compra completa</Boton>} />}
    </div>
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
      <h3>{titulo}</h3>
      <Operacion op={op} />
    </section>
  );
}
