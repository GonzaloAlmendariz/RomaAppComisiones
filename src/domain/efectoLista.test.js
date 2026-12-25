import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { preciosPorComprobar, ventasQueCambiaLaLista } from './efectoLista.js';
import { aplicarListaPrecios } from './listasPrecios.js';
import { periodoPorId } from './periodo.js';
import { compararEfecto } from './registro.js';
import { configPredeterminada } from './reglas.js';
import { marcarRevisada, reemplazarProductos, revisarPorLista } from '../store/mutators.js';

const ID = '2026-09';
const producto = (codigo, p1, p2, p3, extra) => ({ codigo, descripcion: `PRODUCTO ${codigo}`, precioMinimo: p1, precioTienda: p2, precioBase: p3, comision1: 100, comision2: null, ...extra });
const item = (codigo, p1, p2, p3, comision1 = null) => ({ codigo, descripcion: `PRODUCTO ${codigo}`, p1, p2, p3, comision1, comision2: null, traeComisiones: comision1 !== null });
const linea = (id, codigoProducto, precioVenta, extra) => ({ id, tipoDoc: 'BV', serie: 'B001', numero: id, fecha: '2026-09-10', codigoProducto, descripcion: `PRODUCTO ${codigoProducto}`, cantidad: 1, precioVenta, total: precioVenta, codigoVendedor: '02', nombreVendedor: 'ANA DEMO', estadoSieerp: 'ok', formaPago: '00 CONTADO', ...extra });
const PRODUCTOS = Array.from({ length: 10 }, (_, i) => producto(`P${i}`, 900 + i, 950 + i, 1000 + i));
const datosCon = (lineas) => ({ vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }, { codigo: '05', nombre: 'Luis Demo', estado: 'activo' }], historial: [],
  periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: PRODUCTOS, lineas }] });
const desde = '2026-09-05';
const aplicar = (items, extra) => aplicarListaPrecios(PRODUCTOS, { items }, { origen: 'Lista 9', desde, inicioPeriodo: periodoPorId(ID).desde, ...extra });
const comprobar = (items, lineas = []) => preciosPorComprobar(PRODUCTOS, aplicar(items), lineas, desde);

test('el efecto cuenta las ventas que cambian, sus vendedores y las que ya estaban revisadas', () => {
  let d = datosCon([linea('1', 'P1', 1001), linea('2', 'P1', 1001, { codigoVendedor: '05' }), linea('3', 'P2', 1002), linea('4', 'P1', 1001, { fecha: '2026-09-01' })]);
  d = marcarRevisada(ID, '1')(d);
  const r = aplicar([item('P1', 900, 950, 1001, 40), item('P2', 902, 952, 1002, 100)]);
  const calculo = calcularPeriodo(d, d.periodos[0]);
  const efecto = compararEfecto(d, ID, calculo, reemplazarProductos(ID, r.productos));
  const x = ventasQueCambiaLaLista(calculo, efecto, { desde, codigos: new Set(['P1', 'P2']) });
  assert.equal(x.ventas, 2, 'la del 1 de setiembre es anterior a la lista');
  assert.deepEqual(x.productos.map((p) => [p.codigo, p.ventas, p.antes, p.despues]), [['P1', 2, 200, 80], ['P2', 1, 100, 100]]);
  assert.deepEqual(x.vendedores.map((v) => v.nombre).sort(), ['Ana Demo', 'Luis Demo']);
  assert.deepEqual(x.revisadas.map((l) => l.id), ['1']);

  // Volver a revisarlas las devuelve a Por revisar, y marcarlas otra vez lo resuelve.
  const con = revisarPorLista(ID, new Map([['1', 100]]), { lista: 'Lista 9', desde })(reemplazarProductos(ID, r.productos)(d));
  const estado = (y) => calcularPeriodo(y, y.periodos[0]).lineas[0];
  assert.deepEqual([estado(con).estado, estado(con).observaciones], ['por-revisar', ['PRECIO_POSTERIOR']]);
  assert.equal(estado(marcarRevisada(ID, '1')(con)).observaciones.includes('PRECIO_POSTERIOR'), false);
});

test('una venta que queda bajo el precio mínimo nuevo se cuenta aparte', () => {
  const d = datosCon([linea('1', 'P1', 1001)]);
  const calculo = calcularPeriodo(d, d.periodos[0]);
  const efecto = compararEfecto(d, ID, calculo, reemplazarProductos(ID, aplicar([item('P1', 1100, 1150, 1200, 100)]).productos));
  assert.deepEqual(ventasQueCambiaLaLista(calculo, efecto, { desde, codigos: new Set(['P1']) }).productos.map((p) => [p.bajoMinimo, p.despues]), [[1, 0]]);
});

test('un precio diez veces mayor se comprueba, con lo que se vendió', () => {
  const [p, ...resto] = comprobar([item('P1', 9000, 9500, 10010), item('P2', 902, 952, 1010)], [linea('1', 'P1', 990), linea('2', 'P1', 1001)]);
  assert.equal(resto.length, 0);
  assert.deepEqual([p.codigo, p.motivo, p.campo, p.mayor, p.vendido], ['P1', 'actual', 'precioBase', true, { minimo: 990, maximo: 1001 }]);
});

test('el orden de los precios, el cero y el cambio fuera de lo habitual se comprueban', () => {
  const lista = PRODUCTOS.map((p) => item(p.codigo, p.precioMinimo, p.precioTienda, Math.round(p.precioBase * 1.03)));
  assert.deepEqual(comprobar(lista), [], 'una lista pareja no trae avisos');
  assert.deepEqual(comprobar([item('P1', 1001, 950, 900)]).map((p) => [p.motivo, p.campo]), [['orden', 'precioMinimo']]);
  assert.deepEqual(comprobar([item('P1', 0, 950, 1001)]).map((p) => p.motivo), ['cero']);
  const rara = lista.map((x) => (x.codigo === 'P4' ? { ...x, p3: 1400 } : x));
  assert.deepEqual(comprobar(rara).map((p) => [p.codigo, p.motivo]), [['P4', 'habitual']]);
  const dispersa = lista.map((x, i) => (i % 3 ? x : { ...x, p3: x.p3 + 400 }));
  assert.deepEqual(comprobar(dispersa), [], 'sin un cambio habitual no se compara con él');
});

test('un producto nuevo se compara con lo que se vendió', () => {
  assert.deepEqual(comprobar([item('N1', 9000, 9500, 10000)], [linea('1', 'N1', 1000)]).map((p) => p.motivo), ['vendido']);
  assert.deepEqual(comprobar([item('N1', 900, 950, 1000)], [linea('1', 'N1', 1000)]), []);
});

test('un producto que se deja fuera conserva su precio', () => {
  const r = aplicar([item('P1', 9000, 9500, 10010), item('P2', 902, 952, 1100)], { sinAplicar: new Set(['P1']) });
  assert.deepEqual(r.actualizados, ['P2']);
  assert.equal(r.productos.find((p) => p.codigo === 'P1'), PRODUCTOS[1]);
});
