import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarioDeListas, cambiosDeLista } from './calendarioListas.js';
import { periodoPorId } from './periodo.js';

const v = (nombre, desde, hasta = null) => ({ nombre, desde, hasta, codigos: new Set(), entran: [], salen: [] });
const A = { id: 'a', nombre: 'Liquidación 1', versiones: [v('Lista 1', '2026-05-10', '2026-07-31'), v('Lista 2', '2026-08-01', '2026-09-14'), v('Lista 3', '2026-09-15')] };
const B = { id: 'b', nombre: 'General 1', versiones: [v('Lista 9', '2026-01-05', '2026-03-31'), v('Lista 10', '2026-04-01')] };

test('el calendario reparte los días entre las versiones de cada lista', () => {
  const c = calendarioDeListas([A, B], periodoPorId('2026-09'), 3);
  assert.deepEqual([c.desde, c.hasta, c.meses.map((m) => m.id)], ['2026-07-01', '2026-09-30', ['2026-07', '2026-08', '2026-09']]);
  assert.deepEqual(c.filas.map((f) => f.tramos.map((t) => [t.version.nombre, Math.round(t.inicio * 92), Math.round(t.ancho * 92), t.empieza, t.sigue])), [
    [['Lista 1', 0, 31, false, false], ['Lista 2', 31, 45, true, false], ['Lista 3', 76, 16, true, true]],
    [['Lista 10', 0, 92, false, true]],
  ]);
});

test('una versión posterior al periodo alarga el calendario y los cambios van del más reciente al más antiguo', () => {
  const D = { ...B, versiones: [...B.versiones, v('Lista 11', '2026-10-02')] };
  const c = calendarioDeListas([A, D], periodoPorId('2026-09'), 3);
  assert.deepEqual([c.desde, c.hasta], ['2026-08-01', '2026-10-31']);
  assert.deepEqual(cambiosDeLista([A, D], c).map((x) => [x.version.nombre, x.anterior?.nombre]), [['Lista 11', 'Lista 10'], ['Lista 3', 'Lista 2'], ['Lista 2', 'Lista 1']]);
});

test('dos versiones del mismo día muestran la última en el calendario', () => {
  const D = { id: 'd', nombre: 'D', versiones: [v('Lista 1', '2026-09-01'), v('Lista 2', '2026-09-01')] };
  assert.deepEqual(calendarioDeListas([D], periodoPorId('2026-09'), 1).filas[0].tramos.map((t) => t.version.nombre), ['Lista 2']);
});
