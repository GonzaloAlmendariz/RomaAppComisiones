// Apoyo para decidir sobre una venta: con qué compararla, qué le cambió una carga y qué se preguntó sobre ella.

import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Link, useLocation } from 'react-router-dom';
import { consultaSugerida, DESTINATARIOS } from '../domain/consultas.js';
import { contextoDeVenta, ventaDevuelta } from '../domain/contexto.js';
import { SUGERENCIA_OBS } from '../domain/observaciones.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { cantidad, fecha, fechaCorta, fechaHora, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { IconCopiar } from '../lib/icons.js';
import { useDatos } from '../store/DatosContext.jsx';
import { useBorrador } from '../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { CampoParrafo, CampoSelect } from '../ui/formulario.jsx';
import { Boton, Ficha, Monto } from '../ui/ui.jsx';

export const documento = (l) => `${l.serie}-${l.numero}`;

const NOMBRE_CAMPO = {
  fecha: 'Fecha', cantidad: 'Cantidad', precioVenta: 'Precio de venta', total: 'Total', codigoVendedor: 'Vendedor', estadoSieerp: 'Estado en SIEERP', formaPago: 'Forma de pago',
};
export const nombreCampo = (campo) => NOMBRE_CAMPO[campo];
export function valorCampo(campo, v) {
  if (v === null || v === undefined || v === '') return 'Sin dato';
  if (campo === 'fecha') return fecha(v);
  if (campo === 'cantidad') return numero(v, Number.isInteger(v) ? 0 : 2);
  if (campo === 'precioVenta' || campo === 'total') return soles(v);
  return v;
}

/** Lo que cambió en SIEERP desde la carga anterior, o lo que volvió atrás al deshacer una carga. */
export function CambioVenta({ cambio }) {
  if (!cambio) return null;
  return (
    <section aria-label={cambio.deshecha ? 'Cambios por una carga deshecha' : 'Cambios de la venta en SIEERP'}>
      <h3 className="region__titulo">{cambio.deshecha ? 'Cambios por una carga deshecha' : 'Cambios en SIEERP'}</h3>
      <p className="nota">Carga del {fechaHora(cambio.carga)}.{cambio.deshecha && ' La venta volvió a los datos que tenía antes de ella.'}{!cambio.campos.length && ' La venta volvió a figurar en el archivo.'}</p>
      {cambio.campos.length > 0 && (
        <table className="tabla-cambios">
          <thead><tr><th scope="col">Dato</th><th scope="col" className="fin">Antes</th><th scope="col" className="fin">Ahora</th></tr></thead>
          <tbody>
            {cambio.campos.map((c) => (
              <tr key={c.campo}><td>{nombreCampo(c.campo)}</td><td className="fin">{valorCampo(c.campo, c.antes)}</td><td className="fin"><strong>{valorCampo(c.campo, c.despues)}</strong></td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const TOPE = 5;

function Ventas({ ventas, detalle }) {
  const lugar = useLocation();
  const url = (id) => { const p = new URLSearchParams(lugar.search); p.set('linea', id); return `${lugar.pathname}?${p}`; };
  return (
    <>
      <ul className="comparar">
        {ventas.slice(0, TOPE).map((l) => (
          <li key={l.id}>
            <Link to={url(l.id)}>{detalle(l).titulo}</Link>
            <strong>{soles(l.precioVenta)}</strong>
            <span className="nota">{detalle(l).nota}</span>
            <span className="nota">{l.sobreprecio === null ? 'Sin precio real' : `Sobreprecio ${soles(l.sobreprecio)}`}</span>
          </li>
        ))}
      </ul>
      {ventas.length > TOPE && <p className="nota">Y {plural(ventas.length - TOPE, 'venta más', 'ventas más')}, de fechas más lejanas.</p>}
    </>
  );
}

function Origen({ devuelta, linea }) {
  const { documento: doc, periodo, venta } = devuelta;
  if (!doc) return <p>El archivo de SIEERP no indica qué documento devuelve.</p>;
  if (!periodo) return <p>Devuelve el documento {doc}, que no está en los periodos cargados.</p>;
  if (!venta) return <p>Devuelve el documento {doc}, que no tiene este producto.</p>;
  return (
    <Ficha filas={[
      ['Documento', `${TIPOS_DOC[venta.tipoDoc]} ${doc}`],
      ['Fecha', fecha(venta.fecha)],
      ['Periodo', nombrePeriodo(periodo)],
      ['Vendedor', `${nombrePropio(venta.nombreVendedor)}${venta.codigoVendedor === linea.codigoVendedor ? '' : ', distinto del de esta nota'}`],
      ['Cantidad vendida', cantidad(venta.cantidad, venta.unidad)],
      ['Cantidad devuelta', cantidad(Math.abs(linea.cantidad), linea.unidad)],
      ['Precio de venta', <Monto key="p" centimos={venta.precioVenta} simbolo />],
    ]} />
  );
}

/** Datos ya cargados que ayudan a decidir. Se abre el que responde al motivo de la venta. */
export function CompararVenta({ linea, calculo }) {
  const { datos } = useDatos();
  const { documento: doc, producto, vendedor } = useMemo(() => contextoDeVenta(calculo.lineas, linea), [calculo, linea]);
  const devuelta = useMemo(() => ventaDevuelta(datos.periodos, linea), [datos, linea]);
  const tiene = (...obs) => linea.observaciones.some((o) => obs.includes(o));
  const porCompensar = tiene('SOBREPRECIO_NEGATIVO', 'PRECIO_CERO');
  return (
    <section className="comparaciones" aria-label="Datos para comparar" data-recorrido="comparar">
      <h3 className="region__titulo">Datos para comparar</h3>
      {devuelta && (
        <details className="detalle-plegable" open>
          <summary>Venta que devuelve</summary>
          <Origen devuelta={devuelta} linea={linea} />
        </details>
      )}
      {doc.ventas.length > 0 ? (
        <details className="detalle-plegable" open={porCompensar}>
          <summary>{plural(doc.ventas.length, 'venta más', 'ventas más')} en el mismo documento</summary>
          <p className="nota">Sobreprecio de todo el documento: <strong>{soles(doc.sobreprecio)}</strong></p>
          <Ventas ventas={doc.ventas} detalle={(l) => ({ titulo: l.descripcion, nota: cantidad(l.cantidad, l.unidad) })} />
        </details>
      ) : <p className="nota">Es la única venta de su documento.</p>}
      {producto.ventas.length > 0 ? (
        <details className="detalle-plegable" open={tiene('BAJO_PRECIO_MINIMO', 'SIN_PRECIO_REAL')}>
          <summary>{plural(producto.ventas.length, 'venta más', 'ventas más')} de este producto</summary>
          <p className="nota">{producto.minimo === producto.maximo ? `Todas a ${soles(producto.minimo)}.` : `Precio de venta entre ${soles(producto.minimo)} y ${soles(producto.maximo)}.`} Primero, las de fecha más cercana.</p>
          <Ventas ventas={producto.ventas} detalle={(l) => ({ titulo: `${documento(l)}, ${fechaCorta(l.fecha)}`, nota: nombrePropio(l.nombreVendedor) })} />
        </details>
      ) : <p className="nota">No hay más ventas de este producto en el periodo.</p>}
      {porCompensar && (
        <details className="detalle-plegable" open>
          <summary>Sobreprecio del vendedor en el periodo</summary>
          <Ficha filas={[
            ['A favor', <Monto key="f" centimos={vendedor.aFavor} simbolo />],
            ['En contra', <Monto key="c" centimos={vendedor.enContra} simbolo />],
            ['Resultado', <Monto key="s" centimos={vendedor.saldo} simbolo fuerte />],
          ]} />
          <p className="nota">{vendedor.saldo < 0 ? 'Por ahora no alcanza a compensar. Si el periodo termina así, se le descuenta.' : 'Por ahora compensa lo vendido bajo el precio real.'}</p>
        </details>
      )}
    </section>
  );
}

/** Datos de una venta tal como se envían junto a una pregunta. */
export const datosParaConsulta = (l) => [
  `${TIPOS_DOC[l.tipoDoc]} ${documento(l)}, ${fecha(l.fecha)}`,
  `${l.descripcion} (código ${l.codigoProducto}), ${cantidad(l.cantidad, l.unidad)}`,
  `Precio de venta ${soles(l.precioVenta)}${l.precioReal === null ? '' : `, precio real ${soles(l.precioReal)}`}`,
];

/** Copia un texto y lo confirma en el mismo botón. */
export function BotonCopiar({ texto, children }) {
  const [estado, setEstado] = useState('');
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto()); setEstado('Copiado'); } catch { setEstado('No se pudo copiar'); }
    window.setTimeout(() => setEstado(''), 2500);
  };
  return <Boton icono={IconCopiar} onClick={copiar} aria-live="polite">{estado || children}</Boton>;
}

export function FormularioConsulta({ linea, periodo, onGuardar, onCerrar }) {
  const previa = linea.consulta && !linea.consulta.cerrada ? linea.consulta : consultaSugerida(linea.observaciones);
  const borrador = useBorrador({ tipo: 'pregunta', periodo: periodo.id, id: linea.id }, { a: previa.a, pregunta: previa.pregunta }, { secundarios: ['a'] });
  const { b: { a, pregunta }, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const falta = !pregunta.trim();
  return (
    <motion.form className="formulario" data-recorrido="consulta" noValidate initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } }}
      onSubmit={(e) => { e.preventDefault(); setIntentado(true); if (falta) return; borrador.terminar(); onGuardar({ a, pregunta: pregunta.trim() }); }}>
      <h3 className="region__titulo">Dejar en consulta</h3>
      <BorradorRecuperado borrador={borrador} />
      <CampoSelect etiqueta="A quién le preguntas" valor={a} onCambio={(v) => setB((x) => ({ ...x, a: v }))} opciones={DESTINATARIOS.map((d) => [d, d])} />
      <CampoParrafo etiqueta="Pregunta" valor={pregunta} onCambio={(v) => setB((x) => ({ ...x, pregunta: v }))} error={falta ? 'Escribe la pregunta.' : undefined} mostrar={intentado} autoFocus />
      <p className="nota">La app no envía la pregunta. La venta sigue por revisar y puedes copiar el texto con sus datos.</p>
      <div className="formulario__acciones">
        <Boton variante="primario" type="submit">Guardar consulta</Boton>
        <Boton onClick={onCerrar}>Cerrar</Boton>
      </div>
      <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
    </motion.form>
  );
}

/** Consulta de una venta: abierta, con su respuesta por anotar; cerrada, como registro. */
export function ConsultaVenta({ linea, periodo, editable, onResponder, onQuitar }) {
  const { a, pregunta, respuesta = '', persona, fecha: cuando, cerrada } = linea.consulta;
  const borrador = useBorrador({ tipo: 'respuesta', periodo: periodo.id, id: linea.id }, { respuesta }, { activo: editable && !cerrada });
  const texto = borrador.b.respuesta;
  const guardar = () => { if (texto.trim() !== respuesta) { borrador.terminar(); onResponder(texto.trim()); } };
  return (
    <section className="consulta" aria-label="Consulta">
      <h3 className="region__titulo">Consulta a {a === 'Vendedor' ? nombrePropio(linea.nombreVendedor) : a}</h3>
      <p>{pregunta}</p>
      <p className="nota">{[persona, cuando && fechaHora(cuando)].filter(Boolean).join(', ')}</p>
      {cerrada || !editable
        ? <p><strong>Respuesta: </strong>{respuesta || 'No se anotó.'}</p>
        : (
          <>
            <p className="nota">{SUGERENCIA_OBS.EN_CONSULTA.texto}</p>
            <CampoParrafo etiqueta="Respuesta" valor={texto} onCambio={(v) => borrador.setB({ respuesta: v })} onSalir={guardar} />
            <BorradorRecuperado borrador={borrador} />
            <div className="formulario__acciones">
              <BotonCopiar texto={() => [...datosParaConsulta(linea), pregunta].join('\n')}>Copiar pregunta</BotonCopiar>
              <Boton variante="fantasma" onClick={onQuitar}>Quitar consulta</Boton>
              {borrador.desde && <Boton variante="primario" onClick={guardar}>Guardar respuesta</Boton>}
            </div>
          </>
        )}
    </section>
  );
}
