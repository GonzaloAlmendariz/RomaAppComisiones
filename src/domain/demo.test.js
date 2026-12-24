import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { datosDemo, datosDemoPorPartes } from './demo.js';

test('los datos de demostración son deterministas y calculables', () => {
  const a = datosDemo();
  assert.deepEqual(a, datosDemo());
  const p = a.periodos.at(-1);
  const r = calcularPeriodo(a, p);
  assert.ok(r.lineas.length > 100);
  const porRevisar = r.lineas.filter((l) => l.estado === 'por-revisar').length;
  assert.ok(porRevisar > 0 && porRevisar < r.lineas.length / 2, `por revisar: ${porRevisar}`);
  assert.ok(r.liquidaciones.some((l) => l.vendedor.desconocido));
});

test('el volumen real genera miles de ventas por periodo', () => {
  const d = datosDemo('2026-09', { volumen: 'real' });
  const n = d.periodos.at(-1).lineas.length;
  assert.ok(n > 3000 && n < 6000, `ventas: ${n}`);
});

test('datosDemoPorPartes arma exactamente los mismos datos que datosDemo', async () => {
  assert.deepEqual(await datosDemoPorPartes(), datosDemo());
  assert.deepEqual(await datosDemoPorPartes('2026-09', { volumen: 'real' }), datosDemo('2026-09', { volumen: 'real' }));
});
