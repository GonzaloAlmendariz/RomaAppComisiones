// Ficha de un producto: todo lo que la app sabe de él, solo para leer. Se edita en PanelProducto.

import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Link, useLocation } from 'react-router-dom';
import { nombreLinea } from '../domain/analisis.js';
import { historialDeProducto, pendientesDeProducto, tarifaDeProducto, ventasAnteriores, ventasDeProducto } from '../domain/catalogo.js';
import { redondear } from '../domain/dinero.js';
import { alCierre } from '../domain/listasPrecios.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { cantidad, exacto, fecha, fechaCorta, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconAnterior, IconCerrar, IconCorregir, IconMarcarRevisada, IconSiguiente } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { guardarProducto, registrar, todos } from '../store/mutators.js';
import { Boton, Ficha, IconButton, Monto, SinDato } from '../ui/ui.jsx';
import { documento } from './comun.jsx';
import { UNIDADES } from './PanelProducto.jsx';

const NOMBRE_PRECIO = { P3: 'Precio público (P3)', P2: 'Precio de tienda (P2)', P1: 'Precio mínimo (P1)' };
const VENTAS_VISIBLES = 6;

function textoPendiente(id, producto, { ventas }) {
  const suman = plural(ventas, 'venta del periodo', 'ventas del periodo');
  const base = producto.ventasDeBase;
  return {
    'sin-precio': ['Falta el precio público', ventas
      ? `Hasta completarlo no se calcula el sobreprecio de ${suman}.` : 'Aún no tiene ventas en el periodo.'],
    'sin-comision': ['Falta la comisión', ventas
      ? `Hasta completarla, ${suman} ${ventas === 1 ? 'suma' : 'suman'} S/ 0 de comisión.` : 'Aún no tiene ventas en el periodo.'],
    'sin-comision-1': ['Falta la Comisión 1', 'En el Excel de comisiones solo se encontró la Comisión 2. Si no se completa, sus ventas no pagan comisión en el nivel 1.'],
    'por-confirmar': ['Precios y comisiones por confirmar', base
      ? `Se obtuvieron de ${plural(base, 'venta', 'ventas')} del Excel de comisiones, donde hay pocas ventas, montos distintos o falta la Comisión 1.`
      : 'Se obtuvieron del Excel de comisiones.'],
  }[id];
}

function Pendientes({ ids, producto, totales }) {
  if (!ids.length) return null;
  return (
    <div className="guia">
      {ids.map((id) => {
        const [titulo, texto] = textoPendiente(id, producto, totales);
        return <div key={id} className="guia__item"><p className="guia__que"><strong>{titulo}.</strong> {texto}</p></div>;
      })}
    </div>
  );
}

function Bloque({ titulo, nota, children, ...resto }) {
  return (
    <section className="ficha-producto__bloque" aria-label={titulo} {...resto}>
      <h3 className="region__titulo">{titulo}</h3>
      {nota && <p className="nota">{nota}</p>}
      {children}
    </section>
  );
}

const celda = (centimos, vacio) => (centimos === null || centimos === undefined ? <SinDato texto={vacio} /> : <Monto centimos={centimos} />);

/** De qué lista sale el precio, en una oración. */
function textoDeLista({ version, lista, desde, salio }) {
  const nombre = lista && lista.nombre !== version ? `${lista.nombre}, versión ${version},` : version;
  return `Rige ${nombre} desde el ${fecha(desde)}.${salio ? ' La versión vigente de esa lista ya no trae el producto: conserva su último precio.' : ''}`;
}

function Precios({ vigente, ultimo, periodo, rige }) {
  const filas = tarifaDeProducto(vigente);
  const recargos = (periodo.config.recargos ?? []).filter((r) => r.porcentaje > 0);
  // Un mismo porcentaje se dice una sola vez: «tarjeta o crédito Cálidda».
  const porPorcentaje = [...new Set(recargos.map((r) => r.porcentaje))]
    .map((pct) => ({ pct, formas: recargos.filter((r) => r.porcentaje === pct).map((r) => r.nombre).join(' o ') }));
  const conPrecio = vigente.precioBase !== null && vigente.precioBase !== undefined;
  return (
    <Bloque titulo="Precios y comisiones" data-recorrido="ficha-precios"
      nota={rige?.version ? textoDeLista(rige) : !ultimo ? undefined : ultimo.antes ? `Rigen desde el ${fecha(ultimo.desde)}${ultimo.lista ? `, ${ultimo.lista}` : ''}.` : 'Sin cambios desde el primer periodo registrado.'}>
      <table className="tabla-ficha">
        <thead>
          <tr><th scope="col">Precio de venta</th><th scope="col" className="fin">Precio</th><th scope="col" className="fin">Comisión nivel 1</th><th scope="col" className="fin">Comisión nivel 2</th></tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row">{NOMBRE_PRECIO[f.id]}</th>
              <td className="fin"><strong>{celda(f.precio, 'Sin precio')}</strong></td>
              <td className="fin">{celda(f.nivel1, 'Sin dato')}</td>
              <td className="fin">{celda(f.nivel2, 'Sin dato')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">{vigente.sinComision ? 'Este producto no paga comisión.' : 'Montos en soles, por unidad vendida.'}</p>
      {vigente.comisionProvis > 0 && <p className="nota">Comisión en ventas Provis: <strong>{soles(vigente.comisionProvis)}</strong></p>}
      {conPrecio && porPorcentaje.map(({ pct, formas }) => (
        <p key={pct} className="nota">Precio público con {formas}, {exacto(pct).replace(/,00$/, '')} % más: <strong>{soles(redondear(vigente.precioBase * (1 + pct / 100)))}</strong></p>
      ))}
    </Bloque>
  );
}

function Ventas({ totales, producto, periodo }) {
  const url = (l) => (l.estado === 'por-revisar'
    ? rutaDe('revisar', { periodo: periodo.id, linea: l.id })
    : rutaDe('vendedores', { codigo: l.codigoVendedor, periodo: periodo.id, vista: 'lineas', linea: l.id }));
  const venta = (l) => (
    <li key={l.id}>
      <Link to={url(l)}>{documento(l)}</Link>
      <strong>{soles(l.precioVenta)}</strong>
      <span className="nota">{fechaCorta(l.fecha)}, {nombrePropio(l.nombreVendedor)}</span>
      <span className="nota">{l.estado === 'por-revisar' ? <span className="ventas-producto__revisar">Con observación</span> : cantidad(l.cantidad, l.unidad)}</span>
    </li>
  );
  const { lineas, minimo, maximo } = totales;
  if (!lineas.length) return <Bloque titulo="Ventas del periodo" data-recorrido="ficha-ventas"><p className="nota">No tiene ventas en este periodo.</p></Bloque>;
  return (
    <Bloque titulo="Ventas del periodo" data-recorrido="ficha-ventas">
      <Ficha filas={[
        ['Ventas', `${plural(totales.ventas, 'venta', 'ventas')} de ${plural(totales.vendedores, 'vendedor', 'vendedores')}`],
        ['Cantidad', cantidad(totales.cantidad, producto.unidad)],
        ['Monto vendido', <Monto key="t" centimos={totales.total} simbolo />],
        ['Comisión', <Monto key="c" centimos={totales.comision} simbolo />],
        ['Sobreprecio', <Monto key="s" centimos={totales.sobreprecio} simbolo />],
        minimo !== null && ['Precio de venta', minimo === maximo ? soles(minimo) : `De ${soles(minimo)} a ${soles(maximo)}`],
        totales.porRevisar > 0 && ['Con observación', plural(totales.porRevisar, 'venta', 'ventas')],
      ]} />
      <p className="nota">Precio de venta de cada documento{totales.porRevisar > 0 && totales.porRevisar < totales.ventas ? '. Primero, las ventas con observación' : ''}.</p>
      <ul className="ventas-producto">{lineas.slice(0, VENTAS_VISIBLES).map(venta)}</ul>
      {lineas.length > VENTAS_VISIBLES && (
        <details className="ventas-producto__resto">
          <summary>{plural(lineas.length - VENTAS_VISIBLES, 'venta más', 'ventas más')}</summary>
          <ul className="ventas-producto">{lineas.slice(VENTAS_VISIBLES).map(venta)}</ul>
        </details>
      )}
    </Bloque>
  );
}

function Historial({ cambios }) {
  const comision = (p) => (p.sinComision ? 'No paga' : null);
  return (
    <Bloque titulo="Cambios de precio y comisión" data-recorrido="ficha-historial">
      <table className="tabla-ficha">
        <thead><tr><th scope="col">Desde</th><th scope="col" className="fin">Precio público</th><th scope="col" className="fin">Comisión 1</th><th scope="col" className="fin">Comisión 2</th></tr></thead>
        <tbody>
          {cambios.map(({ desde, lista, producto: p, antes }) => (
            <tr key={desde}>
              <th scope="row">{fechaCorta(desde)}<span className="nota">{lista ?? (antes ? 'Sin lista asociada' : 'Primera lista registrada')}</span></th>
              <td className="fin">{celda(p.precioBase, 'Sin precio')}</td>
              <td className="fin">{comision(p) ?? celda(p.comision1, 'Sin comisión 1')}</td>
              <td className="fin">{comision(p) ?? celda(p.comision2, 'Sin comisión 2')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Bloque>
  );
}

/**
 * @param producto  el de la lista del periodo, con sus vigencias
 * @param rige      { version, lista, desde, salio }: la lista de la que sale su precio (gruposDeListas.js)
 * @param posicion  { actual, total } en la lista que se ve, o null
 * @param onConfirmado se llama después de confirmar, para pasar al siguiente
 */
export function FichaProducto({ producto, periodo, calculo, soloLectura, posicion, rige, onAnterior, onSiguiente, onEditar, onConfirmado, onCerrar }) {
  const { datos, mutate } = useDatos();
  const lugar = useLocation();
  const vigente = useMemo(() => alCierre(producto), [producto]);
  const pendientes = pendientesDeProducto(vigente);
  const totales = useMemo(() => ventasDeProducto(calculo.lineas, producto.codigo), [calculo, producto.codigo]);
  const cambios = useMemo(() => historialDeProducto(datos, periodo, producto.codigo), [datos, periodo, producto.codigo]);
  const anteriores = useMemo(() => ventasAnteriores(datos, periodo, producto.codigo), [datos, periodo, producto.codigo]);
  // Solo se confirma de un clic lo que ya está completo. Si falta un dato, primero se completa.
  const confirmable = pendientes.length === 1 && pendientes[0] === 'por-confirmar';

  const confirmar = () => {
    mutate(todos(guardarProducto(periodo.id, producto, producto.codigo), registrar({ accion: 'confirmar-producto', producto: producto.codigo })),
      { mensaje: `Confirmaste ${producto.descripcion}.`, volver: { url: `${lugar.pathname}${lugar.search}` }, pagos: { periodo, calculo } });
    onConfirmado();
  };

  return (
    <motion.aside className="inspector ficha-producto" aria-label="Ficha del producto" data-recorrido="ficha-producto" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}>
      {posicion && (
        <div className="inspector__navegacion">
          <IconButton etiqueta="Producto anterior" icono={IconAnterior} onClick={onAnterior} disabled={!onAnterior} motivo="Es el primer producto de la lista" />
          <span>Producto <strong>{posicion.actual}</strong> de {posicion.total}</span>
          <IconButton etiqueta="Producto siguiente" icono={IconSiguiente} onClick={onSiguiente} disabled={!onSiguiente} motivo="Es el último producto de la lista" />
        </div>
      )}
      <div className="inspector__cabecera">
        <div>
          <p className="encabezado__antetitulo">Código {producto.codigo}</p>
          <h2 className="inspector__titulo">{producto.descripcion}</h2>
        </div>
        <IconButton etiqueta="Cerrar ficha" icono={IconCerrar} onClick={onCerrar} />
      </div>

      <div className="inspector__cuerpo" key={producto.codigo}>
        <Pendientes ids={pendientes} producto={producto} totales={totales} />
        <Precios rige={rige} vigente={vigente} ultimo={cambios[0]} periodo={periodo} />
        <Ventas totales={totales} producto={producto} periodo={periodo} />
        {cambios.length > 0 && <Historial cambios={cambios} />}
        {anteriores.length > 0 && (
          <Bloque titulo="Ventas de periodos anteriores">
            <table className="tabla-ficha">
              <thead><tr><th scope="col">Periodo</th><th scope="col" className="fin">Cantidad</th><th scope="col" className="fin">Monto vendido</th></tr></thead>
              <tbody>
                {anteriores.map((a) => (
                  <tr key={a.periodo.id}>
                    <th scope="row">{nombrePeriodo(a.periodo)}</th>
                    <td className="fin">{a.ventas ? cantidad(a.cantidad, producto.unidad) : <SinDato texto="Sin ventas" />}</td>
                    <td className="fin">{a.ventas ? <Monto centimos={a.total} /> : <SinDato texto="Sin ventas" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Bloque>
        )}
        <Bloque titulo="Datos del producto">
          <dl className="datos-producto">
            {[['Línea de producto', nombreLinea(producto.linea)], ['Marca', producto.marca], ['Unidad', UNIDADES.find(([id]) => id === producto.unidad)?.[1] ?? producto.unidad], ['Código SAP', producto.sap]]
              .map(([nombre, valor]) => <div key={nombre}><dt>{nombre}</dt><dd>{valor || <SinDato />}</dd></div>)}
          </dl>
        </Bloque>
      </div>

      {soloLectura ? <p className="nota inspector__nota">El periodo está cerrado y su lista de precios no se puede cambiar.</p> : (
        <div className="inspector__acciones">
          {confirmable && <Boton variante="primario" icono={IconMarcarRevisada} onClick={confirmar}>Confirmar producto</Boton>}
          <Boton variante={pendientes.length && !confirmable ? 'primario' : 'secundario'} icono={IconCorregir} onClick={onEditar}>
            {pendientes.length && !confirmable ? 'Completar producto' : 'Editar producto'}
          </Boton>
        </div>
      )}
    </motion.aside>
  );
}
