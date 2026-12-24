import test from 'node:test';
import assert from 'node:assert/strict';
import { accionRecomendada, LISTA_OBS, SUGERENCIA_OBS, TEXTO_OBS } from './observaciones.js';

test('cada observación tiene nombre, ayuda y una sugerencia de qué hacer', () => {
  for (const c of LISTA_OBS) {
    assert.ok(TEXTO_OBS[c]?.nombre, c);
    assert.ok(SUGERENCIA_OBS[c]?.texto, c);
  }
});

test('accionRecomendada prioriza registrar lo que falta antes que corregir', () => {
  assert.equal(accionRecomendada(['SIN_PRECIO_REAL', 'VENDEDOR_DESCONOCIDO']), 'vendedor');
  assert.equal(accionRecomendada(['NOTA_DE_CREDITO']), 'revisada');
  assert.equal(accionRecomendada(['SIN_PRECIO_REAL', 'NOTA_DE_CREDITO']), 'corregir');
  assert.equal(accionRecomendada([]), 'revisada');
});
