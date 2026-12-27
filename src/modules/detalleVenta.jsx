// Todo lo que se sabe de una venta de la compra, siempre a la vista: por qué está por revisar, con qué precios se compara,
// qué le deja al vendedor y los datos de SIEERP. Lo usan la pantalla completa y el panel lateral.

import { useMemo } from 'react';
import { contextoDeVenta, ventaDevuelta } from '../domain/contexto.js';
import { redondear } from '../domain/dinero.js';
import { TEXTO_OBS } from '../domain/observaciones.js';
import { fecha, nombrePropio, plural } from '../lib/formato.js';
import { IconObservacion } from '../lib/icons.js';
import { useDatos } from '../store/DatosContext.jsx';
import { EscalaPrecios } from '../ui/viz.jsx';
import { CambioVenta, PromocionDeLaVenta, VersionesVenta } from './apoyoRevision.jsx';
import { ResultadoVenta } from './compra.jsx';
import { explicarMotivo } from './textosCaso.js';

/** El precio de venta junto a los de la lista, con su recargo, y a los de otras ventas del producto. */
export function PreciosDeLaVenta({ linea: l, otras }) {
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
    <section aria-label="Comparación de precios">
      <h5>Comparación de precios</h5>
      <EscalaPrecios etiqueta="Precios por unidad" venta={l.precioVenta} filas={filas}
        otras={valores.length ? { nombre: `Otras ${plural(valores.length, 'venta', 'ventas')} del producto`.replace('Otras 1 venta', 'Otra venta'), valores } : null} />
      {l.recargo > 0 && lista.length > 0 && <p className="nota">Los precios de la lista incluyen el recargo de {String(l.recargo).replace('.', ',')} % por la forma de pago.</p>}
    </section>
  );
}

/** Por qué hay que revisarla, con sus montos y fechas. pasos(observacion): qué hacer ante cada una. */
export function MotivosDeLaVenta({ linea, periodo, calculo, saldo, resumidos = [], sinNombre = false, pasos }) {
  const { datos } = useDatos();
  const motivos = linea.observaciones.filter((o) => o !== 'EN_CONSULTA');
  const contexto = useMemo(() => ({
    periodo, vendedor: datos.vendedores.find((v) => v.codigo === linea.codigoVendedor), saldo, devuelta: ventaDevuelta(datos.periodos, linea),
    delProducto: calculo.lineas.filter((l) => l.codigoProducto === linea.codigoProducto).length,
    conCuenta: Boolean(pasos),
  }), [periodo, datos, saldo, calculo, linea, Boolean(pasos)]);
  if (!motivos.length) return null;
  return (
    <div className="caso-motivos" role="group" aria-label="Observaciones de la venta" data-recorrido="caso-motivo">
      {motivos.map((o) => (
        <div key={o} className="caso-motivo">
          {!sinNombre && <><IconObservacion className="icono" aria-hidden="true" /><h5>{TEXTO_OBS[o].nombre}</h5></>}
          {!resumidos.includes(o) && <p>{explicarMotivo(o, linea, contexto)}</p>}
          {pasos?.(o)}
        </div>
      ))}
    </div>
  );
}

const datosDeSieerp = (l) => [
  ['Forma de pago', l.formaPago?.trim()],
  ['Punto de venta', l.puntoVenta && nombrePropio(l.puntoVenta)],
  ['Marca', l.marca],
  ['Lista de precios', l.listaPrecio && `${l.listaPrecio.lista ?? 'Sin nombre'}, desde el ${fecha(l.listaPrecio.desde)}`],
].filter(([, v]) => v);

/** Los datos de la venta que trae la descarga de SIEERP y la lista con que se compara. */
export function DatosDeSieerp({ linea }) {
  const datos = datosDeSieerp(linea);
  return datos.length > 0 && <dl className="venta-detalle__datos">{datos.map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>;
}

export function DetalleVenta({ linea, compra, periodo, calculo }) {
  const otras = useMemo(() => contextoDeVenta(calculo.lineas, linea).producto.ventas, [calculo, linea]);
  return (
    <div className="venta-detalle">
      {linea.version && <VersionesVenta linea={linea} />}
      {linea.cambio && <CambioVenta cambio={linea.cambio} />}
      <MotivosDeLaVenta linea={linea} periodo={periodo} calculo={calculo} saldo={compra.resultado} />
      <PromocionDeLaVenta linea={linea} periodo={periodo} />
      <div className="venta-detalle__cuentas">
        <PreciosDeLaVenta linea={linea} otras={otras} />
        <ResultadoVenta linea={linea} calculo={calculo} />
      </div>
      <DatosDeSieerp linea={linea} />
    </div>
  );
}
