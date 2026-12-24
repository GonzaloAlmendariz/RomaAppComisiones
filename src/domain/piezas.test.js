import test from 'node:test';
import assert from 'node:assert/strict';
import { marcasDeEje, repartirPiezas, valorDePieza } from './piezas.js';

test('una pieza vale una unidad mientras quepan todas', () => {
  assert.equal(valorDePieza(59, 100), 1);
  assert.equal(valorDePieza(0, 100), 1);
});
test('el valor de la pieza es redondo y respeta el tope', () => {
  assert.equal(valorDePieza(430, 100), 5);
  assert.equal(valorDePieza(43118, 100), 500);
  assert.equal(valorDePieza(100000, 100), 1000);
});
test('las marcas del eje van a pasos iguales y redondos', () => {
  assert.deepEqual(marcasDeEje(205000), [0, 50000, 100000, 150000, 200000]);
  assert.deepEqual(marcasDeEje(35000, { cubrir: true }), [0, 10000, 20000, 30000, 40000]);
  assert.deepEqual(marcasDeEje(40000, { cubrir: true }), [0, 10000, 20000, 30000, 40000]);
  assert.deepEqual(marcasDeEje(0, { cubrir: true }), [0, 1]);
});
test('el reparto suma el total y ningún grupo con valor desaparece', () => {
  assert.deepEqual(repartirPiezas([0, 59], 1), [0, 59]);
  const r = repartirPiezas([428, 1, 1], 5);
  assert.equal(r.reduce((a, b) => a + b), 86);
  assert.ok(r[1] >= 1 && r[2] >= 1);
});
