import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { datosDemo } from './demo.js';
import { resultadoDeVenta } from './resultadoVenta.js';

/** Un vendedor con la cuota 1 alcanzada que vende 10 unidades a S/ 1 menos, con Comisión 1 de S/ 1. */
function vendido(precios, { otras = [], cuotas = [100, 1e9] } = {}) {
  const datos = datosDemo('2026-09');
  const periodo = datos.periodos.find((p) => p.id === '2026-09');
  const base = periodo.lineas.find((l) => l.codigoVendedor === '02' && l.tipoDoc === 'BV');
  const venta = (id, codigoProducto, precioVenta, mas) => ({ ...base, id, numero: '1', codigoProducto, precioVenta, cantidad: 10, total: precioVenta * 10, fecha: '2026-09-01', formaPago: '00 CONTADO', ...mas });
  const producto = (codigo, mas) => ({ codigo, descripcion: codigo, unidad: 'UND', precioBase: 2000, precioTienda: null, precioMinimo: null, comision1: 100, comision2: null, ...mas });
  periodo.lineas = [venta('a', 'X', 1900), ...otras.map((o, i) => venta(`o${i}`, 'Y', o.precio, { numero: o.numero ?? '1' }))];
  periodo.productos = [producto('X', precios), producto('Y', { comision1: 0 })];
  periodo.config = { ...periodo.config, cuotas: { '02': cuotas } };
  periodo.montos = {};
  const calculo = calcularPeriodo(datos, periodo);
  const liq = calculo.liquidaciones.find((l) => l.codigoVendedor === '02');
  return { r: resultadoDeVenta(calculo.lineas[0], calculo.lineas, liq), total: liq.totalAPagar };
}

test('con un precio de tienda S/ 1 más bajo, la rebaja deja la comisión en cero', () => {
  const { r, total } = vendido({ precioTienda: 1900 });
  assert.deepEqual([r.comisionBruta, r.rebaja, r.comision, r.diferencia, r.resultado], [1000, 1000, 0, 0, 0]);
  assert.equal(r.resultado, total);
});

test('sin otro precio en la lista, la diferencia se resta antes de la retención: S/ 1 menos con Comisión 1 de S/ 1 da cero', () => {
  const { r, total } = vendido({});
  assert.deepEqual([r.comision, r.porcentaje, r.retencion, r.diferencia, r.resultado], [1000, 50, 0, 1000, 0]);
  assert.equal(r.resultado, total);
});

test('lo que compensan la boleta y otras ventas se suma aparte', () => {
  const { r, total } = vendido({}, { otras: [{ precio: 2040 }, { precio: 2100, numero: '2' }] });
  assert.deepEqual([r.enDocumento, r.enOtras, r.resultado], [400, 600, 500]);
  assert.equal(r.resultado, total);
  // Compensada en parte: de los S/ 10 faltan 6, así que quedan 4 de comisión y se retienen 2.
  const parcial = vendido({}, { otras: [{ precio: 2040 }] });
  assert.deepEqual([parcial.r.retencion, parcial.r.resultado, parcial.total], [200, 200, 200]);
});

test('sin alcanzar la cuota solo queda la diferencia, y al precio real se retiene de la comisión completa', () => {
  const { r, total } = vendido({}, { cuotas: [1e9, 2e9] });
  assert.deepEqual([r.comisionBruta, r.resultado], [0, -1000]);
  assert.equal(r.resultado, total);
  const alReal = vendido({ precioBase: 1900 });
  assert.deepEqual([alReal.r.diferencia, alReal.r.resultado, alReal.total], [0, 500, 500]);
});
