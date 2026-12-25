import test from 'node:test';
import assert from 'node:assert/strict';
import { diasEntre, fechaObjetivoCierre, hoyIso, desplazarPeriodo, fechaEnPeriodo, lineasPeriodo, nombrePeriodo, periodoDeFecha, periodoPorId } from './periodo.js';

test('periodoPorId cruza el cambio de año', () => {
  assert.deepEqual(periodoPorId('2026-01'), { id: '2026-01', desde: '2025-12-22', hasta: '2026-01-21' });
  assert.deepEqual(periodoPorId('2026-09'), { id: '2026-09', desde: '2026-08-22', hasta: '2026-09-21' });
});

test('periodoDeFecha respeta el corte del día 22', () => {
  assert.equal(periodoDeFecha('2025-12-22').id, '2026-01');
  assert.equal(periodoDeFecha('2026-01-21').id, '2026-01');
  assert.equal(periodoDeFecha('2026-01-22').id, '2026-02');
  assert.equal(periodoDeFecha('2026-12-25').id, '2027-01');
});

test('fechaEnPeriodo incluye ambos extremos', () => {
  const p = periodoPorId('2026-02');
  assert.ok(fechaEnPeriodo('2026-01-22', p));
  assert.ok(fechaEnPeriodo('2026-02-21', p));
  assert.ok(!fechaEnPeriodo('2026-02-22', p));
});

test('nombrePeriodo muestra el año solo cuando hace falta', () => {
  assert.equal(nombrePeriodo(periodoPorId('2026-09'), 2026), 'Del 22 de agosto al 21 de setiembre');
  assert.equal(nombrePeriodo(periodoPorId('2026-01'), 2026), 'Del 22 de diciembre de 2025 al 21 de enero de 2026');
});

test('lineasPeriodo abrevia el mes cuando lleva el año', () => {
  assert.deepEqual(lineasPeriodo(periodoPorId('2026-09'), 2026), ['Del 22 de agosto', 'al 21 de setiembre']);
  assert.deepEqual(lineasPeriodo(periodoPorId('2027-01'), 2026), ['Del 22 dic 2026', 'al 21 ene 2027']);
  assert.deepEqual(lineasPeriodo(periodoPorId('2025-09'), 2026), ['Del 22 ago 2025', 'al 21 set 2025']);
});

test('desplazarPeriodo', () => {
  assert.equal(desplazarPeriodo('2026-01', -1), '2025-12');
  assert.equal(desplazarPeriodo('2025-12', 1), '2026-01');
});

test('fechaObjetivoCierre es el 25 del mes siguiente al fin del periodo', () => {
  assert.equal(fechaObjetivoCierre(periodoPorId('2026-09')), '2026-10-25');
  assert.equal(fechaObjetivoCierre(periodoPorId('2026-12')), '2027-01-25');
});

test('diasEntre y hoyIso', () => {
  assert.equal(diasEntre('2026-09-28', '2026-10-25'), 27);
  assert.equal(diasEntre('2026-10-25', '2026-09-28'), -27);
  assert.equal(hoyIso(new Date(2026, 8, 5)), '2026-09-05');
});
