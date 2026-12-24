import test from 'node:test';
import assert from 'node:assert/strict';
import { cuotaDelVendedor, cuotaProporcional, diasDelPeriodo, diasSegunFechas } from './cuotas.js';
import { calcularLiquidacion, calcularPeriodo } from './calculo.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';
import { fijarAjusteCuota } from '../store/mutators.js';

const periodo = (extra = {}) => ({
  ...periodoPorId('2026-01'), // 22 dic 2025 al 21 ene 2026: 31 días
  config: { ...configPredeterminada(), cuotas: { '01': [10000000, 12000000] } },
  lineas: [],
  ...extra,
});

test('días del periodo: 31 o 30 según el mes', () => {
  assert.equal(diasDelPeriodo(periodoPorId('2026-01')), 31);
  assert.equal(diasDelPeriodo(periodoPorId('2026-10')), 30); // 22 set al 21 oct
});

test('cuota proporcional: 100 000 / 31 × 20', () => {
  assert.equal(cuotaProporcional(10000000, 20, 31), 6451613);
  assert.equal(cuotaProporcional(10000000, 31, 31), 10000000);
  assert.equal(cuotaProporcional(10000000, 0, 31), 0);
});

test('días según fechas de ingreso y salida', () => {
  const p = periodoPorId('2026-01');
  assert.equal(diasSegunFechas({}, p), 31);
  assert.equal(diasSegunFechas({ fechaIngreso: '2026-01-12' }, p), 10);
  assert.equal(diasSegunFechas({ fechaSalida: '2025-12-31' }, p), 10);
  assert.equal(diasSegunFechas({ fechaSalida: '2025-11-30' }, p), 0);
});

test('los días indicados a mano (vacaciones) mandan sobre las fechas', () => {
  const c = cuotaDelVendedor(periodo({ ajustesCuota: { '01': { dias: 20, motivoDias: 'Vacaciones' } } }), '01', { codigo: '01' });
  assert.deepEqual(c.cuotas, [6451613, 7741935]);
  assert.deepEqual(c.completas, [10000000, 12000000]);
  assert.equal(c.proporcional, true);
  assert.equal(c.motivoDias, 'Vacaciones');
});

test('nivel concedido: cuenta el mayor entre alcanzado y concedido', () => {
  const lineas = [{ estado: 'calculada', total: 9800000, comision: 0, sobreprecio: 0 }];
  const sin = calcularLiquidacion({ lineas, conceptos: [], cuotas: [10000000, 12000000] });
  assert.equal(sin.nivelCuota, 0);
  const con = calcularLiquidacion({ lineas, conceptos: [], cuotas: [10000000, 12000000], cuota: { nivelConcedido: 1 } });
  assert.equal(con.nivelAlcanzado, 0);
  assert.equal(con.nivelCuota, 1);
});

test('calcularPeriodo usa la cuota proporcional y el nivel concedido', () => {
  const p = periodo({
    lineas: [{ id: 'a', codigoVendedor: '01', codigoProducto: 'X', fecha: '2026-01-05', tipoDoc: 'BV', cantidad: 1, precioVenta: 7000000, total: 7000000 }],
    ajustesCuota: { '01': { dias: 20, nivel: 2, motivoNivel: 'Se acercó' } },
  });
  const { liquidaciones: [l] } = calcularPeriodo({ vendedores: [{ codigo: '01', nombre: 'A' }], productos: [] }, p);
  assert.equal(l.nivelAlcanzado, 1); // 70 000 supera 64 516,13
  assert.equal(l.nivelCuota, 2);
  assert.equal(l.cuota.motivoNivel, 'Se acercó');
});

test('fijarAjusteCuota agrega, combina y quita', () => {
  let d = { periodos: [periodo({ id: 'P' })] };
  d = fijarAjusteCuota('P', '01', { dias: 20 })(d);
  d = fijarAjusteCuota('P', '01', { nivel: 1, motivoNivel: 'x' })(d);
  assert.deepEqual(d.periodos[0].ajustesCuota['01'], { dias: 20, nivel: 1, motivoNivel: 'x' });
  d = fijarAjusteCuota('P', '01', { dias: null, nivel: null, motivoNivel: null })(d);
  assert.deepEqual(d.periodos[0].ajustesCuota, {});
});
