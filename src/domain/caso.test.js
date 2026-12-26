import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo, faltaRevisar } from './calculo.js';
import { progresoRevision } from './analisis.js';
import { casosPorVendedor, casoSiguiente, comprasPorRevisar, comprobarCaso, pendienteEnCompra, primerCaso, vendedorSiguiente } from './caso.js';
import { datosDemo } from './demo.js';
import { LISTA_OBS } from './observaciones.js';
import { marcarRevisada } from '../store/mutators.js';

const venta = (id, codigoVendedor, estado = 'por-revisar', observaciones = ['PRECIO_CERO']) => ({ id, codigoVendedor, estado, observaciones });
/** Una venta ya revisada. */
const vista = (id, v) => ({ ...venta(id, v, 'calculada'), revisada: true });
const nombres = { a: 'Ana', b: 'Bruno', c: 'Carla' };
const agrupar = (ls) => casosPorVendedor(ls, (c) => nombres[c]);

test('todas las ventas se agrupan por vendedor, también las que no tienen observaciones, y las revisadas conservan su lugar', () => {
  const g = agrupar([venta(1, 'b'), vista(2, 'a'), venta(4, 'a', 'calculada', []), venta(3, 'a')]);
  assert.deepEqual(g.map((x) => [x.nombre, x.casos.map((l) => l.id), x.pendientes]), [['Ana', [2, 4, 3], 2], ['Bruno', [1], 1]]);
  assert.equal(primerCaso(g[0]).id, 4);
});

test('al resolver se pasa a la siguiente por revisar, después a las anteriores y luego a nadie', () => {
  const casos = [venta(1, 'a'), venta(2, 'a'), vista(3, 'a'), venta(4, 'a')];
  assert.equal(casoSiguiente(casos, 2, new Set([2])).id, 4);
  assert.equal(casoSiguiente(casos, 4, new Set([4])).id, 1);
  assert.equal(casoSiguiente(casos, 1, new Set([1, 2, 4])), null);
});

test('el vendedor siguiente es el que todavía tiene ventas por revisar', () => {
  const g = agrupar([venta(1, 'a'), vista(2, 'b'), venta(3, 'c')]);
  assert.equal(vendedorSiguiente(g, 'a').codigo, 'c');
  assert.equal(vendedorSiguiente(g, 'c').codigo, 'a');
  assert.equal(vendedorSiguiente(agrupar([venta(1, 'a')]), 'a'), null);
});

test('todo motivo, salvo la consulta, señala un dato de la venta', () => {
  for (const o of LISTA_OBS.filter((x) => x !== 'EN_CONSULTA')) {
    const datos = comprobarCaso(venta(1, 'a', 'por-revisar', [o]));
    assert.equal(datos.filter((d) => d.motivo === o && ['falta', 'confirmar'].includes(d.estado)).length, 1, o);
    assert.ok(comprobarCaso(venta(1, 'a', 'calculada', [o])).every((d) => ['resuelto', 'completo', 'espera'].includes(d.estado)), o);
  }
});

test('sin el producto no se puede saber su precio ni su comisión', () => {
  const datos = Object.fromEntries(comprobarCaso(venta(1, 'a', 'por-revisar', ['PRODUCTO_DESCONOCIDO'])).map((d) => [d.id, d.estado]));
  assert.deepEqual([datos.producto, datos.precioReal, datos.comision, datos.fecha], ['falta', 'espera', 'espera', 'completo']);
});

test('los casos son los mismos que cuenta el avance de la revisión', () => {
  const datos = datosDemo();
  const periodo = datos.periodos.at(-1);
  const total = (d) => casosPorVendedor(calcularPeriodo(d, d.periodos.at(-1)).lineas, (c) => c);
  const calculo = calcularPeriodo(datos, periodo);
  const g = total(datos);
  const { total: casos, pendientes } = progresoRevision(calculo.lineas);
  assert.equal(g.reduce((a, x) => a + x.casos.length, 0), casos);
  assert.equal(g.reduce((a, x) => a + x.pendientes, 0), pendientes);
  const despues = total(marcarRevisada(periodo.id, g[0].casos[0].id)(datos));
  assert.equal(despues[0].casos.length, g[0].casos.length);
  assert.equal(despues[0].pendientes, g[0].pendientes - 1);
});

test('la lista reúne por compra, completa, todo lo que está por revisar', () => {
  const datos = datosDemo();
  const { lineas } = calcularPeriodo(datos, datos.periodos.at(-1));
  const compras = comprasPorRevisar(lineas);
  const pendientes = lineas.filter(faltaRevisar);
  assert.ok(pendientes.some((l) => !l.observaciones.length), 'también las ventas sin observaciones');
  assert.equal(compras.reduce((a, c) => a + c.pendientes.length, 0), pendientes.length);
  assert.ok(compras.length < pendientes.length);
  assert.ok(compras.some((c) => c.ventas.length > c.pendientes.length));
});

test('después de resolver una venta sigue otra de la misma compra, salvo la que está en consulta', () => {
  const compra = { pendientes: [{ id: 'a', estado: 'por-revisar', observaciones: [] }, { id: 'b', estado: 'por-revisar', observaciones: ['EN_CONSULTA'], consulta: { pregunta: '¿?' } }, { id: 'c', estado: 'por-revisar', observaciones: [] }] };
  assert.equal(pendienteEnCompra(compra, new Set(['a'])).id, 'c');
  assert.equal(pendienteEnCompra(compra, new Set(['a', 'c'])), null);
  assert.equal(pendienteEnCompra(undefined, new Set()), null);
});
