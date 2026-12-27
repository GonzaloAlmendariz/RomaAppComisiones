// Textos de un caso con los datos de su venta: por qué está por revisar y qué se sabe de cada dato.
// El motivo en general está en domain/observaciones.js; aquí se dice con los montos y fechas del caso.

import { claveDeDocumento, obsequioPosible } from '../domain/compras.js';
import { seguimientoDelSobreprecio } from '../domain/sobreprecio.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { SUGERENCIA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { cantidad, enLista, fecha, fechaHora, nombrePropio, nombreUnidad, plural, soles } from '../lib/formato.js';

export const porUnidad = (l) => `por ${{ MTK: 'm²', UND: 'unidad', MTLIN: 'metro lineal', BOLSA: 'bolsa' }[l.unidad] ?? (nombreUnidad(l.unidad) || 'unidad')}`;

/** «Son S/ 0,20 menos por m² y S/ 4,00 en total.» */
function diferencia(l) {
  const d = l.precioReal - l.precioVenta;
  return `Son ${soles(d)} menos ${porUnidad(l)}${l.sobreprecio === null ? '' : ` y ${soles(Math.abs(l.sobreprecio))} en total`}.`;
}

/**
 * @param contexto { periodo, vendedor, saldo, devuelta, delProducto }
 *   vendedor    el registrado con ese código, o undefined
 *   saldo       sobreprecio de la compra completa
 *   devuelta    ventaDevuelta() de una nota de crédito
 *   delProducto cuántas ventas del periodo tienen ese código de producto
 *   conCuenta   la diferencia de precio ya se lee al lado: no se repite
 */
export function explicarMotivo(codigo, l, { periodo, vendedor, saldo, devuelta, delProducto, conCuenta }) {
  const comparable = l.precioReal !== null && l.precioVenta < l.precioReal;
  switch (codigo) {
    case 'BAJO_PRECIO_MINIMO':
      if (!comparable) break;
      if (conCuenta) return `El precio mínimo es ${soles(l.precioReal)}. Requiere aprobación de gerencia y no lleva comisión.`;
      return `Se vendió a ${soles(l.precioVenta)} y el precio mínimo es ${soles(l.precioReal)}. ${diferencia(l)} Requiere aprobación de gerencia y no lleva comisión.`;
    case 'SOBREPRECIO_NEGATIVO':
      if (!comparable) break;
      return `Se vendió a ${soles(l.precioVenta)} y el precio real es ${soles(l.precioReal)}. ${diferencia(l)} ${saldo < 0
        ? `En la compra completa faltan ${soles(-saldo)} por compensar.`
        : 'La compra completa lo compensa.'}`;
    case 'SIN_PRECIO_REAL':
      return `La lista de precios no tiene el precio del producto ${l.codigoProducto}. Se vendió a ${soles(l.precioVenta)}, y sin el precio real no se puede calcular el sobreprecio.`;
    case 'SIN_COMISION_CONFIGURADA':
      return `La lista de precios no tiene la comisión del producto ${l.codigoProducto}. Hasta completarla, la venta suma S/ 0.`;
    case 'SIN_COMISION_1':
      return `Al vendedor le corresponde la Comisión 1 por su cuota y este producto solo tiene la Comisión 2, de ${soles(l.comision2)}. Hasta completarla, la venta suma S/ 0.`;
    case 'PRODUCTO_DESCONOCIDO':
      return `El código ${l.codigoProducto} no está en la lista de precios. ${delProducto > 1 ? `Hay ${delProducto} ventas de este producto en el periodo.` : 'Es la única venta de este producto en el periodo.'}`;
    case 'VENDEDOR_DESCONOCIDO':
      return `SIEERP trae el código ${l.codigoVendedor}${l.nombreVendedor ? `, a nombre de ${nombrePropio(l.nombreVendedor)}` : ''}. Ese código no está en la lista de vendedores.`;
    case 'POSTERIOR_A_SALIDA':
      if (!vendedor?.fechaSalida) break;
      return `La venta es del ${fecha(l.fecha)} y la salida del vendedor fue el ${fecha(vendedor.fechaSalida)}. Solo cuentan las ventas hasta ese día.`;
    case 'ANTERIOR_A_INGRESO':
      if (!vendedor?.fechaIngreso) break;
      return `La venta es del ${fecha(l.fecha)} y el ingreso del vendedor fue el ${fecha(vendedor.fechaIngreso)}. Con esa fecha se calcula su cuota proporcional.`;
    case 'FUERA_DE_PERIODO':
      return `La venta es del ${fecha(l.fecha)} y el periodo va ${nombrePeriodo(periodo).replace(/^Del/, 'del')}.`;
    case 'CAMBIO_DE_PRECIO':
      if (!l.cambioDePrecio) break;
      return `El precio de la lista pasó de ${soles(l.cambioDePrecio.antes)} a ${soles(l.cambioDePrecio.despues)} el ${fecha(l.fecha)}, el mismo día de la venta. Se usa el más bajo.`;
    case 'PRECIO_CERO':
      return `Figura con ${cantidad(l.cantidad, l.unidad)} a S/ 0. Puede ser una venta Provis, un obsequio o un error de digitación.`;
    case 'PAQUETE_INCOMPLETO':
      if (l.paquete?.faltan) return `Este producto se vende en un paquete y en el documento no está ${l.paquete.faltan.join(' ni ')}. Mientras tanto, la venta se calcula como un producto suelto.`;
      if (l.paquete) return `Se vendió en un paquete con ${l.paquete.otras.join(' y ')}, pero las cantidades no coinciden. Se paga la comisión de ${plural(l.paquete.cantidad, 'paquete completo', 'paquetes completos')}.`;
      break;
    case 'DEVOLUCION_EXCEDIDA':
      if (!l.devolucion) break;
      return `Se vendieron ${cantidad(l.devolucion.vendida, l.unidad)} y las notas de crédito suman ${cantidad(l.devolucion.devuelta, l.unidad)}. Puede haber una nota repetida.`;
    case 'CAMBIO_TRAS_REVISION': {
      if (!l.revision) break;
      const cambios = [['El precio real', 'precioReal'], ['La Comisión 1', 'comision1'], ['La Comisión 2', 'comision2']]
        .filter(([, c]) => (l.revision[c] ?? null) !== (l[c] ?? null))
        .map(([nombre, c]) => `${nombre} pasó de ${l.revision[c] === null ? 'no tener dato' : soles(l.revision[c])} a ${l[c] === null ? 'no tener dato' : soles(l[c])}.`);
      return `La venta ya estaba revisada o corregida y su cálculo cambió. ${cambios.join(' ') || 'Tiene un motivo que antes no tenía.'}`;
    }
    case 'NOTA_DE_CREDITO':
      return `Es una devolución de ${cantidad(Math.abs(l.cantidad), l.unidad)}. ${l.comision < 0 ? `Resta ${soles(Math.abs(l.comision))} de comisión.` : 'No resta comisión.'} ${devuelta?.venta
        ? `Corresponde a la venta ${devuelta.documento}, del ${fecha(devuelta.venta.fecha)}.` : 'La venta original no está entre los datos cargados.'}`;
    case 'AUSENTE_EN_ARCHIVO':
      return `La carga del ${fechaHora(l.falta.carga)} trae ventas de esas fechas y no incluye este documento. ${l.comision ? `Mientras no se excluya, suma ${soles(l.comision)} de comisión.` : 'No suma comisión.'}`;
    case 'CLIENTE_EXCLUIDO':
      if (!l.clienteExcluido) break;
      return `Excluiste ${plural(l.clienteExcluido.cantidad, 'venta', 'ventas')} de este cliente, ${l.clienteExcluido.cantidad === 1 ? 'del' : 'la última del'} ${fecha(l.clienteExcluido.ultima)}. ${l.comision ? `Esta suma ${soles(l.comision)} de comisión hasta que decidas.` : 'Esta sigue contando para la cuota hasta que decidas.'}`;
    case 'VERSIONES':
      return `El Excel trae este producto del documento más de una vez, con datos distintos. ${l.comision ? `Todas cuentan hasta que decidas, y esta suma ${soles(l.comision)} de comisión.` : 'Esta no suma comisión.'}`;
    case 'ANULADA':
      return `SIEERP marca el documento con el estado "${l.estadoSieerp}". ${l.estado === 'excluida' ? 'No cuenta para la cuota ni la comisión.' : `Se incluyó a mano y suma ${soles(l.comision)} de comisión.`}`;
    default:
  }
  return TEXTO_OBS[codigo].ayuda;
}

const PENDIENTE = 'Pendiente del producto';

/** Nombre y valor de cada dato que comprueba domain/caso.js. */
export function datoDelCaso({ id, estado }, l, { vendedor }) {
  const comisiones = [l.comision1 !== null && `Comisión 1 de ${soles(l.comision1)}`, l.comision2 !== null && `Comisión 2 de ${soles(l.comision2)}`].filter(Boolean).join(' y ');
  switch (id) {
    case 'vendedor': return ['Vendedor', vendedor ? vendedor.nombre : `Código ${l.codigoVendedor}, sin registrar`];
    case 'cliente': return ['Cliente', nombrePropio(l.cliente) || 'Sin dato'];
    case 'fecha': return ['Fecha', fecha(l.fecha)];
    case 'documento': return ['Documento', `${TIPOS_DOC[l.tipoDoc]} ${l.serie}-${l.numero}`];
    case 'producto': return ['Producto', estado === 'falta' ? `Código ${l.codigoProducto}, sin registrar` : `Código ${l.codigoProducto}`];
    case 'precioReal': return ['Precio real', estado === 'espera' ? PENDIENTE : l.precioReal !== null ? soles(l.precioReal) : l.precioVenta === 0 ? 'No se compara' : 'Sin dato'];
    case 'precioVenta': return ['Precio de venta', soles(l.precioVenta)];
    default: return ['Comisión', estado === 'espera' ? PENDIENTE : l.provis && l.comisionNivel ? `Provis, ${soles(l.comisionNivel)}` : l.sinComision ? 'No paga comisión' : l.paquete?.lleva === false ? 'En otra venta del paquete' : comisiones || 'Sin dato'];
  }
}

export const ESTADO_DATO = {
  completo: 'Completo', falta: 'Falta', confirmar: 'Por confirmar', resuelto: 'Resuelto', espera: 'En espera',
};

/** «Falta 1 dato y hay 2 por confirmar» */
export function resumenDatos(datos) {
  const n = (e) => datos.filter((d) => d.estado === e).length;
  const partes = [n('falta') && `${n('falta') === 1 ? 'falta' : 'faltan'} ${plural(n('falta'), 'dato', 'datos')}`, n('confirmar') && `${n('confirmar')} por confirmar`].filter(Boolean);
  if (!partes.length) return 'Todos los datos están completos';
  const texto = partes.join(' y ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Qué conviene hacer ante un motivo. Si depende de la compra, lo que corresponde a esta. En la hoja, revisar es "Está bien". */
export const recomendar = (codigo, compra, linea) => recomendacion(codigo, compra, linea).replace('márcala como revisada', 'haz clic en "Está bien"');

function recomendacion(codigo, compra, linea) {
  if (codigo === 'PRECIO_CERO' && obsequioPosible(linea, compra)) return 'Si es una venta Provis, usa "Marcar Provis". Si el precio cero es un error, corrige los montos.';
  if (codigo !== 'SOBREPRECIO_NEGATIVO') return SUGERENCIA_OBS[codigo].texto;
  return compra.falta
    ? 'Si el vendedor lo justifica con otra compra, únelas. Si gerencia autorizó el precio, ajusta el descuento. Si el precio real está mal, corrígelo. Si nada lo justifica, márcala como revisada.'
    : 'La compra lo compensa. Si el precio real está bien, márcala como revisada.';
}

/** La recomendación por partes: lo que se hace primero y cada caso, que empieza con "Si". */
export function pasosDe(texto) {
  const oraciones = texto.split(/(?<=\.) /);
  const desde = oraciones.findIndex((o) => o.startsWith('Si '));
  const casos = desde < 0 ? [] : oraciones.slice(desde);
  return casos.length < 2 ? { antes: texto, casos: [] } : { antes: oraciones.slice(0, desde).join(' '), casos };
}

/** El producto que cubre a otro. Si está en otro documento, dice en cuál. */
export const nombreDeFuente = (f, l) => `${f.descripcion}${claveDeDocumento(f) === claveDeDocumento(l) ? '' : `, de la ${TIPOS_DOC[f.tipoDoc].toLowerCase()} ${f.serie}-${f.numero}`}`;

/** Lo que un producto se vendió de menos y las ventas de la compra que lo cubren. */
export const quienCubre = (l, compra) => seguimientoDelSobreprecio(compra.ventas.filter((v) => v.estado !== 'excluida')).ventas.find((v) => v.linea.id === l.id);

/** Quién cubre, dentro de la compra, lo que un producto se vendió por debajo del precio real. */
export function cobertura(l, compra) {
  const seguida = quienCubre(l, compra);
  if (!seguida) return '';
  const { fuentes, porDescontar } = seguida;
  const asume = seguida.asumido ? ` La empresa asume ${soles(seguida.asumido)}.` : '';
  if (!fuentes.length) return `Ningún otro producto de la compra lo cubre.${asume}`;
  const quienes = fuentes.map((f) => nombreDeFuente(f.linea, l));
  return porDescontar ? `Con ${enLista(quienes)} se cubren ${soles(seguida.compensado)} y faltan ${soles(porDescontar)}.${asume}` : asume ? `Con ${enLista(quienes)} se cubren ${soles(seguida.compensado)}.${asume}` : `${fuentes.length === 1 ? 'Lo cubre' : 'Lo cubren'} ${enLista(quienes)}.`;
}

/** La cuenta del sobreprecio de un producto, para mostrarla con sus montos. Null si no hay una diferencia de precio que explicar. */
export function cuentaDelSobreprecio(l) {
  if (l.estado === 'excluida' || l.tipoDoc === 'NC' || l.provis || l.precioReal === null || !l.precioVenta || l.precioVenta === l.precioReal) return null;
  return { diferencia: l.precioVenta - l.precioReal, paquete: enPaquete(l) };
}

const enPaquete = (l) => (l.paquete && !l.paquete.faltan ? `Se vendió en un paquete con ${enLista(l.paquete.otras)}. ${l.paquete.lleva ? 'La comisión del paquete va en este producto.' : 'La comisión del paquete va en otro de sus productos.'}` : '');

/** Lo que pasó con un producto de la compra, en una o dos oraciones y con sus montos. */
export function resumenDeVenta(l, compra) {
  if (l.estado === 'excluida') return 'Está excluido. No cuenta para la cuota ni la comisión.';
  if (l.tipoDoc === 'NC') return `Es una devolución de ${cantidad(Math.abs(l.cantidad), l.unidad)}. ${l.comision < 0 ? `Resta ${soles(-l.comision)} de comisión.` : 'No resta comisión.'}`;
  const paquete = enPaquete(l) && ` ${enPaquete(l)}`;
  if (l.provis) return `Es una venta Provis. Su comisión no depende de la cuota y se deposita en su tarjeta.${paquete}`;
  if (l.precioReal === null) return `${l.precioVenta === 0 ? 'Se entregó a S/ 0. Puede ser una venta Provis, un obsequio o un error.' : 'Falta el precio real. Sin ese dato no se sabe si hay sobreprecio.'}${paquete}`;
  const d = l.precioVenta - l.precioReal;
  if (!d) return `Se vendió al precio real.${paquete}`;
  const total = `Por ${cantidad(l.cantidad, l.unidad)} son ${soles(Math.abs(l.sobreprecio))} ${d < 0 ? 'menos' : 'más'}.`;
  const lectura = l.precioVenta === 0 ? `Se entregó sin cobrar y vale ${soles(-l.sobreprecio)}.` : `Se vendió ${soles(Math.abs(d))} ${d < 0 ? 'por debajo' : 'por encima'} del precio real ${porUnidad(l)}. ${total}`;
  return `${lectura}${d < 0 ? ` ${cobertura(l, compra)}` : ''}${paquete}`;
}

/** Observaciones que el resumen de la venta ya explica. */
export const YA_EXPLICADAS = ['SOBREPRECIO_NEGATIVO', 'SIN_PRECIO_REAL', 'PRECIO_CERO', 'NOTA_DE_CREDITO'];
