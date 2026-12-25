import test from 'node:test';
import assert from 'node:assert/strict';
import { carpetaDePeriodo, limpiarNombre, nombreLibre } from './archivos.js';
import { periodoPorId } from './periodo.js';

test('la carpeta de un periodo empieza con su año y su mes', () => {
  assert.equal(carpetaDePeriodo(periodoPorId('2026-09')), '2026-09 del 22 de agosto al 21 de setiembre');
  assert.equal(carpetaDePeriodo(periodoPorId('2027-01')), '2027-01 del 22 de diciembre al 21 de enero');
});

test('un nombre ocupado recibe un número antes de la extensión', () => {
  assert.equal(nombreLibre('Reporte 2026.09.pdf', []), 'Reporte 2026.09.pdf');
  assert.equal(nombreLibre('Reporte.pdf', ['reporte.PDF', 'Reporte (2).pdf']), 'Reporte (3).pdf');
  assert.equal(nombreLibre('Reporte', ['Reporte']), 'Reporte (2)');
});

test('un nombre no lleva signos que Windows rechaza', () => {
  assert.equal(limpiarNombre(' Ventas: enero/febrero?.xlsx '), 'Ventas enero febrero .xlsx');
});
