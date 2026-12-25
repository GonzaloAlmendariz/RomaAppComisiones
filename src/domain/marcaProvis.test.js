import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { aplicarCarga, compararCarga, leerHojasSieerp, ventasQueCambian } from './carga.js';
import { compararDeshacer, deshacerCarga } from './deshacerCarga.js';
import { esMarcaPR } from './marcaProvis.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';
import { marcarProvis, marcarRevisada } from '../store/mutators.js';

const ID = '2026-09';
const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'FPago', 'Est'];
const TRABAJO = ['PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];
const [A, B, C] = [10, 17, 24].map((d) => `2026-09-${d}T15:00:00.000Z`);
const venta = (x = {}) => {
  const v = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'DEMO1', Cantidad: 2, Precio: 0, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', FPago: 'CONTADO', Est: 'ok', ...x };
  return { Total: v.Cantidad * v.Precio, ...v };
};
const hoja = (ventas, titulos = TRABAJO) => [{ data: [[...COLUMNAS, ...titulos], ...ventas.map((v) => [...COLUMNAS.map((c) => v[c]), ...TRABAJO.map((c) => v[c] ?? null)])] }];
const leer = (ventas, titulos) => leerHojasSieerp(hoja(ventas.map(venta), titulos));
const PR = { OBS: 'PR' };
const inicial = () => ({ vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }], historial: [], periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, lineas: [],
  productos: [{ codigo: 'DEMO1', descripcion: 'PRODUCTO DEMO', precioBase: 1000, comision1: 150, comision2: 200 }] }] });
const comparar = (d, ventas) => compararCarga(d, d.periodos[0], leer(ventas).lineas);
const cargar = (d, ventas, cuando = A, opciones = { marcarProvis: true }) => aplicarCarga(ID, comparar(d, ventas), opciones, cuando)(d);
const linea = (d, n = '1') => calcularPeriodo(d, d.periodos[0]).lineas.find((l) => l.numero === n);
const id = (d, n) => linea(d, n).id;

test('la marca es "PR" y no una palabra que empieza así', () => {
  assert.deepEqual(['PR', 'pr', ' PR. ', 'PR 2'].map(esMarcaPR), [true, true, true, true]);
  assert.deepEqual(['PRECIO', 'PRO', 'PRÉSTAMO', 'PR2', '', null].map(esMarcaPR), [false, false, false, false, false, false]);
});

test('se lee de la columna OBS y, sin títulos, de su lugar después de Est', () => {
  const marcas = (titulos) => leer([{ ...PR }, { NroDoc: '2' }], titulos).lineas.map((l) => Boolean(l.marcaPR));
  assert.deepEqual(marcas(TRABAJO), [true, false]);
  assert.deepEqual(marcas(TRABAJO.map(() => null)), [true, false]);
  assert.deepEqual(marcas(TRABAJO.map(() => '.')), [true, false]);
  assert.deepEqual(marcas(['PV', 'C1', 'C2', 'COM', 'SP', 'Zona']), [false, false]);
});

test('una venta nueva con la marca se carga como Provis y revisada, con su comisión', () => {
  const l = linea(cargar(inicial(), [PR]));
  assert.deepEqual([l.provis, l.estado, l.comision, 'marcaPR' in l], [true, 'calculada', 300, false]);
});

test('con la opción desactivada se carga sin marcar', () => {
  const l = linea(cargar(inicial(), [PR], A, {}));
  assert.deepEqual([l.provis, l.estado, 'marcaPR' in l], [false, 'por-revisar', false]);
});

test('otro motivo pendiente deja la venta por revisar, aunque quede marcada', () => {
  const l = linea(cargar(inicial(), [{ ...PR, Codigo: 'NUEVO' }]));
  assert.deepEqual([l.provis, l.estado], [true, 'por-revisar']);
});

test('una venta ya cargada recibe solo la marca, y volver a cargar no cambia nada', () => {
  const antes = cargar(inicial(), [{}, { NroDoc: '2' }]);
  const c = comparar(antes, [PR, { NroDoc: '2' }]);
  assert.deepEqual([c.nuevas.length, c.iguales, c.soloMarca.length, ventasQueCambian(c), ventasQueCambian(c, { marcarProvis: true })], [0, 2, 1, 0, 1]);
  const d = cargar(antes, [PR, { NroDoc: '2' }], B);
  assert.deepEqual([linea(d).provis, linea(d, '2').provis], [true, false]);
  assert.equal(ventasQueCambian(comparar(d, [PR, { NroDoc: '2' }]), { marcarProvis: true }), 0);
});

test('lo decidido en la app no se reemplaza', () => {
  const base = cargar(inicial(), [{}]);
  const revisada = marcarRevisada(ID, id(base))(base);
  const quitada = marcarProvis(ID, id(base), false)(cargar(inicial(), [PR]));
  for (const d of [revisada, quitada]) {
    const c = comparar(d, [PR]);
    assert.deepEqual([c.conMarca.length, c.marcaDecidida.length], [0, 1]);
    assert.equal(linea(cargar(d, [PR], B)).provis, false);
  }
});

test('al deshacer, la venta nueva sale sin guardarse como decidida', () => {
  const r = compararDeshacer(cargar(inicial(), [PR]), ID, A);
  assert.deepEqual([r.salen.length, r.decididas.length], [1, 0]);
});

test('al deshacer, una venta que ya estaba pierde la marca y conserva lo que se decidió después', () => {
  const d = cargar(cargar(inicial(), [{}]), [PR], B);
  assert.equal(compararDeshacer(d, ID, B).sinProvis, 1);
  const vuelta = linea(deshacerCarga(ID, B)(d));
  assert.deepEqual([vuelta.provis, vuelta.revisada, vuelta.estado], [false, undefined, 'por-revisar']);
  const confirmada = marcarProvis(ID, id(d))(d);
  assert.equal(linea(deshacerCarga(ID, B)(confirmada)).provis, true);
  const quitada = marcarProvis(ID, id(d), false)(d);
  assert.deepEqual([linea(deshacerCarga(ID, B)(quitada)).provis, linea(deshacerCarga(ID, B)(quitada)).noProvis], [false, true]);
});

test('una venta marcada que después cambia en SIEERP sigue siendo Provis y vuelve a Por revisar', () => {
  const l = linea(cargar(cargar(inicial(), [PR]), [{ Cantidad: 3 }], C));
  assert.deepEqual([l.provis, l.estado, l.comision], [true, 'por-revisar', 450]);
});

test('entre dos copias de una venta cuenta la que tiene la marca', () => {
  const { lineas, repetidas } = leer([{}, { NroDoc: '2' }, PR]);
  assert.equal(repetidas.length, 1);
  assert.equal(lineas.find((l) => l.numero === '1' && !repetidas.includes(l)).marcaPR, true);
});
