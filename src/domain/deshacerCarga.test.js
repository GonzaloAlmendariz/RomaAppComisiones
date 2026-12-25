import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { aplicarCarga, compararCarga, leerHojasSieerp } from './carga.js';
import { compararDeshacer, deshacerCarga, IMPEDIMENTO } from './deshacerCarga.js';
import { leerHistorial } from './historial.js';
import { configPredeterminada } from './reglas.js';
import { periodoPorId } from './periodo.js';

const COLUMNAS = ['Emp', 'PUNTO_DE_VENTA', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const fila = (x = {}) => {
  const f = { Emp: '003', PUNTO_DE_VENTA: 'CENTRO', Tdoc: 'BV', Serie: 'B001', NroDoc: '1', Fecha: '2026-09-01', Codigo: 'P1', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return COLUMNAS.map((c) => (c === 'Total' ? f.Cantidad * f.Precio : f[c]));
};
const leer = (...filas) => {
  const r = leerHojasSieerp([{ data: [COLUMNAS, ...filas.map(fila)] }]);
  assert.deepEqual(r.errores, []);
  return r.lineas;
};
const ID = '2026-09';
const [A, B, C] = ['2026-09-10T10:00:00Z', '2026-09-11T10:00:00Z', '2026-09-12T10:00:00Z'];
const vacio = () => ({
  vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }],
  periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [] }],
  historial: [],
});
const periodo = (d) => d.periodos.find((p) => p.id === ID);
const cargar = (d, filas, cuando, opciones = {}) => aplicarCarga(ID, compararCarga(d, periodo(d), leer(...filas)), { archivo: 'v.xlsx', ...opciones }, cuando)(d);
const venta = (d, numero) => periodo(d).lineas.find((l) => l.numero === numero);
const editar = (d, numero, campos) => ({ ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map((l) => (l.numero === numero ? { ...l, ...campos } : l)) })) });
// filaOrigen es la fila del último Excel leído: no describe la venta y no se restaura.
const sinFila = (d) => periodo(d).lineas.map(({ filaOrigen: _, ...l }) => l);

test('deshacer una carga sin decisiones posteriores deja el periodo como estaba', () => {
  let antes = cargar(vacio(), [{}, { NroDoc: '2' }, { NroDoc: '3' }, { NroDoc: '4' }, { NroDoc: '5' }], A);
  antes = editar(antes, '1', { revisada: true });
  antes = editar(antes, '2', { correccion: { precioReal: 900 }, detalleCorreccion: { motivo: 'x' } });
  antes = editar(antes, '5', { excluida: true });
  const despues = cargar(antes, [{ Precio: 12 }, { NroDoc: '2', Precio: 13 }, { NroDoc: '3', PUNTO_DE_VENTA: 'NORTE' }, { NroDoc: '5', Precio: 9 }, { NroDoc: '6', cdVend: '77', NOMBRE_VENDEDOR: 'LUZ DEMO' }], B, { ausentes: 'excluir', registrarVendedores: true });
  assert.equal(venta(despues, '1').revisada, undefined);
  assert.equal(venta(despues, '4').ausente, true);
  assert.equal(despues.vendedores.length, 2);

  const r = compararDeshacer(despues, ID, B);
  assert.equal(r.impedimento, null);
  assert.deepEqual([r.salen.length, r.decididas.length, r.vuelven.length, r.incluidas.length, r.informativas, r.vendedores.length, r.porConfirmar], [1, 0, 3, 1, 1, 1, 0]);

  const final = deshacerCarga(ID, B, C)(despues);
  assert.deepEqual(sinFila(final), sinFila(antes));
  assert.deepEqual(final.vendedores, antes.vendedores);
  assert.deepEqual(periodo(final).cargas.map((c) => c.id), [A]);
  assert.equal(calcularPeriodo(final, periodo(final)).totalAPagar, calcularPeriodo(antes, periodo(antes)).totalAPagar);
});

test('lo decidido en una venta que sale se guarda y vuelve cuando se carga de nuevo', () => {
  let d = cargar(vacio(), [{}, { NroDoc: '2' }, { NroDoc: '3' }], A);
  d = editar(d, '1', { revisada: true });
  d = editar(d, '2', { correccion: { precioReal: 900 }, revisada: true });
  d = editar(d, '3', { consulta: { a: 'Vendedor', pregunta: '¿Es correcto?' } });
  const r = compararDeshacer(d, ID, A);
  assert.deepEqual([r.salen.length, r.decididas.length], [3, 3]);
  d = deshacerCarga(ID, A, B)(d);
  assert.equal(periodo(d).lineas.length, 0);
  assert.equal(periodo(d).retiradas.length, 3);

  d = cargar(d, [{}, { NroDoc: '2', Precio: 11 }], C);
  assert.equal(venta(d, '1').revisada, true);
  assert.equal(venta(d, '1').cambio, undefined);
  // Llegó con otro precio: conserva la corrección y pide confirmarla.
  assert.deepEqual(venta(d, '2').correccion, { precioReal: 900 });
  assert.equal(venta(d, '2').revisada, undefined);
  assert.equal(venta(d, '2').cambio.porConfirmar, true);
  assert.deepEqual(periodo(d).retiradas.map((l) => l.numero), ['3']);
  assert.ok(periodo(d).lineas.every((l) => l.carga === C));

  // Deshacer y cargar otra vez no repite lo guardado.
  d = deshacerCarga(ID, C, '2026-09-13T10:00:00Z')(d);
  assert.deepEqual(periodo(d).retiradas.map((l) => l.numero).sort(), ['1', '2', '3']);
});

test('una venta decidida después de la carga recupera sus datos, conserva la decisión y se confirma', () => {
  let d = cargar(vacio(), [{}, { NroDoc: '2' }, { NroDoc: '3' }], A);
  d = editar(d, '3', { revisada: true });
  d = cargar(d, [{ Precio: 12 }, { NroDoc: '2', Precio: 13 }, { NroDoc: '3', Precio: 14 }], B);
  d = editar(d, '1', { correccion: { precioReal: 800 }, revisada: true });
  d = editar(d, '2', { revisada: true });
  d = editar(d, '3', { revisada: true });
  const r = compararDeshacer(d, ID, B);
  assert.deepEqual([r.porConfirmar, r.sinMarca], [1, 1]);
  d = deshacerCarga(ID, B, C)(d);
  const [uno, dos, tres] = ['1', '2', '3'].map((n) => venta(d, n));
  assert.equal(uno.precioVenta, 1000);
  assert.deepEqual(uno.correccion, { precioReal: 800 });
  assert.equal(uno.revisada, undefined);
  assert.deepEqual([uno.cambio.deshecha, uno.cambio.porConfirmar, uno.cambio.campos[0].antes, uno.cambio.campos[0].despues], [true, true, 1200, 1000]);
  assert.equal(calcularPeriodo(d, periodo(d)).lineas.find((l) => l.numero === '1').estado, 'por-revisar');
  // La marca que se puso viendo los datos de la carga no vale para los anteriores. La que ya tenía, sí.
  assert.deepEqual([dos.precioVenta, dos.revisada], [1000, undefined]);
  assert.deepEqual([tres.precioVenta, tres.revisada, tres.cambio], [1000, true, undefined]);
});

test('una venta ausente que se incluyó a mano queda como está, y una que reapareció vuelve a excluirse', () => {
  let d = cargar(vacio(), [{}, { NroDoc: '2' }, { NroDoc: '3' }], A);
  d = cargar(d, [{}], B, { ausentes: 'excluir' });
  assert.equal(venta(d, '2').ausente, true);
  const { excluida: _, ausente: __, ...incluida } = venta(d, '2');
  const manual = { ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map((l) => (l.numero === '2' ? incluida : l)) })) };
  assert.equal(compararDeshacer(manual, ID, B).incluidas.length, 1);

  const vuelve = cargar(d, [{}, { NroDoc: '2' }], C);
  assert.equal(venta(vuelve, '2').excluida, undefined);
  const final = deshacerCarga(ID, C, '2026-09-13T10:00:00Z')(vuelve);
  assert.deepEqual(sinFila(final), sinFila(d));
});

test('un periodo cerrado, una carga con otra posterior y una de una versión anterior no se deshacen', () => {
  let d = cargar(vacio(), [{}], A);
  d = cargar(d, [{}, { NroDoc: '2' }], B);
  const con = (campos) => ({ ...d, periodos: d.periodos.map((p) => ({ ...p, ...campos })) });
  const antigua = con({ cargas: periodo(d).cargas.map(({ deshacer: _, ...c }) => c) });
  for (const [datos, carga, motivo] of [[con({ estado: 'cerrado' }), B, IMPEDIMENTO.CERRADO], [d, A, IMPEDIMENTO.POSTERIOR], [antigua, B, IMPEDIMENTO.SIN_DATOS]]) {
    const r = compararDeshacer(datos, ID, carga);
    assert.equal(r.impedimento, motivo);
    assert.equal(deshacerCarga(ID, carga)(datos), datos);
  }
  assert.equal(compararDeshacer(d, ID, A).posterior.id, B);
  assert.equal(compararDeshacer(d, ID, 'otra'), null);
  // Deshecha la posterior, la anterior ya se puede deshacer.
  assert.equal(compararDeshacer(deshacerCarga(ID, B, C)(d), ID, A).impedimento, null);
});

test('un vendedor agregado por la carga se queda si se completó su ficha o tiene cuota', () => {
  const d = cargar(vacio(), [{ cdVend: '77', NOMBRE_VENDEDOR: 'LUZ DEMO' }], A, { registrarVendedores: true });
  const editado = { ...d, vendedores: d.vendedores.map((v) => (v.codigo === '77' ? { ...v, fechaIngreso: '2026-08-01' } : v)) };
  const conCuota = { ...d, periodos: d.periodos.map((p) => ({ ...p, config: { ...p.config, cuotas: { 77: [100, 200] } } })) };
  assert.deepEqual([d, editado, conCuota].map((x) => deshacerCarga(ID, A, B)(x).vendedores.length), [1, 2, 2]);
});

test('el historial de cambios registra la carga deshecha', () => {
  const [fila1] = leerHistorial(deshacerCarga(ID, A, B)(cargar(vacio(), [{}, { NroDoc: '2' }], A)));
  assert.equal(fila1.titulo, 'Carga de ventas deshecha');
  assert.deepEqual(fila1.notas, ['Archivo v.xlsx.', '2 ventas retiradas.']);
  assert.equal(fila1.destino.modulo, 'carga');
});

test('con un archivo por vendedor, una carga se deshace aunque después se cargaran otros vendedores', () => {
  const luz = { cdVend: '77', NOMBRE_VENDEDOR: 'LUZ DEMO', NroDoc: '7' };
  let d = cargar(vacio(), [{}], A);
  d = cargar(d, [luz], B);
  assert.equal(compararDeshacer(d, ID, A).impedimento, null);
  const sinAna = deshacerCarga(ID, A, C)(d);
  assert.deepEqual(periodo(sinAna).lineas.map((l) => l.codigoVendedor), ['77']);
  assert.deepEqual(periodo(sinAna).cargas.map((c) => c.id), [B]);
  // Si la posterior trajo ventas del mismo vendedor, primero se deshace esa.
  assert.equal(compararDeshacer(cargar(d, [{ NroDoc: '3' }], C), ID, A).impedimento, IMPEDIMENTO.POSTERIOR);
});

test('cargar otra vez y deshacer conservan el motivo, el cliente confirmado y lo descartado como Provis', () => {
  const propios = { revisada: true, noProvis: true, clienteCuenta: true, motivoDecision: { motivo: 'Autorizado por gerencia' } };
  const suyos = (l) => Object.fromEntries(['noProvis', 'clienteCuenta', 'motivoDecision'].map((c) => [c, l[c]]));
  const { revisada: _, ...esperados } = propios;
  const antes = editar(cargar(vacio(), [{}], A), '1', propios);
  const despues = cargar(antes, [{ Precio: 12 }], B);
  assert.deepEqual(suyos(venta(despues, '1')), esperados);
  assert.deepEqual(suyos(venta(deshacerCarga(ID, B, C)(despues), '1')), esperados);
});
