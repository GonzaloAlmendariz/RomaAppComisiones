import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCarga, AUSENTES, ausentesDe, compararCarga, leerHojasSieerp } from './carga.js';
import { recordarOcultas, separarOcultas } from './decisionesDeCarga.js';
import { deshacerCarga } from './deshacerCarga.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';

const ID = '2026-09';
const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const fila = (x = {}) => {
  const f = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'P1', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return COLUMNAS.map((c) => (c === 'Total' ? f.Cantidad * f.Precio : f[c]));
};
const leer = (...filas) => leerHojasSieerp([{ data: [COLUMNAS, ...filas.map(fila)] }]).lineas;
const [A, B, C, D] = [10, 17, 24, 25].map((d) => `2026-09-${d}T15:00:00.000Z`);
const elDe = (d) => d.periodos[0];
const inicial = () => ({ vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }], historial: [],
  periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [] }] });
const comparar = (d, filas) => compararCarga(d, elDe(d), leer(...filas));
const cargar = (d, filas, cuando, opciones = {}) => aplicarCarga(ID, comparar(d, filas), opciones, cuando)(d);
const ventas = (...ns) => ns.map((n) => ({ NroDoc: String(n), Fecha: `2026-09-0${n}` }));
const numeros = (ls) => ls.map((l) => l.numero);
const DEJAR = { ausentes: AUSENTES.CONSERVAR, recordarAusentes: true };

test('una ausente que se dejó como estaba no se propone otra vez, y se puede decidir de nuevo', () => {
  let d = cargar(inicial(), ventas(1, 2, 3), A);
  d = cargar(d, ventas(1, 3, 4), B, DEJAR);
  const c = comparar(d, ventas(1, 3, 4, 5));
  assert.deepEqual([c.ausentes, numeros(c.ausentesDecididas), Object.values(c.decididas)], [[], ['2'], [B]]);
  assert.deepEqual(numeros(ausentesDe(c, { decidirOtraVez: true })), ['2']);
  // Al decidir otra cosa, la decisión anterior se olvida.
  const e = aplicarCarga(ID, c, { ausentes: AUSENTES.REVISAR, decidirOtraVez: true }, C)(d);
  assert.equal(elDe(e).lineas.find((l) => l.numero === '2').falta.porConfirmar, true);
  assert.deepEqual(elDe(e).decidido.ausentes, {});
});

test('una opción propuesta que nadie eligió no se recuerda', () => {
  const d = cargar(cargar(inicial(), ventas(1, 2, 3), A), ventas(1, 3, 4), B, { ausentes: AUSENTES.CONSERVAR });
  assert.deepEqual(numeros(comparar(d, ventas(1, 3, 4)).ausentes), ['2']);
});

test('si la venta vuelve a figurar y falta otra vez, se pregunta de nuevo', () => {
  let d = cargar(cargar(inicial(), ventas(1, 2, 3), A), ventas(1, 3, 4), B, DEJAR);
  d = cargar(d, ventas(1, 2, 3, 4, 5), C);
  assert.deepEqual(numeros(comparar(d, ventas(1, 3, 4, 5)).ausentes), ['2']);
});

test('deshacer la carga olvida lo que se decidió con ella', () => {
  let d = cargar(cargar(inicial(), ventas(1, 2, 3), A), ventas(1, 3, 4), B, DEJAR);
  d = recordarOcultas(ID, { fuera: leer(...ventas(6)), contadas: [] }, B)(d);
  d = deshacerCarga(ID, B, D)(d);
  assert.deepEqual(numeros(comparar(d, ventas(1, 3, 4)).ausentes), ['2']);
  assert.equal(separarOcultas(d, leer(...ventas(6))).fuera.length, 0);
});

test('una fila oculta que se dejó fuera sigue fuera mientras no cambie', () => {
  let d = cargar(inicial(), ventas(1), A);
  d = recordarOcultas(ID, { fuera: leer(...ventas(2)), contadas: [] }, A)(d);
  const r = separarOcultas(d, leer(...ventas(1, 2, 3), { NroDoc: '2', Fecha: '2026-09-02', Precio: 12 }));
  assert.deepEqual([numeros(r.fuera), r.cuando, numeros(r.cargadas)], [['2'], A, ['1']]);
  assert.deepEqual(r.porDecidir.map((l) => [l.numero, l.precioVenta]), [['3', 1000], ['2', 1200]]);
  // Contarla después olvida la decisión.
  const otra = recordarOcultas(ID, { fuera: [], contadas: leer(...ventas(2)) }, B)(d);
  assert.deepEqual(numeros(separarOcultas(otra, leer(...ventas(2))).porDecidir), ['2']);
  assert.equal(recordarOcultas(ID, { fuera: [], contadas: leer(...ventas(7)) }, B)(d).periodos[0], elDe(d));
});
