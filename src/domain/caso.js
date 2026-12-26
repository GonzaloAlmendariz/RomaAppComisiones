// Revisión por compra: en qué orden se recorren las ventas y qué dato
// falta o hay que confirmar en cada una. Funciones puras sobre ventas ya calculadas.

import { ESTADO_LINEA, faltaRevisar } from './calculo.js';
import { compraDe, porCompra, resumirCompra } from './compras.js';
import { enConsulta } from './consultas.js';
import { OBS } from './observaciones.js';

const observada = (l) => l.estado === ESTADO_LINEA.POR_REVISAR;
/** Dentro de una compra se empieza por lo que tiene una observación. */
export const primeraPorRevisar = (ventas) => ventas.find(observada) ?? ventas.find(faltaRevisar) ?? null;

/**
 * Los casos agrupados por vendedor, en orden alfabético. Los resueltos conservan su lugar, así
 * «caso 4 de 12» señala siempre la misma venta.
 * @param nombreDe código de vendedor => nombre
 * @param incluir  venta => boolean: qué ventas se recorren
 * Las ventas de una misma compra van juntas, y las compras, por fecha.
 * @returns [{ codigo, nombre, casos, compras: [{ clave, fecha, casos }], pendientes }]
 */
export function casosPorVendedor(lineas, nombreDe, incluir = () => true) {
  const grupos = new Map();
  for (const l of lineas) {
    if (!incluir(l)) continue;
    if (!grupos.has(l.codigoVendedor)) grupos.set(l.codigoVendedor, []);
    grupos.get(l.codigoVendedor).push(l);
  }
  return [...grupos]
    .map(([codigo, suyas]) => {
      const compras = [...porCompra(suyas)].map(([clave, casos]) => ({ clave, fecha: casos[0].fecha ?? '', casos })).sort((a, b) => a.fecha.localeCompare(b.fecha));
      return { codigo, nombre: nombreDe(codigo), casos: compras.flatMap((c) => c.casos), compras, pendientes: suyas.filter(faltaRevisar).length };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.codigo.localeCompare(b.codigo));
}

/** Por dónde se empieza con un vendedor o una compra: su primera compra con ventas por revisar o, si no queda ninguna, la primera. */
export function primerCaso(grupo) {
  const compra = grupo?.compras?.find((c) => c.casos.some(faltaRevisar)) ?? grupo?.compras?.[0] ?? grupo;
  return compra ? primeraPorRevisar(compra.casos) ?? compra.casos[0] ?? null : null;
}

/**
 * Las compras con algo por revisar, completas y en el orden en que llegaron sus ventas.
 * @returns [{ ...resumen de la compra, id, pendientes }] pendientes: sus ventas por revisar
 */
export function comprasPorRevisar(lineas) {
  return [...porCompra(lineas)]
    .filter(([, ventas]) => ventas.some(faltaRevisar))
    .map(([clave, ventas]) => ({ ...resumirCompra(clave, ventas), id: clave, pendientes: ventas.filter(faltaRevisar) }));
}

/**
 * Lo que queda por decidir en la misma compra después de resolver una venta. Lo que está en consulta espera una
 * respuesta, así que no detiene el paso a la compra siguiente.
 */
export const pendienteEnCompra = (compra, resueltas) => primeraPorRevisar(compra?.pendientes.filter((l) => !resueltas.has(l.id) && !enConsulta(l)) ?? []);

/** El vendedor siguiente que todavía tiene ventas por revisar, dando la vuelta a la lista. null si no queda ninguno. */
export function vendedorSiguiente(grupos, codigo) {
  const i = grupos.findIndex((g) => g.codigo === codigo);
  return [...grupos.slice(i + 1), ...grupos.slice(0, Math.max(0, i))].find((g) => g.pendientes > 0) ?? null;
}

/**
 * Después de resolver: la siguiente venta por revisar del mismo vendedor. Primero las de la misma compra y después hacia adelante.
 * @param resueltas Set con las que se acaban de resolver
 * @returns la venta, o null si el vendedor quedó completo
 */
export function casoSiguiente(casos, idCaso, resueltas = new Set()) {
  const i = casos.findIndex((l) => l.id === idCaso);
  const siguientes = [...casos.slice(i + 1), ...casos.slice(0, Math.max(0, i))].filter((l) => faltaRevisar(l) && !resueltas.has(l.id));
  const deCompra = (clave) => primeraPorRevisar(siguientes.filter((l) => compraDe(l) === clave));
  return (i >= 0 ? deCompra(compraDe(casos[i])) : null) ?? (siguientes.length ? deCompra(compraDe(siguientes[0])) : null);
}

/** Datos de una venta que se comprueban antes de decidir, con los motivos que los ponen en duda. */
const DATOS = [
  { id: 'vendedor', falta: [OBS.VENDEDOR_DESCONOCIDO], confirmar: [OBS.POSTERIOR_A_SALIDA, OBS.ANTERIOR_A_INGRESO] },
  { id: 'cliente', confirmar: [OBS.CLIENTE_EXCLUIDO] },
  { id: 'fecha', confirmar: [OBS.FUERA_DE_PERIODO] },
  { id: 'documento', confirmar: [OBS.ANULADA, OBS.DEVOLUCION_EXCEDIDA, OBS.NOTA_DE_CREDITO, OBS.CAMBIO_EN_SIEERP, OBS.AUSENTE_EN_ARCHIVO, OBS.VERSIONES] },
  { id: 'producto', falta: [OBS.PRODUCTO_DESCONOCIDO] },
  { id: 'precioReal', falta: [OBS.SIN_PRECIO_REAL], necesita: 'producto' },
  { id: 'precioVenta', confirmar: [OBS.PRECIO_CERO, OBS.CAMBIO_DE_PRECIO, OBS.BAJO_PRECIO_MINIMO, OBS.SOBREPRECIO_NEGATIVO, OBS.PAQUETE_INCOMPLETO] },
  { id: 'comision', falta: [OBS.SIN_COMISION_CONFIGURADA, OBS.SIN_COMISION_1], confirmar: [OBS.CAMBIO_TRAS_REVISION], necesita: 'producto' },
];

/**
 * Cada dato de la venta con su estado:
 *   completo    no hay nada que hacer
 *   falta       hay que completarlo
 *   confirmar   está, pero alguien tiene que decidir si es correcto
 *   resuelto    tenía una observación y la venta ya se revisó, corrigió o excluyó
 *   espera      no se puede saber hasta completar otro dato
 * @returns [{ id, estado, motivo }] motivo: la observación que lo pone en duda, o null
 */
export function comprobarCaso(linea) {
  const tiene = (codigos = []) => codigos.find((c) => linea.observaciones.includes(c));
  return DATOS.map(({ id, falta, confirmar, necesita }) => {
    const motivo = tiene(falta) ?? tiene(confirmar) ?? null;
    if (motivo) return { id, motivo, estado: !observada(linea) ? 'resuelto' : tiene(falta) ? 'falta' : 'confirmar' };
    if (necesita && tiene(DATOS.find((d) => d.id === necesita).falta)) return { id, motivo: null, estado: 'espera' };
    return { id, motivo: null, estado: 'completo' };
  });
}
