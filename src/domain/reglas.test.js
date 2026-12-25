import test from 'node:test';
import assert from 'node:assert/strict';
import { migrarDatos } from './listasPrecios.js';
import { CONCEPTOS_PREDETERMINADOS, configPredeterminada, migrarReglas } from './reglas.js';

// Configuración como se guardaba antes de las respuestas del cuestionario.
const anterior = () => ({
  factorPrecioReal: 1.08, formasConRecargo: ['T', 'CC'], comisionSegun: 'nivel', precioBaseDe: 'p3', porConfirmar: false,
  observacionesIgnoradas: ['PRECIO_CERO'], cuotas: { '01': [1000, 2000] },
  conceptos: [
    { codigo: 'COMISIONES', nombre: 'Comisiones', tipo: 'comisiones' },
    { codigo: 'PROVISION_DEPOSITO', nombre: 'Provisión de depósito', tipo: 'monto', signo: -1 },
    { codigo: 'CUOTA_CELIMA', nombre: 'Cuota Celima', tipo: 'monto', signo: 1 },
    { codigo: 'SUBTOTAL', nombre: 'Subtotal', tipo: 'subtotal' },
    { codigo: 'RETENCION', nombre: 'Retención', tipo: 'porcentaje', porcentaje: 40, signo: -1 },
    { codigo: 'TOTAL_A_PAGAR', nombre: 'Total a pagar', tipo: 'total' },
  ],
});

test('migrarReglas pasa a las reglas del cuestionario sin perder cuotas, retención ni recargo', () => {
  const c = migrarReglas(anterior());
  assert.deepEqual(Object.keys(c).sort(), Object.keys(configPredeterminada()).sort());
  assert.deepEqual(c.recargos.map((r) => [r.formaPago, r.porcentaje]), [['T', 8], ['CC', 8]]);
  assert.deepEqual(c.conceptos.map((x) => x.codigo), CONCEPTOS_PREDETERMINADOS.map((x) => x.codigo));
  assert.equal(c.conceptos.find((x) => x.codigo === 'RETENCION').porcentaje, 40);
  assert.deepEqual([c.cuotas, c.observacionesIgnoradas], [{ '01': [1000, 2000] }, ['PRECIO_CERO']]);
  assert.equal(c.porConfirmar, true, 'el cálculo cambió: hay que volver a confirmarlo');
  assert.equal(migrarReglas(c), c);
});

test('migrarReglas conserva la Cuota Celima solo si el periodo la usó', () => {
  const codigos = (montos) => migrarReglas(anterior(), montos).conceptos.map((c) => c.codigo);
  assert.ok(!codigos({ '01': { CUOTA_CELIMA: 0 } }).includes('CUOTA_CELIMA'));
  assert.deepEqual(codigos({ '01': { CUOTA_CELIMA: 5000 } }).slice(0, 5), ['COMISIONES', 'PROVISION_DEPOSITO', 'CORRECCION_ANTERIOR', 'CUOTA_CELIMA', 'SUBTOTAL']);
});

test('los datos guardados se actualizan una vez y queda en el historial', () => {
  const v2 = { version: 2, periodos: [{ id: '2026-09', config: anterior(), productos: [], montos: {} }], historial: [] };
  const v3 = migrarDatos(v2);
  assert.ok(v3.periodos[0].config.recargos);
  assert.deepEqual(v3.historial.map((h) => h.accion), ['actualizar-reglas']);
  assert.equal(migrarDatos(v3), v3);
});
