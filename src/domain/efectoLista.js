// Lo que conviene ver de una lista de precios antes de aplicarla: qué ventas ya cargadas cambian de comisión y
// qué precios se alejan de lo conocido. Funciones puras: nada de esto cambia los datos.

import { productosSinRegistrar } from './analisis.js';
import { preciosEnFecha } from './listasPrecios.js';
import { OBS } from './observaciones.js';
import { vecesInusual } from './registro.js';
import { sinCeros } from './sieerp.js';

const tieneValor = (v) => v !== null && v !== undefined;

/**
 * Ventas cargadas que cambian de comisión, por producto. Primero lo que más mueve el pago.
 * @param calculo cálculo vigente del periodo
 * @param efecto  compararEfecto con la lista aplicada
 * @param desde   fecha desde la que rige la lista
 * @returns {{ productos: { codigo, descripcion, ventas, antes, despues, bajoMinimo }[], ventas: number, vendedores: { codigo, nombre, antes, despues }[], vuelven: object[], conservan: object[] }}
 *   ventas      de los productos de la lista que cambian de comisión, sin las de otros productos
 *   bajoMinimo  ventas del producto que quedan por debajo del precio mínimo y antes no lo estaban
 *   vendedores  a los que les cambia el total a pagar
 *   vuelven     ventas ya resueltas que pasan a Por revisar, porque cambió lo que se tuvo a la vista
 *   conservan   ventas revisadas que cambian de comisión y siguen revisadas: se marcaron antes de guardar lo que se vio
 */
export function ventasQueCambiaLaLista(calculo, efecto, { desde, codigos }) {
  const productos = new Map();
  const vuelven = [];
  const conservan = [];
  let ventas = 0;
  for (const a of calculo.lineas) {
    const d = efecto.lineas.get(a.id);
    if (!d || a.excluida) continue;
    const cambia = a.comision !== d.comision;
    if (a.estado !== 'por-revisar' && d.observaciones.includes(OBS.CAMBIO_TRAS_REVISION)) vuelven.push(a);
    else if (cambia && a.revisada && d.estado !== 'por-revisar') conservan.push(a);
    if (a.fecha < desde || !codigos.has(a.codigoProducto)) continue;
    if (cambia) ventas += 1;
    const p = productos.get(a.codigoProducto) ?? { codigo: a.codigoProducto, descripcion: a.descripcion, ventas: 0, antes: 0, despues: 0, bajoMinimo: 0 };
    p.ventas += 1;
    p.antes += a.comision;
    p.despues += d.comision;
    if (d.escalon === 'BAJO_P1' && a.escalon !== 'BAJO_P1') p.bajoMinimo += 1;
    productos.set(a.codigoProducto, p);
  }
  const mueve = (p) => Math.abs(p.despues - p.antes);
  const nombres = new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, l.vendedor.nombre]));
  return {
    productos: [...productos.values()].sort((a, b) => mueve(b) - mueve(a) || b.ventas - a.ventas || a.descripcion.localeCompare(b.descripcion, 'es')),
    ventas,
    vendedores: [...efecto.vendedores].filter(([, v]) => v.antes !== v.despues).map(([codigo, v]) => ({ codigo, nombre: nombres.get(codigo) ?? codigo, ...v })),
    vuelven,
    conservan,
  };
}

const PRECIOS = [['precioBase', 'precio público'], ['precioTienda', 'precio de tienda'], ['precioMinimo', 'precio mínimo']];
/** Diferencia con el cambio habitual de la lista a partir de la cual un precio se comprueba. */
const LEJOS_DE_LO_HABITUAL = 0.15;
/** Con menos productos no se sabe cuál es el cambio habitual, y si tantos se alejan no hay uno. */
const PRODUCTOS_PARA_COMPARAR = 8;
const PARTE_DISPERSA = 0.2;

const mediana = (xs) => {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/**
 * Precios de una lista que conviene comprobar antes de aplicarla. Cuatro referencias: el precio registrado, el orden
 * entre mínimo, tienda y público, el cambio habitual de la misma lista y los precios a los que se vendió.
 * @param productos los registrados
 * @param resultado lo que devuelve aplicarListaPrecios
 * @param lineas    ventas del periodo
 * @returns [{ codigo, descripcion, campo, precio, motivo: 'orden' | 'cero' | 'actual' | 'habitual' | 'vendido', referencia, veces, mayor, vendido: { minimo, maximo } | null }]
 *   una por producto, primero la que más se aleja
 */
export function preciosPorComprobar(productos, resultado, lineas, desde) {
  const registrados = new Map(productos.map((p) => [p.codigo, p]));
  const enLista = new Set([...resultado.actualizados, ...resultado.nuevos]);
  const items = resultado.productos.filter((p) => enLista.has(p.codigo)).map((p) => ({ nuevo: preciosEnFecha(p, desde), actual: registrados.has(p.codigo) ? preciosEnFecha(registrados.get(p.codigo), desde) : null }));

  const vendidos = new Map();
  for (const l of lineas) {
    if (!enLista.has(l.codigoProducto) || !(l.precioVenta > 0) || l.excluida) continue;
    const v = vendidos.get(l.codigoProducto) ?? [];
    v.push(l.precioVenta);
    vendidos.set(l.codigoProducto, v);
  }

  const cambio = ({ nuevo, actual }) => (nuevo.precioBase > 0 && actual?.precioBase > 0 ? nuevo.precioBase / actual.precioBase : null);
  const cambios = items.map(cambio).filter(tieneValor);
  const habitual = cambios.length >= PRODUCTOS_PARA_COMPARAR ? mediana(cambios) : null;
  const seAleja = (c) => Math.abs(c / habitual - 1) > LEJOS_DE_LO_HABITUAL;
  const hayHabitual = habitual !== null && cambios.filter(seAleja).length <= cambios.length * PARTE_DISPERSA;

  const revisar = (item) => {
    const { nuevo, actual } = item;
    const con = (campo, resto) => ({ campo, precio: nuevo[campo], ...resto });
    const cero = PRECIOS.find(([c]) => tieneValor(nuevo[c]) && nuevo[c] <= 0);
    if (cero) return con(cero[0], { motivo: 'cero', peso: Infinity });
    // Se compara primero el precio que más se aleja del registrado.
    const lejos = PRECIOS.map(([c]) => [c, vecesInusual(nuevo[c], actual?.[c])]).filter(([, v]) => v).sort(([, a], [, b]) => b.veces - a.veces)[0];
    if (lejos) return con(lejos[0], { motivo: 'actual', referencia: actual[lejos[0]], ...lejos[1], peso: lejos[1].veces * 10 });
    const orden = [['precioMinimo', 'precioTienda'], ['precioTienda', 'precioBase'], ['precioMinimo', 'precioBase']].find(([a, b]) => tieneValor(nuevo[a]) && tieneValor(nuevo[b]) && nuevo[a] > nuevo[b]);
    if (orden) return con(orden[0], { motivo: 'orden', contra: orden[1], referencia: nuevo[orden[1]], peso: 9 });
    const ventas = vendidos.get(nuevo.codigo);
    const vendido = !actual?.precioBase && ventas && vecesInusual(nuevo.precioBase, mediana(ventas));
    if (vendido) return con('precioBase', { motivo: 'vendido', referencia: Math.round(mediana(ventas)), ...vendido, peso: vendido.veces * 10 });
    const c = cambio(item);
    if (hayHabitual && c !== null && seAleja(c)) return con('precioBase', { motivo: 'habitual', referencia: actual.precioBase, variacion: c - 1, habitual: habitual - 1, peso: Math.abs(c / habitual - 1) });
    return null;
  };

  return items.map((item) => {
    const aviso = revisar(item);
    if (!aviso) return null;
    const ventas = vendidos.get(item.nuevo.codigo);
    return { codigo: item.nuevo.codigo, descripcion: item.nuevo.descripcion, ...aviso, vendido: ventas ? { minimo: Math.min(...ventas), maximo: Math.max(...ventas) } : null };
  }).filter(Boolean).sort((a, b) => b.peso - a.peso);
}

export const nombrePrecio = (campo) => PRECIOS.find(([c]) => c === campo)?.[1] ?? campo;

export const AUSENTE = { REPETIDO: 'repetido', ERROR: 'error', SIN_CODIGO: 'sin-codigo', PROMOCION: 'promocion', FUERA: 'fuera' };

const palabras = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ');

/**
 * Productos vendidos en el periodo que siguen sin precio después de aplicar la lista, con el motivo.
 * @param lineas    ventas del periodo
 * @param lista     lo que devuelve leerHojasDePrecios
 * @param resultado lo que devuelve aplicarListaPrecios
 * @returns {{ codigo, descripcion, ventas, motivo: string, fila?: number, mensaje?: string }[]}
 */
export function vendidosSinLista(lineas, lista, resultado) {
  const es = (codigo) => (it) => Boolean(it.codigo) && sinCeros(it.codigo) === sinCeros(codigo);
  return productosSinRegistrar(lineas, resultado.productos).map((p) => {
    const mismo = es(p.codigo);
    const con = (motivo, it, mas) => it && { ...p, motivo, fila: it.fila, ...mas };
    const error = lista.errores?.find(mismo);
    return con(AUSENTE.REPETIDO, lista.repetidos?.flat().find(mismo))
      ?? con(AUSENTE.ERROR, error, { mensaje: error?.mensaje })
      ?? con(AUSENTE.SIN_CODIGO, resultado.sinEmparejar.find((it) => palabras(it.descripcion) === palabras(p.descripcion)))
      ?? con(AUSENTE.PROMOCION, lista.promociones?.flatMap((x) => x.filas).find(mismo))
      ?? { ...p, motivo: AUSENTE.FUERA };
  });
}
