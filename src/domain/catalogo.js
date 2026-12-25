// Lo que la app sabe de cada producto, reunido para el catálogo: qué paga en cada precio, qué dato le
// falta, cómo cambiaron sus precios y cuánto se vendió. Solo lee lo que ya está cargado y calculado.

import { ESTADO_LINEA, escalonDePrecio, estaExcluida, preciosDe, rebajaDeEscalon } from './calculo.js';
import { CAMPOS_VIGENCIA, preciosEnFecha, productosDelPeriodo } from './listasPrecios.js';
import { comisionSegunNivel } from './reglas.js';

const falta = (v) => v === null || v === undefined;

const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Filas que contienen todas las palabras, en cualquier orden y sin tildes. datosDe(fila): los textos donde se busca. */
export function buscar(filas, texto, datosDe) {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  if (!palabras.length) return filas;
  return filas.filter((f) => {
    const donde = normalizar(datosDe(f).filter(Boolean).join(' '));
    return palabras.every((x) => donde.includes(x));
  });
}

/** Cada palabra buscada debe estar en el producto, en cualquier orden: «gris 60x60» encuentra «60X60 DEMO GRIS». */
export const buscarProductos = (productos, texto) => buscar(productos, texto, (p) => [p.codigo, p.sap, p.descripcion, p.marca, p.linea]);

/** Busca una venta por su documento («B001-0001012» o solo «1012»), producto o cliente. */
export const buscarVentas = (lineas, texto) => buscar(lineas, texto, (l) => [`${l.serie}-${l.numero}`, l.codigoProducto, l.descripcion, l.cliente]);

/**
 * Datos que faltan en un producto, del que más afecta al cálculo al que menos.
 *   sin-precio      no hay precio público: no se puede calcular el sobreprecio
 *   sin-comision    no hay ninguna comisión ni se indicó que no paga
 *   sin-comision-1  solo tiene Comisión 2 y nadie confirmó que en el nivel 1 no paga
 *   por-confirmar   sus montos se dedujeron del Excel de comisiones
 */
export function pendientesDeProducto(p) {
  const sinComision = !p.sinComision && falta(p.comision1) && falta(p.comision2);
  return [
    falta(p.precioBase) && 'sin-precio',
    sinComision && 'sin-comision',
    p.porConfirmar && !p.sinComision && falta(p.comision1) && !falta(p.comision2) && 'sin-comision-1',
    p.porConfirmar && 'por-confirmar',
  ].filter(Boolean);
}

/**
 * Comisión por unidad de cada precio de la lista, en cada nivel de cuota. Usa las mismas reglas que una venta.
 * @returns {{ id: 'P3'|'P2'|'P1', precio: number|null, nivel1: number|null, nivel2: number|null }[]}
 *          nivel1 y nivel2 son null si no se pueden saber todavía
 */
export function tarifaDeProducto(p) {
  const precios = preciosDe(p);
  const pendientes = pendientesDeProducto(p);
  const sinDato = (nivel) => pendientes.includes('sin-comision') || (nivel === 1 && pendientes.includes('sin-comision-1'));
  const comision = (precio, id, nivel) => {
    if (sinDato(nivel) || (id !== 'P3' && (falta(precio) || falta(precios.p3)))) return null;
    const completa = p.sinComision ? 0 : comisionSegunNivel(p.comision1, p.comision2, nivel);
    return completa - rebajaDeEscalon(completa, id === 'P3' ? 'P3' : escalonDePrecio(precio, precios), precios);
  };
  return [['P3', precios.p3], ['P2', precios.p2], ['P1', precios.p1]]
    .map(([id, precio]) => ({ id, precio, nivel1: comision(precio, id, 1), nivel2: comision(precio, id, 2) }));
}


const igual = (a, b) => CAMPOS_VIGENCIA.every((c) => (c === 'sinComision' ? Boolean(a[c]) === Boolean(b[c]) : (a[c] ?? null) === (b[c] ?? null)));

/**
 * Cambios de precio o comisión de un producto hasta el periodo indicado, del más reciente al más antiguo.
 * Solo aparecen las fechas en que algo cambió.
 * @returns {{ desde: string, lista: string|null, periodo: string, producto: object, antes: object|null }[]}
 *          lista: null si el cambio no vino de una lista de logística; antes: null en el primer registro
 */
export function historialDeProducto(datos, periodo, codigo) {
  const cambios = [];
  let origen = null;
  const agregar = (desde, lista, idPeriodo, producto) => {
    const antes = cambios.at(-1)?.producto ?? null;
    if (antes && igual(antes, producto)) return;
    cambios.push({ desde, lista, periodo: idPeriodo, producto, antes });
  };
  for (const p of datos.periodos) {
    if (p.desde > periodo.desde) break;
    const producto = productosDelPeriodo(datos, p).find((x) => x.codigo === codigo);
    if (!producto) continue;
    // El origen se hereda de un periodo a otro: solo nombra la lista cuando es una distinta.
    agregar(p.desde, producto.origen && producto.origen !== origen ? producto.origen : null, p.id, producto);
    origen = producto.origen ?? origen;
    for (const v of producto.vigencias ?? []) agregar(v.desde, v.lista || null, p.id, preciosEnFecha(producto, v.desde));
  }
  return cambios.reverse();
}

const nuevoTotal = () => ({ ventas: 0, cantidad: 0, total: 0, comision: 0, sobreprecio: 0, porRevisar: 0 });

/** Ventas de cada producto en el periodo, sin las excluidas. Una nota de crédito resta su cantidad y su monto. */
export function ventasPorProducto(lineas) {
  const m = new Map();
  for (const l of lineas) {
    if (l.estado === ESTADO_LINEA.EXCLUIDA) continue;
    if (!m.has(l.codigoProducto)) m.set(l.codigoProducto, nuevoTotal());
    const t = m.get(l.codigoProducto);
    t.ventas += 1;
    t.cantidad += l.cantidad;
    t.total += l.total;
    t.comision += l.comision;
    t.sobreprecio += l.sobreprecio ?? 0;
    if (l.estado === ESTADO_LINEA.POR_REVISAR) t.porRevisar += 1;
  }
  return m;
}

/**
 * Ventas de un producto en el periodo: primero las que faltan revisar y, entre iguales, la más reciente.
 * minimo y maximo son el precio de venta, sin contar notas de crédito ni obsequios.
 */
export function ventasDeProducto(lineas, codigo) {
  const suyas = lineas.filter((l) => l.codigoProducto === codigo && l.estado !== ESTADO_LINEA.EXCLUIDA)
    .sort((a, b) => (b.estado === ESTADO_LINEA.POR_REVISAR) - (a.estado === ESTADO_LINEA.POR_REVISAR)
      || b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
  const precios = suyas.filter((l) => l.tipoDoc !== 'NC' && l.precioVenta > 0).map((l) => l.precioVenta);
  return {
    lineas: suyas,
    ...(ventasPorProducto(suyas).get(codigo) ?? nuevoTotal()),
    vendedores: new Set(suyas.map((l) => l.codigoVendedor)).size,
    minimo: precios.length ? precios.reduce((a, b) => Math.min(a, b)) : null,
    maximo: precios.length ? precios.reduce((a, b) => Math.max(a, b)) : null,
  };
}

/** Cantidad y monto vendidos de un producto en los periodos anteriores, del más reciente al más antiguo. */
export function ventasAnteriores(datos, periodo, codigo, tope = 3) {
  return datos.periodos.filter((p) => p.desde < periodo.desde).slice(-tope).reverse().map((p) => {
    const ventas = p.lineas.filter((l) => l.codigoProducto === codigo && !estaExcluida(l));
    return {
      periodo: p,
      ventas: ventas.length,
      cantidad: ventas.reduce((a, l) => a + l.cantidad, 0),
      total: ventas.reduce((a, l) => a + (l.total ?? 0), 0),
    };
  });
}
