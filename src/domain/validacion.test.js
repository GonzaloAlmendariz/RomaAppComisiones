import test from 'node:test';
import assert from 'node:assert/strict';
import { leerDecimal, validarProducto, validarReglas, validarVendedor } from './validacion.js';

const existentes = [{ codigo: '01', nombre: 'Ana' }, { codigo: '02', nombre: 'Luis' }];
const base = { codigo: '10', nombre: 'Marta Rojas', estado: 'activo', cuota1: 8500000, cuota2: 11000000 };

test('validarVendedor acepta un vendedor correcto', () => {
  assert.deepEqual(validarVendedor(base, existentes), {});
});

test('validarVendedor: código obligatorio, único y simple', () => {
  assert.ok(validarVendedor({ ...base, codigo: '' }, existentes).codigo);
  assert.match(validarVendedor({ ...base, codigo: '01' }, existentes).codigo, /ya está asignado a otro/);
  assert.deepEqual(validarVendedor({ ...base, codigo: '01' }, existentes, '01'), {});
  assert.ok(validarVendedor({ ...base, codigo: '0 1' }, existentes).codigo);
});

test('validarVendedor: cuotas coherentes', () => {
  assert.match(validarVendedor({ ...base, cuota2: 8000000 }, existentes).cuota2, /mayor que el nivel 1/);
  assert.match(validarVendedor({ ...base, cuota1: null }, existentes).cuota1, /nivel 1/);
  assert.ok(validarVendedor({ ...base, cuota1: NaN }, existentes).cuota1);
  assert.deepEqual(validarVendedor({ ...base, cuota1: null, cuota2: null }, existentes), {});
});

test('validarVendedor: retirado necesita fecha de salida posterior al ingreso', () => {
  assert.ok(validarVendedor({ ...base, estado: 'retirado' }, existentes).fechaSalida);
  assert.match(validarVendedor({ ...base, estado: 'retirado', fechaIngreso: '2026-05-01', fechaSalida: '2026-04-01' }, existentes).fechaSalida, /antes del ingreso/);
  assert.deepEqual(validarVendedor({ ...base, estado: 'retirado', fechaSalida: '2026-09-01' }, existentes), {});
});

test('validarProducto', () => {
  const p = { codigo: '9100001', descripcion: 'PORCELANATO', precioBase: 3900, precioMinimo: null, comision1: null, comision2: 200 };
  assert.deepEqual(validarProducto(p, []), {});
  assert.ok(validarProducto({ ...p, descripcion: ' ' }, []).descripcion);
  assert.ok(validarProducto({ ...p, precioBase: NaN }, []).precioBase);
  assert.ok(validarProducto({ ...p, comision2: -1 }, []).comision2);
  assert.ok(validarProducto(p, [{ codigo: '9100001' }]).codigo);
});

test('validarReglas y leerDecimal', () => {
  assert.deepEqual(validarReglas({ recargos: [{ formaPago: 'T', porcentaje: 5 }], retencion: 50 }), {});
  assert.ok(validarReglas({ recargos: [{ formaPago: 'T', porcentaje: -1 }], retencion: 50 })['recargo-T']);
  assert.ok(validarReglas({ recargos: [], retencion: 120 }).retencion);
  assert.equal(leerDecimal('1,05'), 1.05);
  assert.ok(Number.isNaN(leerDecimal('uno')));
});
