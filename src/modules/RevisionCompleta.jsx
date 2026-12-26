// Revisión a pantalla completa: una compra a la vez, con sus productos y todo lo que hace falta para decidir, y el paso
// de una compra a otra y de un vendedor a otro. Las acciones son las mismas del panel lateral.

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { conteoPorEstado, progresoRevision } from '../domain/analisis.js';
import { ESTADO_LINEA } from '../domain/calculo.js';
import { compraDe, porCompra, resumirCompra } from '../domain/compras.js';
import { casosPorVendedor, casoSiguiente, comprobarCaso, esCaso, primerCaso, vendedorSiguiente } from '../domain/caso.js';
import { enConsulta } from '../domain/consultas.js';
import { contextoDeVenta, ventaDevuelta } from '../domain/contexto.js';
import { redondear } from '../domain/dinero.js';
import { explicarVenta } from '../domain/explicacion.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { SUGERENCIA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { cantidad, enLista, fecha, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import {
  IconAnterior, IconComision, IconConsulta, IconCorregir, IconDocumento, IconExcluir, IconFecha, IconMarcarRevisada, IconObservacion, IconPlazo,
  IconPerfil, IconPrecio, IconProducto, IconRegla, IconRevisar, IconSiguiente, IconVendedor, IconVolver,
} from '../lib/icons.js';
import { PASO_CAMBIO } from '../lib/movimiento.js';
import { rutaDe } from '../navigation.js';
import { excluirLinea } from '../store/mutators.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { useBorradoresDeVentas } from '../store/useBorrador.js';
import { CuentaVenta } from '../ui/cuenta.jsx';
import { sinMovimiento } from '../ui/movimiento.js';
import { Boton, Chip, EmptyState, Ficha, IconButton, Monto, PageHeader } from '../ui/ui.jsx';
import { Avatar, BarraSegmentada, EscalaPrecios, Medidor } from '../ui/viz.jsx';
import { CambioVenta, CompararVenta, PromocionDeLaVenta, VersionesVenta } from './apoyoRevision.jsx';
import { Antecedentes } from './antecedentes.jsx';
import { DetalleCorreccion, NotaRevisada, EstadoLinea, ESTADOS_LINEA, useRevision } from './comun.jsx';
import { CompraDelCaso, confirmables, DecisionDeLaCompra, ObsequioDeLaCompra, ResultadoVenta } from './compra.jsx';
import { datoDelCaso, ESTADO_DATO, explicarMotivo, recomendar, resumenDatos } from './textosCaso.js';

const cx = (...c) => c.filter(Boolean).join(' ');

/** Vendedores con sus casos. Al elegir uno se abre su primera venta por revisar. */
function Vendedores({ grupos, actual, onElegir }) {
  const lista = useRef(null);
  useEffect(() => { lista.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [actual]);
  const pendientes = grupos.reduce((a, g) => a + g.pendientes, 0);
  const casos = grupos.reduce((a, g) => a + g.casos.length, 0);
  return (
    <nav className="caso-vendedores" aria-label="Vendedores con casos" data-recorrido="caso-vendedores">
      <div className="caso-vendedores__avance">
        <p><strong>{numero(pendientes, 0)}</strong> <span>por revisar</span></p>
        <Medidor fraccion={casos ? (casos - pendientes) / casos : 1} etiqueta="Avance de la revisión" />
      </div>
      <ul ref={lista}>
        {grupos.map((g) => (
          <li key={g.codigo}>
            <button type="button" className="caso-vendedor" aria-current={g.codigo === actual || undefined} onClick={() => onElegir(g)}
              aria-label={`${g.nombre}, ${g.pendientes ? `${g.pendientes} por revisar` : 'revisión completa'}`}>
              <Avatar nombre={g.nombre} />
              <span className="caso-vendedor__texto">
                <strong>{g.nombre}</strong>
                <span className="nota">{g.pendientes ? `${g.pendientes} de ${g.casos.length} por revisar` : 'Revisión completa'}</span>
              </span>
              {g.pendientes === 0 && <IconMarcarRevisada className="icono caso-vendedor__completo" aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const PIEZA = {
  [ESTADO_LINEA.CALCULADA]: ['listo', IconMarcarRevisada, 'Revisada'],
  [ESTADO_LINEA.CORREGIDA]: ['corregido', IconCorregir, 'Corregida'],
  [ESTADO_LINEA.EXCLUIDA]: ['excluido', IconExcluir, 'Excluida'],
};
const PIEZAS_A_LA_VISTA = 11;
const CLASES_PENDIENTES = [['pendiente', 'por resolver'], ['confirmar', 'para confirmar']];

/** Si basta con confirmar la compra o hay algo que resolver: un dato, un monto sin compensar o una posible exclusión. */
const basta = (compra) => !compra.falta && confirmables(compra).length === compra.ventas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length;

/** Una compra se da por revisada cuando no le queda ninguna venta por revisar. */
function piezaDe(casos, compra) {
  const pendientes = casos.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR);
  if (pendientes.length) return pendientes.every(enConsulta) ? ['consulta', IconConsulta, 'En consulta'] : basta(compra) ? ['confirmar', null, 'Para confirmar'] : ['pendiente', null, 'Por resolver'];
  if (casos.every((l) => l.estado === ESTADO_LINEA.EXCLUIDA)) return PIEZA[ESTADO_LINEA.EXCLUIDA];
  return PIEZA[casos.some((l) => l.estado === ESTADO_LINEA.CORREGIDA) ? ESTADO_LINEA.CORREGIDA : ESTADO_LINEA.CALCULADA];
}

/** Las compras del vendedor como piezas en hilera: con número si falta revisarlas y con icono si ya se decidió. */
function FilaDeCompras({ compras, lineas, indice, borradores, onIr }) {
  const resumenes = useMemo(() => {
    const todas = porCompra(lineas.filter((l) => l.codigoVendedor === compras[0]?.casos[0].codigoVendedor));
    return new Map(compras.map((c) => [c.clave, resumirCompra(c.clave, todas.get(c.clave) ?? c.casos)]));
  }, [compras, lineas]);
  const estados = compras.map((c) => piezaDe(c.casos, resumenes.get(c.clave)));
  const clases = CLASES_PENDIENTES.filter(([tono]) => estados.some(([t]) => t === tono));
  // Con muchas compras se ven las que rodean a la actual.
  const desde = Math.max(0, Math.min(indice - Math.floor(PIEZAS_A_LA_VISTA / 2), compras.length - PIEZAS_A_LA_VISTA));
  return (
    <div className="caso-fila" data-recorrido="caso-fila">
    {clases.length > 0 && <p className="caso-fila__leyenda">{clases.map(([tono, nombre]) => <span key={tono}><span className={`caso-pieza--${tono}`} aria-hidden="true" />{estados.filter(([t]) => t === tono).length} {nombre}</span>)}</p>}
    <ol className="caso-piezas" aria-label="Compras del vendedor">
      {desde > 0 && <li className="caso-piezas__mas" aria-hidden="true">…</li>}
      {compras.slice(desde, desde + PIEZAS_A_LA_VISTA).map((c, i) => {
        const n = desde + i + 1;
        const [tono, Icono, estado] = estados[n - 1];
        const escrito = c.casos.some((l) => borradores.has(l.id));
        const nombre = `Compra ${n}, ${fecha(c.fecha)}. ${estado}${escrito ? ', con un borrador' : ''}`;
        return (
          <li key={c.clave}>
            <button type="button" className={cx('caso-pieza', `caso-pieza--${tono}`, escrito && 'caso-pieza--borrador')} aria-label={nombre} title={nombre} aria-current={n - 1 === indice ? 'step' : undefined} onClick={() => onIr(c)}>
              {Icono ? <Icono className="icono" aria-hidden="true" /> : n}
            </button>
          </li>
        );
      })}
      {desde + PIEZAS_A_LA_VISTA < compras.length && <li className="caso-piezas__mas" aria-hidden="true">…</li>}
    </ol>
    </div>
  );
}

const ICONO_DATO = { vendedor: IconVendedor, cliente: IconPerfil, fecha: IconFecha, documento: IconDocumento, producto: IconProducto, precioReal: IconRegla, precioVenta: IconPrecio, comision: IconComision };
const TONO_DATO = { falta: 'peligro', confirmar: 'advertencia', resuelto: 'exito', espera: 'neutro' };

function DatosDelCaso({ linea, vendedor }) {
  const datos = comprobarCaso(linea);
  return (
    <section className="caso-bloque" aria-labelledby="caso-datos" data-recorrido="caso-datos">
      <div className="caso-bloque__cabecera">
        <h3 id="caso-datos">Datos de la venta</h3>
        <span className="nota">{resumenDatos(datos)}</span>
      </div>
      <ul className="caso-datos">
        {/* El cliente ya está en la cabecera: aquí solo si hay que decidir algo sobre él. */}
        {datos.filter((d) => d.id !== 'cliente' || d.estado !== 'completo').map((d) => {
          const Icono = ICONO_DATO[d.id];
          const [nombre, valor] = datoDelCaso(d, linea, { vendedor });
          return (
            <li key={d.id} className={`caso-dato caso-dato--${d.estado}`}>
              <Icono className="icono" aria-hidden="true" />
              <span className="caso-dato__nombre">{nombre}</span>
              <strong>{valor}</strong>
              {d.estado === 'completo'
                ? <span className="caso-dato__completo"><IconMarcarRevisada className="icono" aria-hidden="true" /><span className="solo-lectores">{ESTADO_DATO.completo}</span></span>
                : <Chip tono={TONO_DATO[d.estado]}>{ESTADO_DATO[d.estado]}</Chip>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** El precio de venta junto a los de la lista, con su recargo, y a los de otras ventas del producto. */
function PreciosDelCaso({ linea: l, otras }) {
  const conRecargo = (v) => redondear(v * (1 + l.recargo / 100));
  const aMano = (l.correccion?.precioReal ?? null) !== null;
  const lista = l.precioVenta > 0 ? [
    ['P3', 'Precio público (P3)', l.precioPublico], ['P2', 'Precio de tienda (P2)', l.precioTienda], ['P1', 'Precio mínimo (P1)', l.precioMinimo],
  ].filter(([, , v]) => v !== null && v !== undefined) : [];
  // El escalón que no está en la lista se compara con el siguiente que sí tiene precio (domain/calculo.js).
  const comparado = !aMano && l.precioReal !== null ? (l.escalon === 'BAJO_P1' ? 'P1' : l.escalon) ?? 'P3' : null;
  const filas = [
    { id: 'venta', nombre: 'Precio de venta', valor: l.precioVenta, tono: l.precioReal === null ? 'magnitud' : l.precioVenta < l.precioReal ? 'pendiente' : 'listo', fuerte: true },
    ...(aMano ? [{ id: 'real', nombre: 'Precio real', nota: 'Corregido a mano', valor: l.precioReal, tono: 'corregido', fuerte: true }] : []),
    ...lista.map(([id, nombre, v]) => ({ id, nombre, nota: id === comparado ? 'Precio real de esta venta' : undefined, valor: conRecargo(v), tono: 'total', fuerte: id === comparado })),
  ];
  const valores = otras.map((x) => x.precioVenta);
  if (filas.length < 2 && !valores.length) return null;
  return (
    <section className="caso-bloque" aria-labelledby="caso-precios">
      <div className="caso-bloque__cabecera"><h3 id="caso-precios">Comparación de precios</h3></div>
      <EscalaPrecios etiqueta="Precios por unidad" venta={l.precioVenta} filas={filas}
        otras={valores.length ? { nombre: `Otras ${plural(valores.length, 'venta', 'ventas')} del producto`.replace('Otras 1 venta', 'Otra venta'), valores } : null} />
      {l.recargo > 0 && lista.length > 0 && <p className="nota">Los precios de la lista incluyen el recargo de {String(l.recargo).replace('.', ',')} % por la forma de pago.</p>}
    </section>
  );
}

/** Lo que recibe el vendedor con la venta y sin ella, antes de decidir. */
function EfectoDelCaso({ linea, periodo, calculo, nombre }) {
  const excluida = linea.estado === ESTADO_LINEA.EXCLUIDA;
  const efecto = useEfecto(calculo, periodo.id, excluirLinea(periodo.id, linea.id, !excluida), `${linea.id}|${excluida}`);
  const total = calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor)?.totalAPagar ?? 0;
  const despues = efecto?.vendedores.get(linea.codigoVendedor)?.despues;
  return (
    <p className="caso-efecto" data-recorrido="caso-efecto" aria-live="polite">
      {despues !== undefined && <>{excluida ? 'Si se incluye' : 'Si se excluye'}, el pago de {nombre} en el periodo {despues === total ? <>sigue en <strong>{soles(total)}</strong></> : <>pasa de {soles(total)} a <strong>{soles(despues)}</strong></>}.</>}
    </p>
  );
}

/** Qué hacer con la compra y con el producto elegido, o el formulario que se está llenando. */
function Decision({ linea, compra, periodo, calculo, editable, nombre, onResuelta, onUnir }) {
  const { consultando, corrigiendo, motivos, recomendada, accionesDisponibles, borradores, formularioConsulta, consulta, formularioCorreccion, motivo } = useRevision({ linea, periodo, calculo, editable, onResuelta });
  const escribiendo = Boolean(consultando || corrigiendo);
  const pendiente = linea.estado === ESTADO_LINEA.POR_REVISAR;
  const porRevisar = compra.ventas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length;
  const juntas = editable ? confirmables(compra) : [];
  const enJuntas = juntas.length > 1 && juntas.includes(linea);
  // Si la acción sobre la compra ya incluye al producto, su recomendación solo se repite cuando dice algo más.
  const consejos = pendiente ? motivos.filter((o) => !(enJuntas && o === 'SOBREPRECIO_NEGATIVO')) : [];
  return (
    <aside className="caso-decision" aria-label="Decisión" data-recorrido="caso-decision">
      {!escribiendo && <header><h2>Decisión</h2>{porRevisar > 1 && <p className="nota">Quedan {porRevisar} productos por revisar en la compra</p>}</header>}
      {editable && !escribiendo && <DecisionDeLaCompra compra={compra} linea={linea} periodo={periodo} calculo={calculo} onResuelta={onResuelta} onUnir={onUnir} />}
      <section className="caso-paso" aria-label="Decisión sobre el producto">
        {!escribiendo && compra.ventas.length > 1 && <h3>{enJuntas ? `Solo ${linea.descripcion}` : linea.descripcion}</h3>}
        {borradores}
        {formularioConsulta}
        {formularioCorreccion}
        {!escribiendo && <ObsequioDeLaCompra linea={linea} periodo={periodo} calculo={calculo} editable={editable} onResuelta={onResuelta} />}
        {!escribiendo && consejos.map((o) => <p key={o}>{recomendar(o, compra, linea)}</p>)}
        {editable && !escribiendo && (
          <div className="caso-acciones">
            {accionesDisponibles({ principal: juntas.length < 2 }).map(({ id, boton }) => <span key={id} data-accion={id} className={id === recomendada ? 'accion-recomendada' : undefined}>{boton}</span>)}
          </div>
        )}
        {!escribiendo && motivo}
        {!escribiendo && <Antecedentes linea={linea} periodo={periodo} />}
        {!editable && <p className="nota">El periodo está cerrado y sus ventas no se pueden corregir.</p>}
        {consulta}
        {!escribiendo && <NotaRevisada linea={linea} />}
        {!escribiendo && <DetalleCorreccion linea={linea} />}
        {!escribiendo && editable && <EfectoDelCaso linea={linea} periodo={periodo} calculo={calculo} nombre={nombre} />}
      </section>
    </aside>
  );
}

function Caso({ linea, periodo, calculo, editable, nombre, onResuelta, arrastre }) {
  const { datos } = useDatos();
  const [unir, setUnir] = useState(null);
  const contexto = useMemo(() => contextoDeVenta(calculo.lineas, linea), [calculo, linea]);
  const { compra } = contexto;
  const vendedor = datos.vendedores.find((v) => v.codigo === linea.codigoVendedor);
  const motivos = linea.observaciones.filter((o) => o !== 'EN_CONSULTA');
  const paraTexto = useMemo(() => ({
    periodo, vendedor, saldo: contexto.compra.resultado, devuelta: ventaDevuelta(datos.periodos, linea),
    delProducto: calculo.lineas.filter((l) => l.codigoProducto === linea.codigoProducto).length,
  }), [periodo, vendedor, contexto, datos, calculo, linea]);
  const detalle = (
    <div key={linea.id} className="caso-detalle">
      {motivos.length > 0 && (
        <section className="caso-motivos" aria-label="Motivo de la revisión" data-recorrido="caso-motivo">
          {motivos.map((o) => (
            <div key={o} className="caso-motivo">
              <IconObservacion className="icono" aria-hidden="true" />
              <h3>{TEXTO_OBS[o].nombre}</h3>
              <p>{explicarMotivo(o, linea, paraTexto)}</p>
            </div>
          ))}
        </section>
      )}
      {linea.version && <VersionesVenta linea={linea} />}
      {linea.cambio && <CambioVenta cambio={linea.cambio} />}
      <PromocionDeLaVenta linea={linea} periodo={periodo} />
      <PreciosDelCaso linea={linea} otras={contexto.producto.ventas} />
      <details className="detalle-plegable detalle-plegable--caso" data-recorrido="caso-datos">
        <summary>Más datos de la venta</summary>
        <div className="caso-mas">
          <DatosDelCaso linea={linea} vendedor={vendedor} />
          {compra.ventas.length > 1 && <ResultadoVenta linea={linea} calculo={calculo} />}
          <section aria-label="Cálculo paso a paso"><h3>Cálculo paso a paso</h3><CuentaVenta pasos={explicarVenta(linea)} /></section>
          <CompararVenta linea={linea} calculo={calculo} enCaso />
          <section aria-labelledby="caso-sieerp">
            <h3 id="caso-sieerp">Otros datos de SIEERP</h3>
            <Ficha filas={[
              ['Total de la venta', soles(linea.total)],
              linea.formaPago?.trim() && ['Forma de pago', linea.formaPago.trim()],
              linea.puntoVenta && ['Punto de venta', nombrePropio(linea.puntoVenta)],
              linea.marca && ['Marca', linea.marca],
              linea.listaPrecio && ['Lista de precios', `${linea.listaPrecio.lista ?? 'Sin nombre'}, desde el ${fecha(linea.listaPrecio.desde)}`],
            ]} />
          </section>
        </div>
      </details>
    </div>
  );
  return (
    <div className="caso">
      <article className="caso__detalle" tabIndex={-1} aria-labelledby="caso-titulo">
        <header className="caso__cabecera" onPointerDown={arrastre}>
          <h2 id="caso-titulo">{compra.clientes.length ? enLista(compra.clientes.map(nombrePropio)) : 'Cliente sin nombre'}</h2>
          <p>{compra.primera.tipoDoc === 'NC' ? 'Devolución' : 'Compra'} del {fecha(compra.fecha)}, {plural(compra.ventas.length, 'producto', 'productos')}{compra.documentos.length > 1 ? ` en ${compra.documentos.length} documentos` : ''}, <span className="caso__total">{soles(compra.total)}</span></p>
        </header>
        <CompraDelCaso compra={compra} linea={linea} periodo={periodo} calculo={calculo} editable={editable} detalle={detalle} unir={unir} onUnir={setUnir} />
      </article>
      <Decision key={linea.id} linea={linea} compra={compra} onResuelta={onResuelta} periodo={periodo} calculo={calculo} editable={editable} nombre={nombre} onUnir={setUnir} />
    </div>
  );
}

/** Lo que queda después del último caso de un vendedor: cómo terminó y a quién sigue. */
function CierreVendedor({ grupo, siguiente, calculo, periodo, onVendedor, onPendientes }) {
  const navegar = useNavigate();
  const liq = calculo.liquidaciones.find((l) => l.codigoVendedor === grupo.codigo);
  const conteo = conteoPorEstado(grupo.casos);
  return (
    <section className="caso-cierre" aria-labelledby="caso-cierre">
      <Avatar nombre={grupo.nombre} grande />
      <h2 id="caso-cierre">{grupo.pendientes ? `${plural(grupo.pendientes, 'venta por revisar', 'ventas por revisar')} de ${grupo.nombre}` : `Revisión completa de ${grupo.nombre}`}</h2>
      <BarraSegmentada etiqueta="Casos del vendedor" segmentos={[
        { id: 'r', nombre: 'Revisadas', valor: conteo[ESTADO_LINEA.CALCULADA], tono: 'listo' },
        { id: 'c', nombre: 'Corregidas', valor: conteo[ESTADO_LINEA.CORREGIDA], tono: 'corregido' },
        { id: 'e', nombre: 'Excluidas', valor: conteo[ESTADO_LINEA.EXCLUIDA], tono: 'excluido' },
        { id: 'p', nombre: ESTADOS_LINEA[ESTADO_LINEA.POR_REVISAR].nombre, valor: conteo[ESTADO_LINEA.POR_REVISAR], tono: 'pendiente' },
      ]} />
      {liq && <Ficha filas={[['Comisiones del periodo', <Monto key="c" centimos={liq.comisiones} simbolo />], ['Total a pagar', <Monto key="t" centimos={liq.totalAPagar} simbolo fuerte />]]} />}
      <div className="caso-cierre__acciones">
        {grupo.pendientes > 0 && <Boton variante="primario" icono={IconRevisar} onClick={onPendientes}>Revisar las ventas que faltan</Boton>}
        {siguiente && <Boton variante={grupo.pendientes ? 'secundario' : 'primario'} icono={IconSiguiente} onClick={() => onVendedor(siguiente)}>{`Continuar con ${siguiente.nombre}`}</Boton>}
        {!siguiente && !grupo.pendientes && <Boton variante="primario" onClick={() => navegar(rutaDe('reportes', { periodo: periodo.id }))}>Ir a Reportes</Boton>}
        <Boton onClick={() => navegar(`/vendedores/${grupo.codigo}?periodo=${periodo.id}`)}>Ver liquidación</Boton>
      </div>
      {!siguiente && !grupo.pendientes && progresoRevision(calculo.lineas).pendientes === 0 && <p className="nota">No quedan ventas por revisar en el periodo.</p>}
    </section>
  );
}

const ENTRA = 48; // recorrido corto: el caso anterior y el siguiente nunca se ven a la vez
const lados = {
  entra: (sentido) => (sinMovimiento() ? { opacity: 1, x: 0 } : { opacity: 0, x: sentido * ENTRA }),
  quieto: { opacity: 1, x: 0 },
  sale: (sentido) => (sinMovimiento() ? { opacity: 0, x: 0, transition: { duration: 0 } } : { opacity: 0, x: sentido * -ENTRA, transition: { duration: 0.12 } }),
};
const UMBRAL_DESLIZAR = 90;

/** Dónde no actúan las flechas ni Esc: donde ya significan otra cosa. */
const ocupado = (e) => e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select, [role="listbox"], dialog, .panel') || document.querySelector('.driver-popover');

/**
 * @param incluye  venta => boolean: si cumple los filtros de la lista
 * @param filtro   nombre del filtro que se está aplicando, o ''
 */
export function RevisionCompleta({ periodo, calculo, params, cambiar, incluye, filtro, onQuitarFiltro }) {
  const nombres = useMemo(() => new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, nombrePropio(l.vendedor.nombre)])), [calculo]);
  // Al completar un dato en la lista de precios, una venta deja de tener observación: igual conserva su lugar mientras se revisa.
  const vistos = useRef({ clave: '', ids: new Set() });
  const grupos = useMemo(() => {
    const clave = `${periodo.id}|${filtro}`;
    if (vistos.current.clave !== clave) vistos.current = { clave, ids: new Set() };
    const { ids } = vistos.current;
    calculo.lineas.forEach((l) => { if (esCaso(l) && incluye(l)) ids.add(l.id); });
    return casosPorVendedor(calculo.lineas, (c) => nombres.get(c) ?? `Código ${c}`, (l) => ids.has(l.id));
  }, [calculo, nombres, periodo.id, filtro]);

  const enCierre = grupos.find((g) => g.codigo === params.get('cierre')) ?? null;
  const pedida = enCierre ? null : calculo.lineas.find((l) => l.id === params.get('linea'));
  const preferido = grupos.find((g) => g.codigo === params.get('vendedor') && g.pendientes);
  const linea = enCierre ? null : pedida ?? primerCaso(preferido ?? grupos.find((g) => g.pendientes) ?? grupos[0]);
  const grupo = enCierre ?? grupos.find((g) => g.codigo === linea?.codigoVendedor) ?? null;
  const iGrupo = grupos.indexOf(grupo);
  const indice = enCierre ? grupo.compras.length : grupo?.compras.findIndex((c) => c.clave === compraDe(linea)) ?? -1;

  // Una venta abierta desde «Datos para comparar» puede no ser un caso: se vuelve al último que se vio.
  const ultimo = useRef(null);
  if (linea && indice >= 0) ultimo.current = linea.id;
  const comparando = Boolean(linea) && indice < 0;

  const lugar = comparando ? Infinity : iGrupo * 1e6 + indice;
  const [paso, setPaso] = useState({ lugar, sentido: 1 });
  if (paso.lugar !== lugar) setPaso({ lugar, sentido: lugar < paso.lugar ? -1 : 1 });

  // Pasar a otro caso con algo escrito no pregunta: queda como borrador en ese caso.
  const borradores = useBorradoresDeVentas(periodo);
  const ir = (id) => cambiar({ linea: id, cierre: '' });
  const irACompra = (c) => ir(primerCaso(c).id);
  const irAVendedor = irACompra;
  const cerrarVendedor = (g) => cambiar({ linea: '', cierre: g.codigo });
  const volverAlCaso = () => cambiar({ linea: ultimo.current ?? '' });
  let anterior = null;
  let siguiente = null;
  if (comparando) anterior = volverAlCaso;
  else if (grupo) {
    const previo = grupos[iGrupo - 1];
    if (indice > 0) anterior = () => irACompra(grupo.compras[indice - 1]);
    else if (previo) anterior = () => irACompra(previo.compras.at(-1));
    if (!enCierre) siguiente = indice + 1 < grupo.compras.length ? () => irACompra(grupo.compras[indice + 1]) : () => cerrarVendedor(grupo);
    else if (grupos[iGrupo + 1]) siguiente = () => irAVendedor(grupos[iGrupo + 1]);
  }
  const alResolver = (resueltas) => {
    // Con otro producto de la compra abierto, la siguiente se busca desde la compra.
    const actual = grupo?.casos.find((l) => l.id === linea.id) ?? grupo?.compras[indice]?.casos[0];
    const proximo = grupo && casoSiguiente(grupo.casos, actual?.id, resueltas);
    if (proximo) ir(proximo.id); else if (grupo) cerrarVendedor(grupo);
  };
  // En la lista queda abierta la misma venta; si se filtraba por vendedor, por el último que se revisó.
  const salir = () => cambiar({ vista: '', cierre: '', linea: linea?.id ?? '', ...(params.get('vendedor') && grupo ? { vendedor: grupo.codigo } : {}) });

  const teclas = useRef({});
  teclas.current = { ArrowLeft: anterior, ArrowRight: siguiente, Escape: salir };
  useEffect(() => {
    const alPulsar = (e) => { const f = teclas.current[e.key]; if (f && !e.repeat && !ocupado(e)) { e.preventDefault(); f(); } };
    document.addEventListener('keydown', alPulsar);
    return () => document.removeEventListener('keydown', alPulsar);
  }, []);

  // Deslizar: con el dedo en cualquier parte del caso, con el cursor desde su cabecera y con el panel táctil hacia los lados.
  const arrastre = useDragControls();
  const alSoltar = (_, { offset, velocity }) => {
    const x = offset.x + velocity.x * 0.15;
    if (x < -UMBRAL_DESLIZAR) siguiente?.(); else if (x > UMBRAL_DESLIZAR) anterior?.();
  };
  const rueda = useRef({ suma: 0, hasta: 0 });
  const alRodar = (e) => {
    const r = rueda.current;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) { r.suma = 0; return; }
    // Un mismo gesto sigue enviando eventos por inercia: cuenta una sola vez.
    if (e.timeStamp < r.hasta) { r.hasta = Math.max(r.hasta, e.timeStamp + 120); return; }
    r.suma += e.deltaX;
    if (Math.abs(r.suma) < UMBRAL_DESLIZAR) return;
    (r.suma > 0 ? siguiente : anterior)?.();
    rueda.current = { suma: 0, hasta: e.timeStamp + 400 };
  };

  const encabezado = (
    <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Revisión compra por compra"
      volver={<button type="button" className="enlace-volver enlace-volver--boton" onClick={salir}><IconVolver className="icono" aria-hidden="true" />Volver a la lista</button>}
      acciones={filtro && <Boton variante="fantasma" onClick={onQuitarFiltro}>{`Quitar filtro: ${filtro}`}</Boton>} />
  );
  if (!grupos.length && !linea) {
    return (
      <div className="pagina pagina--workbench pagina--completa">
        {encabezado}
        <EmptyState icono={IconMarcarRevisada} titulo={filtro ? 'No hay ventas con ese filtro' : 'No hay ventas por revisar'}
          accion={<Boton variante="primario" onClick={salir}>Volver a la lista</Boton>} />
      </div>
    );
  }
  return (
    <div className="pagina pagina--workbench pagina--completa">
      {encabezado}
      <div className="revision-completa">
        <Vendedores grupos={grupos} actual={grupo?.codigo} onElegir={irAVendedor} />
        <div className="caso-escenario">
          <div className="caso-navegacion">
            {comparando ? (
              <>
                <p role="status">Venta abierta para comparar</p>
                <Boton icono={IconVolver} onClick={volverAlCaso}>Volver al caso</Boton>
              </>
            ) : (
              <>
                <IconButton etiqueta="Compra anterior" icono={IconAnterior} onClick={anterior ?? undefined} disabled={!anterior} motivo="Es la primera compra" />
                <p role="status" className="caso-navegacion__lugar">{enCierre ? `Fin de las compras de ${grupo.nombre}` : <>Compra <strong>{indice + 1}</strong> de {grupo.compras.length}</>}</p>
                <IconButton etiqueta="Compra siguiente" icono={IconSiguiente} onClick={siguiente ?? undefined} disabled={!siguiente} motivo="Es el último vendedor" />
                <FilaDeCompras compras={grupo.compras} lineas={calculo.lineas} indice={indice} borradores={borradores} onIr={irACompra} />
              </>
            )}
          </div>
          <div className="caso-marco" onWheel={alRodar}>
            <AnimatePresence mode="wait" initial={false} custom={paso.sentido}>
              <motion.div key={linea ? compraDe(linea) : `cierre-${grupo.codigo}`} className="caso-lamina" custom={paso.sentido} variants={lados}
                initial="entra" animate="quieto" exit="sale" transition={PASO_CAMBIO}
                drag="x" dragListener={false} dragControls={arrastre} dragSnapToOrigin dragElastic={0.6} dragConstraints={{ left: 0, right: 0 }} dragDirectionLock onDragEnd={alSoltar}
                onPointerDown={(e) => { if (e.pointerType !== 'mouse' && !e.target.closest('input, textarea, select')) arrastre.start(e); }}>
                {linea ? (
                  <Caso key={compraDe(linea)} linea={linea} periodo={periodo} calculo={calculo} editable={periodo.estado !== 'cerrado'} nombre={grupo?.nombre ?? nombres.get(linea.codigoVendedor) ?? ''}
                    onResuelta={comparando ? undefined : alResolver} arrastre={(e) => { if (e.pointerType === 'mouse' && e.button === 0) arrastre.start(e); }} />
                ) : (
                  <CierreVendedor grupo={grupo} siguiente={vendedorSiguiente(grupos, grupo.codigo)} calculo={calculo} periodo={periodo} onVendedor={irAVendedor} onPendientes={() => irAVendedor(grupo)} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
