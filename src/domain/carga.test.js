import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { aplicarCarga, cargasRecientes, compararCarga, esDeCarga, leerHojasSieerp, periodosDeVentas, totalesPorVendedor, ventasQueCambian } from './carga.js';
import { configPredeterminada } from './reglas.js';
import { periodoPorId } from './periodo.js';

const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const fila = (x = {}) => {
  const f = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'P1', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return COLUMNAS.map((c) => (c === 'Total' ? f.Cantidad * f.Precio : f[c]));
};
const leer = (...filas) => {
  const r = leerHojasSieerp([{ data: [COLUMNAS, ...filas.map(fila)] }]);
  assert.deepEqual(r.errores, []);
  return r.lineas;
};
const datosCon = (lineas = [], extra = {}) => ({
  vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }],
  periodos: [{ ...periodoPorId('2026-09'), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas, ...extra }],
  historial: [],
});
const cargar = (datos, lineas, opciones) => aplicarCarga('2026-09', compararCarga(datos, datos.periodos.find((p) => p.id === '2026-09'), lineas), opciones, '2026-09-10T10:00:00Z')(datos);
const lineasDe = (datos) => datos.periodos.find((p) => p.id === '2026-09').lineas;

test('encuentra los encabezados aunque haya títulos encima y numera las filas del Excel', () => {
  const r = leerHojasSieerp([{ data: [['Reporte'], [null], COLUMNAS, fila(), fila({ Cantidad: 'x' })] }, { data: [['Notas']] }]);
  assert.equal(r.lineas.length, 1);
  assert.equal(r.lineas[0].filaOrigen, 4);
  assert.equal(r.errores[0].fila, 5);
});

test('rechaza archivos sin ventas, sin columnas o con varias hojas de ventas', () => {
  assert.match(leerHojasSieerp([{ data: [['a']] }]).errores[0].mensaje, /no tiene las columnas/);
  assert.match(leerHojasSieerp([{ data: [COLUMNAS] }]).errores[0].mensaje, /ninguna venta/);
  assert.match(leerHojasSieerp([{ data: [COLUMNAS, fila()] }, { data: [COLUMNAS, fila()] }]).errores[0].mensaje, /2 hojas/);
});

test('cargar dos veces el mismo archivo no repite ventas', () => {
  const lineas = leer({}, { NroDoc: '2' });
  const d = cargar(datosCon(), lineas);
  const c = compararCarga(d, d.periodos[0], lineas);
  assert.equal(c.iguales, 2);
  assert.equal(ventasQueCambian(c, { incluirOtrasFechas: true, excluirAusentes: true }), 0);
  assert.equal(lineasDe(cargar(d, lineas)).length, 2);
});

test('la carga semanal separa nuevas, cambiadas e iguales', () => {
  const d = cargar(datosCon(), leer({}, { NroDoc: '2' }));
  const c = compararCarga(d, d.periodos[0], leer({}, { NroDoc: '2', Precio: 12 }, { NroDoc: '3' }));
  assert.deepEqual([c.nuevas.length, c.cambiadas.length, c.iguales], [1, 1, 1]);
  assert.deepEqual(c.cambiadas[0].campos, ['precioVenta', 'total']);
});

test('una carga conserva lo corregido a mano y devuelve a revisión lo que cambió en SIEERP', () => {
  let d = cargar(datosCon(), leer({}, { NroDoc: '2' }));
  d = { ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map((l) => ({ ...l, revisada: true, correccion: { precioReal: 900 } })) })) };
  const [igual, cambiada] = lineasDe(cargar(d, leer({}, { NroDoc: '2', Precio: 12 })));
  assert.deepEqual(igual.correccion, { precioReal: 900 });
  assert.equal(igual.revisada, true);
  assert.deepEqual(cambiada.correccion, { precioReal: 900 });
  assert.equal(cambiada.precioVenta, 1200);
  assert.equal('revisada' in cambiada, false);
});

test('el mismo producto repetido en otro orden no cuenta como cambio', () => {
  const d = cargar(datosCon(), leer({ Cantidad: 1 }, { Cantidad: 5 }));
  const c = compararCarga(d, d.periodos[0], leer({ Cantidad: 5 }, { Cantidad: 1 }, { Cantidad: 7 }));
  assert.deepEqual([c.iguales, c.cambiadas.length, c.nuevas.length], [2, 0, 1]);
  assert.equal(c.nuevas[0].id.at(-1), '3');
});

test('las ventas de otras fechas se separan y solo entran si se pide', () => {
  const lineas = leer({}, { NroDoc: '2', Fecha: '2026-10-05' });
  assert.deepEqual(periodosDeVentas(lineas).map((p) => p.id), ['2026-10', '2026-09']);
  assert.equal(lineasDe(cargar(datosCon(), lineas)).length, 1);
  assert.equal(lineasDe(cargar(datosCon(), lineas, { incluirOtrasFechas: true })).length, 2);
});

test('una venta cargada en otro periodo no se repite', () => {
  const lineas = leer({});
  const d = datosCon();
  d.periodos.unshift({ ...periodoPorId('2026-08'), lineas, productos: [], config: configPredeterminada() });
  const c = compararCarga(d, d.periodos[1], lineas);
  assert.equal(c.enOtroPeriodo.length, 1);
  assert.equal(c.nuevas.length, 0);
});

test('detecta las ventas que ya no figuran, solo de las fechas y vendedores del archivo', () => {
  const d = cargar(datosCon(), leer({}, { NroDoc: '2' }, { NroDoc: '3', cdVend: '05' }, { NroDoc: '4', Fecha: '2026-09-15' }));
  const c = compararCarga(d, d.periodos[0], leer({}));
  assert.deepEqual(c.ausentes.map((l) => l.numero), ['2']);
  assert.equal(lineasDe(cargar(d, leer({}))).some((l) => l.excluida), false);
  const excluida = cargar(d, leer({}), { excluirAusentes: true });
  assert.equal(lineasDe(excluida)[1].excluida, true);
  // Si la venta vuelve a figurar, vuelve a contar.
  const regreso = cargar(excluida, leer({}, { NroDoc: '2' }));
  assert.equal(lineasDe(regreso)[1].excluida, undefined);
  assert.equal(lineasDe(regreso)[1].ausente, undefined);
});

test('una venta excluida a mano sigue excluida aunque cambie en SIEERP', () => {
  let d = cargar(datosCon(), leer({}));
  d = { ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map((l) => ({ ...l, excluida: true })) })) };
  assert.equal(lineasDe(cargar(d, leer({ Precio: 15 })))[0].excluida, true);
});

test('registra vendedores nuevos solo si se pide, y anota la carga', () => {
  const lineas = leer({}, { NroDoc: '2', cdVend: '07', NOMBRE_VENDEDOR: 'LUZ DEMO' });
  assert.equal(cargar(datosCon(), lineas).vendedores.length, 1);
  const d = cargar(datosCon(), lineas, { registrarVendedores: true, archivo: 'ventas.xlsx', persona: 'Marta' });
  assert.deepEqual(d.vendedores[1], { codigo: '07', nombre: 'LUZ DEMO', estado: 'activo' });
  assert.equal(d.periodos[0].cargas[0].nuevas, 2);
  assert.equal(d.historial[0].accion, 'cargar-ventas');
});

test('un cambio informativo se actualiza sin pedir revisión', () => {
  let d = cargar(datosCon(), leer({}));
  d = { ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map((l) => ({ ...l, revisada: true })) })) };
  const [l] = lineasDe(cargar(d, leer({ FPago: 'D DEPOSITO' })));
  assert.equal(l.formaPago, 'D DEPOSITO');
  assert.equal(l.revisada, true);
});

test('totalesPorVendedor suma en céntimos', () => {
  assert.deepEqual(totalesPorVendedor(leer({}, { NroDoc: '2' })), [{ codigo: '02', nombre: 'ANA DEMO', ventas: 2, total: 4000 }]);
});

const conLineas = (d, f) => ({ ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map(f) })) });

test('cada venta recuerda la carga que la trajo y la que la cambió', () => {
  const d = cargar(datosCon(), leer({}));
  assert.equal(lineasDe(d)[0].carga, '2026-09-10T10:00:00Z');
  const [l] = lineasDe(cargar(d, leer({ Precio: 15 })));
  assert.deepEqual(l.cambio, { carga: '2026-09-10T10:00:00Z', campos: [{ campo: 'precioVenta', antes: 1000, despues: 1500 }, { campo: 'total', antes: 2000, despues: 3000 }], porConfirmar: false });
  assert.ok(esDeCarga(l, l.cambio.carga) && !esDeCarga(l, 'otra'));
});

test('una venta revisada o corregida que cambia en SIEERP vuelve a revisión con su corrección y su consulta', () => {
  const estadoDe = (d) => calcularPeriodo(d, d.periodos[0]).lineas[0];
  for (const extra of [{ revisada: true }, { correccion: { comision2: 300 } }]) {
    const d = conLineas(cargar(datosCon(), leer({})), (l) => ({ ...l, ...extra, consulta: { a: 'Gerencia', pregunta: '¿?', cerrada: true } }));
    const l = estadoDe(cargar(d, leer({ Precio: 15 })));
    assert.equal(l.estado, 'por-revisar');
    assert.ok(l.observaciones.includes('CAMBIO_EN_SIEERP'));
    assert.deepEqual(l.correccion, extra.correccion);
    assert.equal(l.consulta.a, 'Gerencia');
  }
  const excluida = conLineas(cargar(datosCon(), leer({})), (l) => ({ ...l, revisada: true, excluida: true }));
  assert.equal(estadoDe(cargar(excluida, leer({ Precio: 15 }))).estado, 'excluida');
});

test('el historial conserva las cinco cargas más recientes de todos los periodos y no toca las ventas', () => {
  const agosto = { ...periodoPorId('2026-08'), estado: 'cerrado', config: configPredeterminada(), montos: {}, productos: [], lineas: leer({ NroDoc: '90', Fecha: '2026-08-01' }), cargas: [{ id: 'vieja', fecha: '2026-08-02T10:00:00Z' }] };
  let d = datosCon();
  d = { ...d, periodos: [agosto, ...d.periodos] };
  for (let i = 1; i <= 6; i += 1) {
    const archivo = leer(...Array.from({ length: i }, (_, k) => ({ NroDoc: String(k + 1) })));
    d = aplicarCarga('2026-09', compararCarga(d, d.periodos[1], archivo), { archivo: `${i}.xlsx` }, `2026-09-0${i}T10:00:00Z`)(d);
    assert.equal(cargasRecientes(d.periodos).length, Math.min(5, i + 1));
  }
  assert.deepEqual(cargasRecientes(d.periodos).map((c) => [c.archivo, c.periodo]), [6, 5, 4, 3, 2].map((i) => [`${i}.xlsx`, '2026-09']));
  assert.deepEqual(d.periodos[0].cargas, []);
  assert.deepEqual(d.periodos[0].lineas, agosto.lineas);
  assert.equal(lineasDe(d).length, 6);
  assert.equal(lineasDe(d)[0].carga, '2026-09-01T10:00:00Z');
});
