import test from 'node:test';
import assert from 'node:assert/strict';
import { partirEnLineas } from './texto.js';

test('partirEnLineas no corta palabras y respeta el ancho', () => {
  assert.deepEqual(partirEnLineas('VENDEDOR NO REGISTRADO', 100, 13), ['VENDEDOR NO', 'REGISTRADO']);
  assert.deepEqual(partirEnLineas('Ana Torres', 200, 13), ['Ana Torres']);
  assert.deepEqual(partirEnLineas('', 100, 13), []);
});

test('partirEnLineas cuenta las mayúsculas como más anchas', () => {
  // A 13 px en 168 px de eje: el nombre en mayúsculas no cabe en una línea; el mismo en minúsculas sí.
  assert.deepEqual(partirEnLineas('VENDEDOR NO REGISTRADO', 168, 13), ['VENDEDOR NO', 'REGISTRADO']);
  assert.deepEqual(partirEnLineas('María Quispe León', 168, 13), ['María Quispe León']);
});
