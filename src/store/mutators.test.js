import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirPeriodo, cambiarEstadoPeriodo, empezarConDatosPropios, fijarCuotas, guardarProducto, guardarReglas, guardarVendedor, corregirLinea, excluirLinea, fijarMonto, marcarRevisada, quitarCorreccion, registrar, todos } from './mutators.js';

const base = () => ({
  periodos: [{ id: '2026-01', montos: {}, lineas: [{ id: 'a' }, { id: 'b' }] }, { id: '2026-02', lineas: [{ id: 'a' }] }],
  historial: [],
});

test('los mutadores no modifican el original y solo tocan la línea indicada', () => {
  const d = base();
  const r = excluirLinea('2026-01', 'a')(d);
  assert.equal(d.periodos[0].lineas[0].excluida, undefined);
  assert.equal(r.periodos[0].lineas[0].excluida, true);
  assert.equal(r.periodos[0].lineas[1], d.periodos[0].lineas[1]);
  assert.equal(r.periodos[1], d.periodos[1]);
});

test('corregirLinea combina, y null quita el campo', () => {
  let d = corregirLinea('2026-01', 'a', { precioReal: 100, comision1: 5 })(base());
  d = corregirLinea('2026-01', 'a', { comision1: null })(d);
  assert.deepEqual(d.periodos[0].lineas[0].correccion, { precioReal: 100 });
  d = corregirLinea('2026-01', 'a', { precioReal: null })(d);
  assert.equal('correccion' in d.periodos[0].lineas[0], false);
});

test('quitarCorreccion y marcarRevisada', () => {
  let d = corregirLinea('2026-01', 'a', { precioReal: 100 })(base());
  d = quitarCorreccion('2026-01', 'a')(d);
  assert.equal('correccion' in d.periodos[0].lineas[0], false);
  assert.equal(marcarRevisada('2026-01', 'b')(d).periodos[0].lineas[1].revisada, true);
});

test('fijarMonto y registrar con todos()', () => {
  const d = todos(fijarMonto('2026-01', '01', 'CELULAR', 4200), registrar({ accion: 'x' }, '2026-09-28T10:00:00Z'))(base());
  assert.equal(d.periodos[0].montos['01'].CELULAR, 4200);
  assert.deepEqual(d.historial, [{ fecha: '2026-09-28T10:00:00Z', accion: 'x' }]);
});

test('guardarVendedor crea, edita y cambia de código sin duplicar', () => {
  let d = { vendedores: [{ codigo: '01', nombre: 'Ana', estado: 'activo' }] };
  d = guardarVendedor({ codigo: ' 10 ', nombre: ' Marta ', estado: 'activo' })(d);
  assert.deepEqual(d.vendedores[1], { codigo: '10', nombre: 'Marta', estado: 'activo' });
  d = guardarVendedor({ codigo: '11', nombre: 'Marta', estado: 'retirado', fechaSalida: '2026-09-01' }, '10')(d);
  assert.deepEqual(d.vendedores.map((v) => v.codigo), ['01', '11']);
  assert.equal(d.vendedores[1].fechaSalida, '2026-09-01');
  d = guardarVendedor({ codigo: '11', nombre: 'Marta', estado: 'activo', fechaSalida: '2026-09-01' }, '11')(d);
  assert.equal('fechaSalida' in d.vendedores[1], false);
});

test('fijarCuotas agrega y quita', () => {
  let d = { periodos: [{ id: 'p', config: { cuotas: { '01': [1, 2] } } }] };
  d = fijarCuotas('p', '10', [100, 200])(d);
  assert.deepEqual(d.periodos[0].config.cuotas['10'], [100, 200]);
  d = fijarCuotas('p', '01', [null, null])(d);
  assert.equal('01' in d.periodos[0].config.cuotas, false);
});

test('guardarProducto y guardarReglas', () => {
  let d = { periodos: [{ id: 'ago', productos: [{ codigo: 'A', descripcion: 'X' }] }, { id: 'set', productos: [{ codigo: 'A', descripcion: 'X' }] }] };
  d = guardarProducto('set', { codigo: 'A', descripcion: ' Y ', precioBase: 100 }, 'A')(d);
  assert.equal(d.periodos[1].productos[0].descripcion, 'Y');
  assert.equal(d.periodos[1].productos.length, 1);
  assert.equal(d.periodos[0].productos[0].descripcion, 'X', 'el periodo anterior no cambia');
  let r = { periodos: [{ id: 'p', config: { recargos: [], conceptos: [{ codigo: 'RETENCION', tipo: 'porcentaje', porcentaje: 50 }] } }] };
  r = guardarReglas('p', { recargos: [{ formaPago: 'CC', nombre: 'Cálidda', porcentaje: 8 }], retencion: 40 })(r);
  assert.equal(r.periodos[0].config.recargos[0].porcentaje, 8);
  assert.equal(r.periodos[0].config.conceptos[0].porcentaje, 40);
});

test('abrirPeriodo hereda reglas y precios del anterior, en orden y sin duplicar', () => {
  const datos = { periodos: [{ id: '2026-08', config: { factorPrecioReal: 1.08, cuotas: {} }, productos: [{ codigo: 'P1' }], lineas: [{ id: 'a' }] }] };
  let d = abrirPeriodo('2026-10')(datos);
  d = abrirPeriodo('2026-09')(d);
  assert.deepEqual(d.periodos.map((p) => p.id), ['2026-08', '2026-09', '2026-10']);
  assert.equal(d.periodos[1].config.factorPrecioReal, 1.08);
  assert.deepEqual(d.periodos[1].lineas, []);
  assert.deepEqual(d.periodos[1].productos, [{ codigo: 'P1' }]);
  assert.equal(abrirPeriodo('2026-09')(d), d);
});

test('empezarConDatosPropios deja un periodo vacío en carga, sin datos de demostración', () => {
  const d = empezarConDatosPropios('2026-09')({ demo: true, periodos: [{ id: 'x' }] });
  assert.equal(d.demo, false);
  assert.deepEqual(d.vendedores, []);
  assert.deepEqual(d.periodos.map((p) => [p.id, p.estado, p.lineas.length]), [['2026-09', 'en-carga', 0]]);
  assert.equal(cambiarEstadoPeriodo('2026-09', 'en-revision')(d).periodos[0].estado, 'en-revision');
});
