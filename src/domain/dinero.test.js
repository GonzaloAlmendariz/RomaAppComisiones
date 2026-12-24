import test from 'node:test';
import assert from 'node:assert/strict';
import { leerMonto, aCentimos, porCantidad, porcentaje, redondear, sumar } from './dinero.js';

test('aCentimos convierte números y textos', () => {
  assert.equal(aCentimos(27.9), 2790);
  assert.equal(aCentimos('41.65'), 4165);
  assert.equal(aCentimos('41,65'), 4165);
  assert.equal(aCentimos(0.1 + 0.2), 30);
  assert.equal(aCentimos(''), null);
  assert.equal(aCentimos('abc'), null);
});

test('redondear aleja los .5 del cero en ambos signos', () => {
  assert.equal(redondear(2.5), 3);
  assert.equal(redondear(-2.5), -3);
  assert.equal(redondear(-2.4), -2);
});

test('porCantidad acepta cantidades con decimales y negativas', () => {
  assert.equal(porCantidad(70, 8.64), 605);
  assert.equal(porCantidad(200, -22), -4400);
});

test('porcentaje y sumar', () => {
  assert.equal(porcentaje(1175001, 50), 587501);
  assert.equal(sumar([100, null, -30]), 70);
});

test('leerMonto entiende cómo escribe la gente los montos', () => {
  assert.equal(leerMonto('40,95'), 4095);
  assert.equal(leerMonto('1 200,50'), 120050);
  assert.equal(leerMonto('1.200,50'), 120050);
  assert.equal(leerMonto('160.000'), 16000000);
  assert.equal(leerMonto('S/ 95 000'), 9500000);
  assert.equal(leerMonto('1200.5'), 120050);
  assert.equal(leerMonto(''), null);
  assert.ok(Number.isNaN(leerMonto('abc')));
});

test('el medio céntimo se redondea hacia arriba aunque la computadora lo guarde por debajo', () => {
  assert.equal(porCantidad(50, 2.01), 101); // 100,5 se guarda como 100,49999999999999
  assert.equal(porCantidad(50, -2.01), -101);
  assert.equal(aCentimos(1.005), 101);
});

test('leerMonto entiende los montos copiados de un Excel con coma de miles', () => {
  assert.equal(leerMonto('170,000.00'), 17000000);
  assert.equal(leerMonto('170,000'), 17000000);
  assert.equal(leerMonto('1,170,000.50'), 117000050);
  assert.equal(leerMonto('0,125'), 13);
  assert.equal(leerMonto('27.9'), 2790);
  assert.ok(Number.isNaN(leerMonto('1,17,0')));
  assert.ok(Number.isNaN(leerMonto('1.2.3')));
});
