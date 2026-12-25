import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { aplicarCarga, AUSENTES, ausentesDe, cargasRecientes, compararCarga, esDeCarga, leerHojasSieerp, tratoSugerido, ventasQueCambian } from './carga.js';
import { deshacerCarga } from './deshacerCarga.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';
import { aplicarReparto, repartirCarga } from './repartirCarga.js';
import * as m from '../store/mutators.js';

const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const fila = (x = {}) => {
  const f = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'P1', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return COLUMNAS.map((c) => (c === 'Total' ? f.Cantidad * f.Precio : f[c]));
};
const leer = (...filas) => leerHojasSieerp([{ data: [COLUMNAS, ...filas.map(fila)] }]).lineas;
const [A, B, C, D] = [10, 11, 12, 13].map((d) => `2026-10-${d}T10:00:00.000Z`);
const abierto = (id, extra = {}) => ({ ...periodoPorId(id), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [], ...extra });
const base = (...periodos) => ({ vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }], periodos, historial: [] });
const de = (d, id) => d.periodos.find((p) => p.id === id);
const numeros = (d, id) => de(d, id).lineas.map((l) => l.numero);
const venta = (d, n) => d.periodos.flatMap((p) => p.lineas).find((l) => l.numero === n);
const cargar = (d, filas, cuando, opciones = {}) => aplicarCarga('2026-09', compararCarga(d, de(d, '2026-09'), leer(...filas)), opciones, cuando)(d);

const AGOSTO = { NroDoc: '1', Fecha: '2026-08-10' };
const SETIEMBRE = { NroDoc: '2', Fecha: '2026-09-10' };
const OCTUBRE = { NroDoc: '3', Fecha: '2026-09-25' };

test('un archivo de varios periodos deja cada venta en el suyo, una sola vez', () => {
  const d = base(abierto('2026-08'), abierto('2026-09'), abierto('2026-10'));
  const lineas = leer(AGOSTO, SETIEMBRE, OCTUBRE);
  const reparto = repartirCarga(d, lineas);
  assert.deepEqual(reparto.map((x) => [x.id, x.ventas, x.comparacion.nuevas.length]), [['2026-08', 1, 1], ['2026-09', 1, 1], ['2026-10', 1, 1]]);
  const final = aplicarReparto(reparto, { archivo: 'v.xlsx' }, A)(d);
  assert.deepEqual(final.periodos.map((p) => numeros(final, p.id)), [['1'], ['2'], ['3']]);
  assert.deepEqual(de(final, '2026-10').cargas.map((c) => [c.desde, c.hasta]), [['2026-09-25', '2026-09-25']]);
  // Cargarlo otra vez no cambia nada.
  assert.ok(repartirCarga(final, lineas).every((x) => ventasQueCambian(x.comparacion) === 0 && x.comparacion.iguales === 1));
});

test('una venta ya cargada en otro periodo sigue en él y se actualiza ahí', () => {
  let d = base(abierto('2026-08'), abierto('2026-09'));
  // Se cargó tarde en setiembre a propósito.
  d = cargar(d, [SETIEMBRE, AGOSTO], A, { incluirOtrasFechas: true });
  const reparto = repartirCarga(d, leer({ ...AGOSTO, Precio: 12 }, SETIEMBRE));
  assert.deepEqual(reparto.map((x) => [x.id, x.comparacion.cambiadas.length]), [['2026-09', 1]]);
  const final = aplicarReparto(reparto, {}, B)(d);
  assert.equal(numeros(final, '2026-08').length, 0);
  assert.equal(venta(final, '1').precioVenta, 1200);
});

test('un periodo cerrado no cambia y uno sin abrir se propone si no es una fecha suelta ni futura', () => {
  const d = base(abierto('2026-08', { estado: 'cerrado' }), abierto('2026-09'), abierto('2026-10'), abierto('2062-09'));
  const muchas = Array.from({ length: 30 }, (_, i) => ({ NroDoc: `${100 + i}`, Fecha: '2026-09-10' }));
  const nuevos = new Set(['2026-10', '2062-09']);
  const x = repartirCarga(d, leer(...muchas, AGOSTO, OCTUBRE, { NroDoc: '4', Fecha: '2062-09-10' }), { nuevos, hoy: '2026-10-01' });
  assert.deepEqual(x.map((p) => [p.id, p.estado, p.propuesto]), [['2026-08', 'cerrado', false], ['2026-09', 'abierto', true], ['2026-10', 'nuevo', false], ['2062-09', 'nuevo', false]]);
  const final = aplicarReparto(x, {}, A)(d);
  assert.equal(de(final, '2026-08'), de(d, '2026-08'));
  assert.equal(repartirCarga(d, leer(SETIEMBRE, OCTUBRE), { nuevos, hoy: '2026-10-01' })[1].propuesto, true);
});

test('el archivo repartido cuenta como un día en el historial y cada periodo se deshace aparte', () => {
  let d = base(abierto('2026-08'), abierto('2026-09'), abierto('2026-10'));
  d = aplicarReparto(repartirCarga(d, leer(AGOSTO, SETIEMBRE, OCTUBRE)), {}, A)(d);
  assert.equal(new Set(cargasRecientes(d.periodos).map((c) => c.id)).size, 3);
  for (let i = 1; i <= 4; i += 1) d = cargar(d, [{ NroDoc: `${10 + i}` }], `2026-10-${10 + i}T12:00:00.000Z`);
  assert.equal(cargasRecientes(d.periodos).length, 7, 'cinco días: uno con tres periodos y cuatro con uno');
  const id = de(d, '2026-10').cargas[0].id;
  const sin = deshacerCarga('2026-10', id, D)(d);
  assert.deepEqual([numeros(sin, '2026-10').length, numeros(sin, '2026-08').length], [0, 1]);
  d = cargar(d, [{ NroDoc: '20' }], '2026-10-20T12:00:00.000Z');
  assert.ok(cargasRecientes(d.periodos).every((c) => c.periodo === '2026-09'), 'el archivo repartido sale completo');
});

test('un vendedor nuevo con ventas en dos periodos se agrega una vez', () => {
  const d = base(abierto('2026-08'), abierto('2026-09'));
  const nuevo = { cdVend: '77', NOMBRE_VENDEDOR: 'LUZ DEMO' };
  const final = aplicarReparto(repartirCarga(d, leer({ ...AGOSTO, ...nuevo }, { ...SETIEMBRE, ...nuevo })), { registrarVendedores: true }, A)(d);
  assert.deepEqual(final.vendedores.map((v) => v.codigo), ['02', '77']);
});

const TRES = [{}, { NroDoc: '2' }, { NroDoc: '3' }];
const conSenal = () => {
  let d = cargar(base(abierto('2026-09')), TRES, A);
  d = m.marcarRevisada('2026-09', venta(d, '2').id)(d);
  return cargar(d, [TRES[0], TRES[2]], B, { ausentes: AUSENTES.REVISAR });
};
const estado = (d, n) => calcularPeriodo(d, de(d, '2026-09')).lineas.find((l) => l.numero === n);

test('una venta ausente se señala, sigue contando y espera una decisión', () => {
  const d = conSenal();
  const l = estado(d, '2');
  assert.deepEqual([l.estado, l.excluida ?? false, l.observaciones[0]], ['por-revisar', false, 'AUSENTE_EN_ARCHIVO']);
  assert.ok(esDeCarga(l, B));
  // Señalarla otra vez no cuenta como cambio.
  const otra = compararCarga(d, de(d, '2026-09'), leer(TRES[0], TRES[2]));
  assert.equal(ventasQueCambian(otra, { ausentes: AUSENTES.REVISAR }), 0);
  // Si no se elige nada, no pasa nada.
  assert.equal(ventasQueCambian(otra), 0);
});

test('al decidir sobre una ausente, la decisión vale para las cargas siguientes', () => {
  const id = (d) => venta(d, '2').id;
  let d = conSenal();
  const conservada = m.marcarRevisada('2026-09', id(d))(d);
  assert.ok(!estado(conservada, '2').observaciones.includes('AUSENTE_EN_ARCHIVO'));
  assert.equal(compararCarga(conservada, de(conservada, '2026-09'), leer(TRES[0], TRES[2])).ausentes.length, 0);

  d = m.excluirLinea('2026-09', id(d))(d);
  assert.equal(estado(d, '2').estado, 'excluida');
  // Reaparece en SIEERP: se incluye y se pide confirmarla.
  d = cargar(d, TRES, C);
  assert.deepEqual([venta(d, '2').excluida, venta(d, '2').falta, estado(d, '2').estado], [undefined, undefined, 'por-revisar']);
});

test('una ausente que vuelve a figurar recupera su revisión', () => {
  const d = cargar(conSenal(), TRES, C);
  assert.deepEqual([venta(d, '2').revisada, venta(d, '2').falta], [true, undefined]);
  // Deshacer esa carga devuelve la señal, y deshacer la anterior la quita.
  const una = deshacerCarga('2026-09', C, D)(d);
  assert.equal(venta(una, '2').falta.porConfirmar, true);
  const dos = deshacerCarga('2026-09', B, D)(una);
  assert.deepEqual([venta(dos, '2').revisada, venta(dos, '2').falta], [true, undefined]);
});

test('deshacer la carga que señaló una venta conserva lo que se decidió sobre ella', () => {
  let d = conSenal();
  d = m.excluirLinea('2026-09', venta(d, '2').id)(d);
  d = deshacerCarga('2026-09', B, C)(d);
  assert.deepEqual([venta(d, '2').excluida, venta(d, '2').falta], [true, undefined]);
});

test('con muchas ausentes se supone un archivo incompleto y no se propone señalarlas', () => {
  const treinta = Array.from({ length: 30 }, (_, i) => ({ NroDoc: `${i + 1}` }));
  const d = cargar(base(abierto('2026-09')), treinta, A);
  const con = (n) => tratoSugerido(compararCarga(d, de(d, '2026-09'), leer(...treinta.slice(0, n))));
  assert.deepEqual([con(27), con(12)], [AUSENTES.REVISAR, AUSENTES.CONSERVAR]);
});

test('las ventas de un vendedor que el archivo no menciona solo son ausentes si se indica', () => {
  const luis = { cdVend: '05', NOMBRE_VENDEDOR: 'LUIS DEMO', NroDoc: '9' };
  const eva = { cdVend: '06', NOMBRE_VENDEDOR: 'EVA DEMO', NroDoc: '8' };
  const d = cargar(base(abierto('2026-09')), [{}, luis, eva], A);
  const c = compararCarga(d, de(d, '2026-09'), leer({}, eva));
  assert.deepEqual([ausentesDe(c).length, ausentesDe(c, { todosLosVendedores: true }).map((l) => l.numero)], [0, ['9']]);
  const final = aplicarCarga('2026-09', c, { ausentes: AUSENTES.REVISAR, todosLosVendedores: true }, B)(d);
  assert.equal(venta(final, '9').falta.porConfirmar, true);
});

test('un archivo de todo un año no propone abrir los periodos anteriores al primero que se usa', () => {
  const lineas = leer(...['2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'].map((Fecha, i) => ({ Fecha, NroDoc: String(i + 1) })));
  const nuevos = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-10'];
  const datos = { vendedores: [], historial: [], periodos: ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map((id) => ({ ...periodoPorId(id), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [] })) };
  assert.deepEqual(repartirCarga(datos, lineas, { nuevos: new Set(nuevos) }).filter((x) => x.propuesto).map((x) => x.id), ['2026-09', '2026-10']);
});
