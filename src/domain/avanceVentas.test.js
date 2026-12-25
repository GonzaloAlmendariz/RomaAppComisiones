import test from 'node:test';
import assert from 'node:assert/strict';
import { avancePorVendedor } from './avanceVentas.js';
import { aplicarCarga, cargasDelFiltro, cargasPorDia, cargasRecientes, compararCarga, leerHojasSieerp } from './carga.js';
import { compararDeshacerVarias, deshacerCargas, IMPEDIMENTO } from './deshacerCarga.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';
import { marcarSinVentas } from '../store/mutators.js';

const ID = '2026-09';
const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const fila = (x) => {
  const f = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'P1', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return COLUMNAS.map((c) => (c === 'Total' ? f.Cantidad * f.Precio : f[c]));
};
const leer = (...filas) => leerHojasSieerp([{ data: [COLUMNAS, ...filas.map(fila)] }]).lineas;
const vendedor = (codigo, nombre, extra) => ({ codigo, nombre, estado: 'activo', ...extra });
const vacio = (...vendedores) => ({
  vendedores: vendedores.length ? vendedores : [vendedor('02', 'Ana Demo'), vendedor('05', 'Luis Demo'), vendedor('07', 'Rosa Demo')], historial: [],
  periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [] }],
});
const cargar = (d, filas, cuando) => aplicarCarga(ID, compararCarga(d, d.periodos[0], leer(...filas)), { archivo: `${cuando}.xlsx` }, cuando)(d);
const situaciones = (d) => Object.fromEntries(avancePorVendedor(d, d.periodos[0]).vendedores.map((v) => [v.codigo, v.situacion]));
const ANA = { NroDoc: '1', cdVend: '02' };
const LUIS = { NroDoc: '2', cdVend: '05' };
const ROSA = { NroDoc: '3', cdVend: '07' };
const [SEMANA_1, SEMANA_2, SEMANA_3] = ['2026-08-31', '2026-09-07', '2026-09-14'].map((d) => (n) => `${d}T1${n}:00:00.000Z`);

const dosSemanas = () => {
  let d = vacio();
  [ANA, LUIS, ROSA].forEach((v, i) => { d = cargar(d, [{ ...v, Fecha: '2026-08-29' }], SEMANA_1(i)); });
  [ANA, ROSA].forEach((v, i) => { d = cargar(d, [{ ...v, Fecha: '2026-08-29' }, { ...v, NroDoc: `${10 + i}`, Fecha: '2026-09-05' }], SEMANA_2(i)); });
  return d;
};

test('el vendedor cuyo archivo falta esta semana queda por confirmar y va primero', () => {
  const d = dosSemanas();
  const r = avancePorVendedor(d, d.periodos[0]);
  assert.equal(r.hasta, '2026-09-05');
  assert.equal(r.porConfirmar, 1);
  assert.deepEqual([r.vendedores[0].codigo, r.vendedores[0].ultima, r.vendedores[0].cargado], ['05', '2026-08-29', SEMANA_1(1)]);
  assert.deepEqual(situaciones(d), { '02': 'al-dia', '05': 'por-confirmar', '07': 'al-dia' });
});

test('si su archivo llegó el mismo día que los demás, se sabe que no vendió', () => {
  const d = cargar(dosSemanas(), [{ ...LUIS, Fecha: '2026-08-29', Precio: 11 }], SEMANA_2(3));
  assert.equal(situaciones(d)['05'], 'al-dia');
});

test('"No vendió" vale hasta que lleguen ventas suyas o los demás avancen otra semana', () => {
  let d = dosSemanas();
  d = marcarSinVentas(ID, '05', { ultima: '2026-08-29', hasta: '2026-09-05' })(d);
  assert.equal(situaciones(d)['05'], 'no-vendio');
  assert.equal(situaciones(marcarSinVentas(ID, '05')(d))['05'], 'por-confirmar');
  assert.equal(situaciones(cargar(d, [{ ...LUIS, NroDoc: '20', Fecha: '2026-09-04' }], SEMANA_2(5)))['05'], 'al-dia');
  assert.equal(situaciones(cargar(d, [{ ...ANA, NroDoc: '30', Fecha: '2026-09-12' }], SEMANA_3(1)))['05'], 'por-confirmar');
});

test('un activo sin ventas se confirma; quien salió antes de esa fecha, no', () => {
  const d = cargar(vacio(vendedor('02', 'Ana Demo'), vendedor('05', 'Luis Demo'), vendedor('07', 'Rosa Demo', { fechaSalida: '2026-08-25' }), vendedor('09', 'Juan Demo', { estado: 'retirado' })), [{ ...ANA, Fecha: '2026-09-05' }], SEMANA_1(0));
  assert.deepEqual(situaciones(d), { '02': 'al-dia', '05': 'por-confirmar', '07': 'al-dia' });
  assert.deepEqual(avancePorVendedor(vacio(), vacio().periodos[0]), { hasta: null, vendedores: [], porConfirmar: 0 });
});

test('los archivos de un día cuentan como una carga y se deshacen juntos', () => {
  let d = vacio();
  for (let i = 0; i < 8; i += 1) d = cargar(d, [{ NroDoc: `${i}`, cdVend: `${20 + i}` }], SEMANA_1(i));
  const antes = d;
  for (let i = 0; i < 8; i += 1) d = cargar(d, [{ NroDoc: `${i}`, cdVend: `${20 + i}`, Precio: 11 }, { NroDoc: `${50 + i}`, cdVend: `${20 + i}` }], SEMANA_2(i));
  assert.equal(cargasRecientes(d.periodos).length, 16);
  const [ultimo, primero] = cargasPorDia(cargasRecientes(d.periodos));
  assert.equal(ultimo.cargas.length, 8);
  assert.equal(cargasDelFiltro(d.periodos[0], ultimo.dia).length, 8);
  const ids = ultimo.cargas.map((c) => c.id);
  const r = compararDeshacerVarias(d, ID, ids);
  assert.deepEqual([r.impedimento, r.salen.length, r.vuelven.length], [null, 8, 8]);
  const final = deshacerCargas(ID, ids)(d);
  assert.deepEqual(final.periodos[0].lineas.map((l) => [l.id, l.precioVenta]), antes.periodos[0].lineas.map((l) => [l.id, l.precioVenta]));
  assert.equal(final.periodos[0].cargas.length, 8);
  // El primer día no se deshace mientras siga el segundo.
  assert.equal(compararDeshacerVarias(d, ID, primero.cargas.map((c) => c.id)).impedimento, IMPEDIMENTO.POSTERIOR);
  assert.equal(deshacerCargas(ID, primero.cargas.map((c) => c.id))(d), d);
});

test('una venta que cambia en dos archivos del día vuelve al dato que tenía antes del primero', () => {
  let d = cargar(vacio(), [ANA], SEMANA_1(0));
  d = cargar(d, [{ ...ANA, Precio: 11 }], SEMANA_2(0));
  d = cargar(d, [{ ...ANA, Precio: 12 }], SEMANA_2(1));
  const r = compararDeshacerVarias(d, ID, [SEMANA_2(0), SEMANA_2(1)]);
  assert.deepEqual(r.vuelven.map((v) => [v.antes.precioVenta, v.despues.precioVenta]), [[1200, 1000]]);
});
