// Reglas que confirmó la persona responsable de las comisiones. Todos los datos son inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularLiquidacion, calcularPeriodo, ESTADO_LINEA, saldoAnterior } from './calculo.js';
import { cuotaDelVendedor, diasLaborables, laborablesSegunFechas } from './cuotas.js';
import { evaluar, explicarCalculo, explicarVenta } from './explicacion.js';
import { leerListaInicial } from './listaInicial.js';
import { migrarDatos, nuevoPeriodoDesde } from './listasPrecios.js';
import { OBS } from './observaciones.js';
import { periodoPorId } from './periodo.js';
import { conArrastre, configPredeterminada } from './reglas.js';
import { propios } from './carga.js';
import { seguimientoDelSobreprecio } from './sobreprecio.js';
import { marcarProvis } from '../store/mutators.js';

const producto = (extra = {}) => ({ codigo: '9000100', precioBase: 5000, precioTienda: 4900, precioMinimo: null, comision1: 400, comision2: 600, ...extra });
const venta = (extra = {}) => ({
  id: extra.id ?? 'v1', tipoDoc: 'BV', serie: 'B001', numero: '1', fecha: '2025-12-23', codigoProducto: '9000100', codigoVendedor: '01',
  cantidad: 2, precioVenta: 5000, total: 10000, formaPago: 'D DEPOSITO', estadoSieerp: 'ok', ...extra,
});
const devolucion = (extra = {}) => venta({
  id: 'nc', tipoDoc: 'NC', serie: 'C001', numero: '9', fecha: '2026-01-10', cantidad: -2, total: -10000, refTipoDoc: 'BV', refSerie: 'B001', refNumero: '1', ...extra,
});
const mes = (id, lineas, extra = {}) => ({ ...periodoPorId(id), estado: 'en-revision', config: configPredeterminada(), montos: {}, productos: [producto()], lineas, ...extra });
const datos = (...periodos) => ({ vendedores: [{ codigo: '01', nombre: 'Vendedor Demo' }], periodos });
const lineasDe = (d, p = d.periodos.at(-1)) => new Map(calcularPeriodo(d, p).lineas.map((l) => [l.id, l]));

test('un documento anulado no cuenta para la cuota ni la comisión, y se puede incluir', () => {
  const anulada = venta({ id: 'a', numero: '2', estadoSieerp: 'anulado' });
  const { lineas, liquidaciones: [liq] } = calcularPeriodo(...((d) => [d, d.periodos[0]])(datos(mes('2026-01', [venta(), anulada]))));
  assert.equal(lineas[1].estado, ESTADO_LINEA.EXCLUIDA);
  assert.deepEqual([liq.ventas, liq.comisiones], [10000, 800]);
  const d = datos(mes('2026-01', [venta(), { ...anulada, excluida: false }]));
  assert.equal(calcularPeriodo(d, d.periodos[0]).liquidaciones[0].ventas, 20000);
});

test('una devolución resta lo que se pagó, aunque la lista, el recargo o el precio hayan cambiado', () => {
  const vigencias = [{ desde: '2026-01-05', lista: 'Lista nueva', precioBase: 6000, precioTienda: 5800, comision1: 300 }];
  const d = datos(mes('2026-01', [venta({ formaPago: 'T TARJETA', precioVenta: 5250, total: 10500 }), devolucion({ precioVenta: 5250, total: -10500 })], { productos: [producto({ vigencias })] }));
  const l = lineasDe(d);
  assert.equal(l.get('v1').comision, 800);
  assert.equal(l.get('nc').comision, -800);
  assert.equal(l.get('nc').precioReal, 5250);
  assert.equal(l.get('v1').sobreprecio + l.get('nc').sobreprecio, 0);
  assert.equal(l.get('nc').copiaDe.documento, 'B001-1');
  for (const p of explicarVenta(l.get('nc'))) for (const o of p.operaciones) assert.ok(Math.abs(evaluar(o) - o.resultado.valor) <= 0.5);
});

test('la devolución de una venta de otro periodo copia la comisión y el nivel de ese periodo', () => {
  const antes = mes('2026-01', [venta({ fecha: '2026-01-10', precioVenta: 4900, total: 9800 })]);
  antes.config.cuotas = { '01': [5000, 9000] };
  const ahora = mes('2026-02', [devolucion({ fecha: '2026-01-25', precioVenta: 4900, total: -9800 })], { productos: [producto({ comision1: 100, comision2: 100 })] });
  const d = datos(antes, ahora);
  const nc = lineasDe(d).get('nc');
  assert.equal(nc.nivelComision, 2);
  assert.equal(nc.comision, -1000); // (6,00 - 1,00 por precio de tienda) x 2
  assert.equal(nc.periodoOrigen, '2026-01');
});

test('la devolución de una venta excluida no resta, y una corrección manual manda', () => {
  const l = lineasDe(datos(mes('2026-01', [venta({ excluida: true }), devolucion()]))).get('nc');
  assert.deepEqual([l.comision, l.sobreprecio], [0, 0]);
  assert.equal(lineasDe(datos(mes('2026-01', [venta(), devolucion({ correccion: { comision1: 150 } })]))).get('nc').comision, -300);
});

test('el día en que cambia el precio se usa el más bajo y la venta queda por revisar solo si influye', () => {
  const con = (precioBase, extra) => {
    const vigencias = [{ desde: '2026-01-05', lista: 'Lista nueva', precioBase }];
    return lineasDe(datos(mes('2026-01', [venta({ fecha: '2026-01-05', ...extra })], { productos: [producto({ precioTienda: null, vigencias })] }))).get('v1');
  };
  const sube = con(5500, {});
  assert.equal(sube.precioReal, 5000);
  assert.deepEqual(sube.observaciones, [OBS.CAMBIO_DE_PRECIO]);
  assert.equal(con(4500, { precioVenta: 4500 }).precioReal, 4500);
  assert.deepEqual(con(5500, { precioVenta: 5500 }).observaciones, []);
  assert.deepEqual(con(5500, { fecha: '2026-01-06' }).observaciones, [OBS.SOBREPRECIO_NEGATIVO]);
  assert.deepEqual(con(5500, { fecha: '2026-01-04' }).observaciones, []);
});

test('lo pendiente de otro periodo lleva retención y el saldo en contra se descuenta después', () => {
  const { conceptos } = configPredeterminada();
  const { filas, totalAPagar } = calcularLiquidacion({ lineas: [], conceptos, montos: { CORRECCION_ANTERIOR: 20000, SALDO_ANTERIOR: 3000 } });
  assert.equal(filas.find((f) => f.codigo === 'RETENCION').monto, -10000);
  assert.equal(totalAPagar, 7000);
});

test('los periodos abiertos reciben los conceptos de arrastre y los cerrados conservan los suyos', () => {
  const viejos = () => ({ ...configPredeterminada(), conceptos: configPredeterminada().conceptos.filter((c) => !/ANTERIOR/.test(c.codigo)) });
  const d = migrarDatos({ version: 3, vendedores: [], periodos: [mes('2026-01', [], { config: viejos(), estado: 'cerrado', cierre: {} }), mes('2026-02', [], { config: viejos() })] });
  assert.equal(d.periodos[0].config.conceptos.length, viejos().conceptos.length);
  assert.deepEqual(d.periodos[1].config.conceptos, configPredeterminada().conceptos);
  assert.deepEqual(nuevoPeriodoDesde(d.periodos[0], '2026-03').config.conceptos, configPredeterminada().conceptos);
  assert.deepEqual(conArrastre(configPredeterminada().conceptos), configPredeterminada().conceptos);
});

test('el saldo en contra del periodo anterior solo se propone si ese periodo está cerrado', () => {
  const abierto = mes('2026-01', [venta()], { montos: { '01': { PRESTAMO: 60000 } } });
  const actual = mes('2026-02', []);
  assert.equal(saldoAnterior(datos(abierto, actual), actual, '01'), 0);
  assert.equal(saldoAnterior(datos({ ...abierto, estado: 'cerrado' }, actual), actual, '01'), 400 - 60000);
});

test('la cuota se puede calcular con días laborables', () => {
  const p = { ...periodoPorId('2026-01'), config: { cuotas: { '01': [10000000] } } }; // del 22 de diciembre al 21 de enero
  assert.equal(diasLaborables(p), 27);
  assert.equal(laborablesSegunFechas({ fechaIngreso: '2026-01-05' }, p), 15);
  const c = cuotaDelVendedor({ ...p, ajustesCuota: { '01': { dias: 13, diasBase: 26 } } }, '01', {});
  assert.deepEqual([c.cuotas[0], c.diasPeriodo, c.laborables], [5000000, 26, true]);
});

test('la comisión de las ventas PR del Excel se guarda como comisión Provis', () => {
  const cab = ['Tdoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Unidad', 'FPago', 'Linea', 'Marca', 'Est', 'PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];
  const fila = (c1, obs) => ['BV', '2026-01-05', '9000100', 'Producto Demo', 'UND', 'D DEPOSITO', 'L', 'M', 'ok', 50, c1, null, null, null, obs];
  const leer = (...filas) => leerListaInicial([{ data: [cab, ...filas, ['CUOTA 1']] }]).productos[0];
  const veces = (n, ...f) => Array.from({ length: n }, () => fila(...f));
  const pagaCero = leer(...veces(3, 0), ...veces(3, 2, 'PR'));
  assert.deepEqual([pagaCero.sinComision, pagaCero.comision1, pagaCero.comisionProvis], [true, null, 200]);
  assert.equal(leer(...veces(3, 2), ...veces(3, 2, 'PR')).comisionProvis, undefined, 'si es igual a la Comisión 1 no se repite');
});

const provisDe = (ventas, extra = {}) => {
  const d = datos(mes('2026-01', ventas, { config: { ...configPredeterminada(), cuotas: { '01': [100000, 200000] } }, ...extra }));
  const { lineas, liquidaciones: [liq] } = calcularPeriodo(d, d.periodos[0]);
  return { d, lineas, liq, monto: (codigo) => liq.filas.find((f) => f.codigo === codigo).monto };
};
const deRegalo = (n, extra = {}) => venta({ id: `p${n}`, numero: `9${n}`, precioVenta: 0, total: 0, provis: true, revisada: true, ...extra });

test('una venta Provis paga su comisión completa aunque no se llegue a la cuota, sin retención', () => {
  const { lineas, liq, monto } = provisDe([venta(), deRegalo(1)]);
  assert.deepEqual(lineas.map((l) => l.comision), [0, 800]);
  assert.deepEqual([liq.nivelCuota, liq.provis.deposito, liq.comisiones], [0, 800, 800]);
  assert.deepEqual(['PROVISION_DEPOSITO', 'SUBTOTAL', 'RETENCION', 'TOTAL_A_PAGAR'].map(monto), [-800, 0, 0, 0].map((x) => x + 0));
  assert.match(explicarVenta(lineas[1])[1].texto, /venta Provis/);
});

test('a S/ 0,01 una venta Provis vale lo mismo que a cero', () => {
  const { lineas: [l] } = provisDe([deRegalo(1, { precioVenta: 1, total: 2 })]);
  assert.deepEqual([l.comision, l.sobreprecio, l.precioReal], [800, 0, null]);
});

test('la tarjeta Provis recibe hasta S/ 500 y el exceso solo se paga con la cuota alcanzada', () => {
  const muchas = deRegalo(1, { cantidad: 150 }); // S/ 600 de comisión Provis
  const sin = provisDe([venta(), muchas]);
  assert.deepEqual([sin.liq.provis.deposito, sin.liq.provis.exceso, sin.monto('TOTAL_A_PAGAR')], [50000, 10000, 0]);
  const con = provisDe([venta({ cantidad: 20, total: 100000 }), muchas]);
  assert.deepEqual([con.liq.nivelCuota, con.liq.comisiones, con.monto('SUBTOTAL'), con.monto('TOTAL_A_PAGAR')], [1, 68000, 18000, 9000]);
  for (const { liq, lineas } of [sin, con]) for (const p of explicarCalculo(liq, lineas)) for (const o of p.operaciones) assert.ok(Math.abs(evaluar(o) - o.resultado.valor) <= 0.5, p.id);
});

test('un monto Provis escrito a mano reemplaza al de las ventas, y al vaciarlo vuelve', () => {
  const con = (PROVISION_DEPOSITO) => provisDe([venta({ cantidad: 20, total: 100000 }), deRegalo(1)], { montos: { '01': { PROVISION_DEPOSITO } } }).liq.provis;
  assert.deepEqual([con(300).deposito, con(300).manual, con(null).deposito], [300, true, 800]);
});

test('una venta Provis sin comisión en la lista sigue por revisar hasta completarla', () => {
  const productos = [producto({ comision1: null, comision2: null, sinComision: true })];
  const [l] = provisDe([deRegalo(1)], { productos }).lineas;
  assert.equal(l.estado, ESTADO_LINEA.POR_REVISAR);
  assert.ok(l.observaciones.includes(OBS.SIN_COMISION_CONFIGURADA));
  assert.equal(provisDe([deRegalo(1)], { productos: [{ ...productos[0], comisionProvis: 300 }] }).lineas[0].comision, 600);
});

test('marcar una venta como Provis se conserva al cargar otra vez y se puede quitar', () => {
  const d = datos(mes('2026-01', [deRegalo(1, { provis: undefined, revisada: undefined })]));
  const con = marcarProvis('2026-01', 'p1')(d).periodos[0].lineas[0];
  assert.deepEqual([con.provis, con.revisada, propios(con).provis], [true, true, true]);
  const sin = marcarProvis('2026-01', 'p1', false)(marcarProvis('2026-01', 'p1')(d)).periodos[0].lineas[0];
  assert.deepEqual(['provis' in sin, sin.revisada], [false, false]);
});

test('un vendedor sin cuota gana la Comisión 1 y no queda como cuota pendiente', () => {
  const p = mes('2026-01', [venta()], { ajustesCuota: { '01': { sinCuota: true } } });
  const [liq] = calcularPeriodo(datos(p), p).liquidaciones;
  assert.deepEqual([liq.cuota.sinCuota, liq.comisiones], [true, 800]);
  const conCuota = { ...p, config: { ...p.config, cuotas: { '01': [100000] } } };
  assert.equal(cuotaDelVendedor(conCuota, '01').sinCuota, false, 'la cuota registrada manda');
});

test('el seguimiento del sobreprecio cubre primero con el mismo documento y suma lo mismo que la liquidación', () => {
  const l = (id, numero, fecha, sobreprecio) => ({ id, tipoDoc: 'BV', serie: 'B001', numero, fecha, sobreprecio });
  const s = seguimientoDelSobreprecio([l('a', '1', '2026-01-02', 300), l('b', '2', '2026-01-03', -500), l('c', '2', '2026-01-03', 200), l('d', '3', '2026-01-04', -100), l('e', '4', '2026-01-05', null)]);
  assert.deepEqual(s.ventas.map((v) => [v.linea.id, v.fuentes.map((f) => [f.linea.id, f.monto]), v.porDescontar]), [['b', [['c', 200], ['a', 300]], 0], ['d', [], 100]]);
  assert.deepEqual([s.aFavor, s.enContra, s.compensado, s.porDescontar], [500, 600, 500, 100]);
});
