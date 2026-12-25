import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCopia, leerCopia } from './copia.js';
import { datosDemo } from './demo.js';
import { completarRegistros, leerHistorial } from './historial.js';
import { clavePunto, localesDe, localesDelVendedor, nuevoIdLocal, proponerLocales, puntosDeVenta, ventasEnLocal, ventasPorPunto } from './locales.js';
import { validarLocal } from './validacion.js';
import { calcularPeriodo } from './calculo.js';
import * as m from '../store/mutators.js';

const v = (codigoVendedor, puntoVenta, n = 1) => Array.from({ length: n }, () => ({ codigoVendedor, puntoVenta }));
const base = (lineas, extra = {}) => ({
  vendedores: [{ codigo: '01', nombre: 'Uno', estado: 'activo' }, { codigo: '02', nombre: 'Dos', estado: 'activo' }, { codigo: '03', nombre: 'Tres', estado: 'retirado' }],
  periodos: [{ id: '2026-01', lineas }], historial: [], ...extra,
});

test('un punto de venta es el mismo con otras mayúsculas, tildes o espacios', () => {
  assert.equal(clavePunto(' Tienda  Júpiter '), clavePunto('TIENDA JUPITER'));
  assert.deepEqual(puntosDeVenta([{ lineas: [...v('01', 'TIENDA JUPITER', 2), ...v('01', 'Tienda Júpiter'), ...v('01', '')] }]).map((p) => p.ventas), [3]);
});

test('la propuesta marca el local principal y otro solo con ventas habituales', () => {
  const marcados = (...lineas) => proponerLocales(base(lineas.flat())).filter((g) => g.vendedores[0].sugerido).map((g) => g.punto);
  assert.deepEqual(marcados(v('01', 'A', 95), v('01', 'B', 5)), ['A']);
  assert.deepEqual(marcados(v('01', 'A', 85), v('01', 'B', 15)), ['A'], 'un 15 % se muestra sin marcar');
  assert.deepEqual(marcados(v('01', 'A', 4), v('01', 'B', 2)), ['A'], 'dos ventas sueltas, aunque sean un tercio');
  assert.deepEqual(marcados(v('01', 'A', 70), v('01', 'B', 30)), ['A', 'B']);
});

test('la propuesta muestra las ventas aisladas sin marcar y no incluye a los retirados', () => {
  const [a, b] = proponerLocales(base([...v('01', 'A', 19), ...v('01', 'B'), ...v('02', 'B', 5), ...v('03', 'A', 4)]));
  assert.deepEqual([a.punto, a.local, a.vendedores.map((x) => [x.codigo, x.ventas, x.total, x.sugerido])], ['A', null, [['01', 19, 20, true]]]);
  assert.deepEqual(b.vendedores.map((x) => [x.codigo, x.sugerido]), [['02', true], ['01', false]]);
});

test('no se vuelve a preguntar por un vendedor que ya tiene locales', () => {
  const d = base([...v('01', 'A', 5), ...v('02', 'A', 5)], { locales: [{ id: 'local-1', nombre: 'A', puntos: ['a'] }] });
  assert.deepEqual(proponerLocales(d)[0].vendedores.map((x) => x.codigo), ['01', '02']);
  d.vendedores[0].locales = ['local-1'];
  assert.deepEqual(proponerLocales(d)[0].vendedores.map((x) => x.codigo), ['02']);
  d.vendedores[1].locales = ['local-1'];
  assert.deepEqual(proponerLocales(d), []);
});

test('cada vendedor se compara con su periodo más reciente con ventas', () => {
  const x = ventasPorPunto([{ id: '2026-01', lineas: [...v('01', 'A', 9), ...v('02', 'A', 3)] }, { id: '2026-02', lineas: v('01', 'B', 2) }]);
  assert.deepEqual(ventasEnLocal(x.get('01'), { puntos: ['B', 'b'] }), { ventas: 2, total: 2 });
  assert.equal(x.get('02').periodo, '2026-01');
  assert.equal(ventasEnLocal(undefined, { puntos: [] }), null);
});

test('guardar, elegir y quitar un local', () => {
  let d = base([]);
  d = m.guardarLocal({ id: nuevoIdLocal(localesDe(d)), nombre: ' Centro ', puntos: ['CENTRO'] })(d);
  d = m.guardarLocal({ id: nuevoIdLocal(localesDe(d)), nombre: 'Norte', puntos: [] })(d);
  assert.deepEqual(d.locales.map((l) => [l.id, l.nombre]), [['local-1', 'Centro'], ['local-2', 'Norte']]);
  d = m.elegirLocales('01', ['local-2', 'local-1', 'local-1', 'no-existe'])(d);
  assert.deepEqual(d.vendedores[0].locales, ['local-1', 'local-2']);
  // Editar otro dato del vendedor, incluso su código, conserva sus locales.
  d = m.guardarVendedor({ codigo: '07', nombre: 'Uno', estado: 'activo' }, '01')(d);
  assert.deepEqual(localesDelVendedor(d.vendedores[0], d.locales).map((l) => l.nombre), ['Centro', 'Norte']);
  d = m.guardarLocal({ ...d.locales[1], puntos: ['centro'] })(d);
  assert.deepEqual(d.locales.map((l) => l.puntos), [[], ['centro']], 'un punto de venta pertenece a un solo local');
  d = m.quitarLocal('local-1')(d);
  assert.deepEqual([d.locales.length, d.vendedores[0].locales], [1, ['local-2']]);
  d = m.quitarLocal('local-2')(d);
  assert.equal('locales' in d.vendedores[0], false);
});

test('validarLocal pide un nombre que no se repita', () => {
  const locales = [{ id: 'local-1', nombre: 'Centro' }];
  assert.ok(validarLocal({ nombre: ' ' }, locales).nombre);
  assert.ok(validarLocal({ nombre: 'CENTRO ' }, locales).nombre);
  assert.deepEqual(validarLocal({ nombre: 'Centro' }, locales, 'local-1'), {});
});

test('los locales van en la copia y una copia con locales dañados se rechaza', () => {
  const d = datosDemo();
  assert.ok(d.locales.length && d.vendedores.some((x) => x.locales?.length));
  const { datos } = leerCopia(crearCopia(d));
  assert.deepEqual([datos.locales, datos.vendedores], [d.locales, d.vendedores]);
  assert.ok(leerCopia(crearCopia({ ...d, locales: [{ id: 1 }] })).error);
  const { locales: _, ...anterior } = d;
  assert.ok(leerCopia(crearCopia(anterior)).datos, 'una copia anterior a los locales se abre');
});

test('el historial dice qué cambió en un local y en los locales de un vendedor', () => {
  const d = datosDemo();
  const [local] = d.locales;
  const guardar = (antes, ...fns) => { const ahora = m.todos(...fns)(antes); return completarRegistros(antes, ahora, { persona: 'Marta' }); };
  const editado = guardar(d, m.guardarLocal({ ...local, nombre: 'Tienda Principal' }), m.registrar({ accion: 'editar-local', local: local.id }));
  let [f] = leerHistorial(editado);
  assert.deepEqual([f.titulo, f.sobre.nombre, f.destino.modulo, f.cambios.map((c) => [c.nombre, c.antes, c.ahora])], ['Local editado', 'Tienda Principal', 'locales', [['Nombre', local.nombre, 'Tienda Principal']]]);

  const elegido = guardar(d, m.elegirLocales('02', d.locales.map((l) => l.id)), m.registrar({ accion: 'editar-vendedor', vendedor: '02' }));
  [f] = leerHistorial(elegido);
  assert.deepEqual([f.cambios[0].nombre, f.cambios[0].ahora], ['Locales', d.locales.map((l) => l.nombre).join(', ')]);

  const quitado = guardar(d, m.quitarLocal(local.id), m.registrar({ accion: 'quitar-local', local: local.id }));
  [f] = leerHistorial(quitado);
  assert.equal(f.sobre.nombre, local.nombre, 'un local quitado conserva su nombre en el historial');
  assert.match(f.notas[0], /^Lo tenían/);
});

test('los locales no cambian ningún monto', () => {
  const d = datosDemo();
  const sin = { ...d, locales: [], vendedores: d.vendedores.map(({ locales: _, ...x }) => x) };
  const total = (x) => calcularPeriodo(x, x.periodos[1]).liquidaciones.map((l) => l.totalAPagar);
  assert.deepEqual(total(d), total(sin));
});
