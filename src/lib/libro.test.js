import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { leerForma } from './libro.js';

test('encuentra las filas y hojas ocultas y las celdas combinadas, en el orden del libro', async () => {
  const libro = new ExcelJS.Workbook();
  const una = libro.addWorksheet('Ana');
  for (let i = 1; i <= 5; i += 1) una.addRow([`dato ${i}`]);
  una.getRow(3).hidden = true;
  una.getRow(5).hidden = true;
  una.mergeCells('A1:A2');
  libro.addWorksheet('Luz', { state: 'hidden' }).addRow(['dato']);
  libro.addWorksheet('Sin datos');
  const r = leerForma(new Uint8Array(await libro.xlsx.writeBuffer()));
  assert.deepEqual(r.map((h) => [h.oculta, [...h.filasOcultas], h.combinadas]), [[false, [3, 5], ['A1:A2']], [true, [], []], [false, [], []]]);
});

test('si el archivo no se puede abrir, no se afirma nada', () => {
  assert.deepEqual(leerForma(new Uint8Array([1, 2, 3])), []);
});
