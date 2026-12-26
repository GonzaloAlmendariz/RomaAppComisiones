import test from 'node:test';
import assert from 'node:assert/strict';
import { completarLista, leerListaInicial, precioSinRecargo } from './listaInicial.js';

const ENC = ['Tdoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Unidad', 'FPago', 'Linea', 'Marca', 'Est', 'PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];
const v = (x = {}) => {
  const f = { Tdoc: 'BV', Fecha: new Date(Date.UTC(2026, 7, 1)), Codigo: 'A', 'Descripcion del Articulo': 'PISO A', Unidad: 'MTK', FPago: 'D DEPOSITO', Linea: '01 Ceramica', Marca: 'DEMO', Est: 'ok', PV: 20, ...x };
  return ENC.map((c) => f[c] ?? null);
};
const pie = (nivel) => [null, null, 'TOTAL', null, `CUOTA ${nivel}`];
const hoja = (...filas) => ({ data: [[null], ENC, ...filas] });
const uno = (hojas, codigo = 'A') => leerListaInicial(hojas).productos.find((p) => p.codigo === codigo);
const veces = (n, x) => Array.from({ length: n }, () => v(x));

test('quita el recargo de tarjeta y Cálidda, de 1,05 o de 1,08', () => {
  assert.equal(precioSinRecargo(20, 'D DEPOSITO'), 2000);
  assert.equal(precioSinRecargo(40.95, 'T TARJETA'), 3900);
  assert.equal(precioSinRecargo(42.12, 'CC CALIDDA'), 3900);
});

test('la comisión de cada nivel sale del bloque en que se pagó, en cualquiera de las dos columnas', () => {
  const p = uno([hoja(...veces(3, { C1: 1 }), pie(1), ENC, ...veces(3, { C1: 2.5 }), pie(2)), hoja(...veces(3, { C2: 2.5 }), pie(2))]);
  assert.deepEqual([p.precioBase, p.comision1, p.comision2, p.sinComision, p.porConfirmar], [2000, 100, 250, false, undefined]);
});

test('no usa ventas PR, notas de crédito ni bloques sin nivel para la comisión', () => {
  const p = uno([hoja(...veces(3, { C1: 1 }), v({ C1: 9, OBS: 'PR' }), v({ Tdoc: 'NC', C1: 9 }), pie(1), ENC, ...veces(9, { C1: 7 }), pie('XX'))]);
  assert.equal(p.comision1, 100);
  assert.equal(p.comision2, null);
});

test('un producto que se pagó en cero no paga comisión', () => {
  const p = uno([hoja(...veces(4), pie(1))]);
  assert.equal(p.sinComision, true);
});

test('vale el último periodo, y con pocas ventas queda por confirmar', () => {
  const setiembre = new Date(Date.UTC(2026, 8, 1));
  assert.equal(uno([hoja(...veces(5), ...veces(3, { Fecha: setiembre, PV: 22 }), pie(1))]).precioBase, 2200);
  const poco = uno([hoja(v({ C1: 1 }), pie(1))]);
  assert.equal(poco.porConfirmar, true);
  assert.equal(poco.ventasDeBase, 1);
});

test('si solo se vendió con el nivel 2, falta confirmar la Comisión 1', () => {
  const p = uno([hoja(...veces(5, { C2: 2 }), pie(2))]);
  assert.deepEqual([p.comision1, p.comision2, p.porConfirmar], [null, 200, true]);
});

test('lee las hojas sin encabezado en las columnas de trabajo y rechaza otros archivos', () => {
  assert.equal(uno([{ data: [ENC.slice(0, 9), ...veces(3, { C1: 1 }), pie(1)] }]).comision1, 100);
  assert.match(leerListaInicial([{ data: [['a']] }]).error, /no es el Excel de comisiones ni una lista de precios/);
});

test('completar agrega y llena lo vacío, sin reemplazar lo que ya está', () => {
  const ini = leerListaInicial([hoja(...veces(3, { C1: 1 }), ...veces(3, { Codigo: 'B', C1: 2 }), ...veces(3, { Codigo: 'C', C1: 3 }), pie(1))]).productos;
  const r = completarLista([
    { codigo: 'A', precioBase: 1500, comision1: null, comision2: 90, sinComision: false },
    { codigo: 'B', precioBase: null, comision1: null, comision2: null, sinComision: false },
  ], ini);
  assert.deepEqual([r.nuevos.length, r.completados, r.sinCambio], [1, 1, 1]);
  assert.deepEqual([r.productos[0].precioBase, r.productos[0].comision1], [1500, null]);
  assert.deepEqual([r.productos[1].precioBase, r.productos[1].comision1], [2000, 200]);
});

test('un anticipo no entra a la lista de precios', () => {
  const { productos } = leerListaInicial([hoja(...veces(3, { C1: 1 }), ...veces(3, { Codigo: 'ANTICIPO', PV: 4000 }), pie(1))]);
  assert.deepEqual(productos.map((p) => p.codigo), ['A']);
});

test('un periodo pasado no toma precios de ventas posteriores a su último día', () => {
  const setiembre = new Date(Date.UTC(2026, 8, 1));
  const hojas = [hoja(...veces(5, { C1: 1 }), pie(1), ENC, ...veces(5, { Fecha: setiembre, PV: 22, C1: 3 }), ...veces(3, { Fecha: setiembre, Codigo: 'NUEVO' }), pie(1))];
  const agosto = leerListaInicial(hojas, { hasta: '2026-08-21' });
  assert.deepEqual(agosto.productos.map((p) => [p.codigo, p.precioBase, p.comision1]), [['A', 2000, 100]]);
  assert.deepEqual([agosto.ventas, agosto.hasta], [5, '2026-08-01']);
  assert.equal(leerListaInicial(hojas, { hasta: '2026-09-21' }).productos.find((p) => p.codigo === 'A').precioBase, 2200);
  assert.match(leerListaInicial(hojas, { hasta: '2026-07-21' }).error, /posteriores a este periodo/);
});
