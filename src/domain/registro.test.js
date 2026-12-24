import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { datosDemo } from './demo.js';
import { camposParaLista, compararEfecto, leerPegado, revisarFila, vecesInusual, ventasEquivalentes } from './registro.js';
import { completarProducto, corregirLinea, quitarCorreccion } from '../store/mutators.js';

const FILAS = [{ codigo: '01' }, { codigo: '13' }, { codigo: '22' }];
const COLUMNAS = [{ id: 'cuota1' }, { id: 'cuota2' }, { id: 'CELULAR', signo: -1 }];

test('compararEfecto muestra lo que cambia sin tocar los datos', () => {
  const datos = datosDemo();
  const p = datos.periodos.at(-1);
  const calculo = calcularPeriodo(datos, p);
  const l = calculo.lineas.find((x) => x.estado === 'calculada' && x.comision > 0 && x.cantidad >= 1);
  const e = compararEfecto(datos, p.id, calculo, corregirLinea(p.id, l.id, { comision1: l.comisionUnidad + 100, comision2: l.comisionUnidad + 100 }));
  assert.equal(e.ventas, 1);
  assert.ok(e.lineas.get(l.id).comision > l.comision);
  assert.equal(e.comisiones.despues - e.comisiones.antes, e.lineas.get(l.id).comision - l.comision);
  assert.equal(datos.periodos.at(-1).lineas.find((x) => x.id === l.id).correccion, undefined);
});

test('completar un producto resuelve todas sus ventas y conserva las corregidas a mano', () => {
  const base = datosDemo();
  const p = base.periodos.at(-1);
  const sinPrecio = p.productos.find((x) => x.precioBase === null || x.precioBase === undefined);
  const ventas = calcularPeriodo(base, p).lineas.filter((l) => l.codigoProducto === sinPrecio.codigo);
  assert.ok(ventas.length > 1);
  const datos = corregirLinea(p.id, ventas[0].id, { precioReal: 999 })(base);
  const d = completarProducto(p.id, sinPrecio.codigo, { precioBase: 1500 })(datos);
  const despues = calcularPeriodo(d, d.periodos.at(-1)).lineas.filter((l) => l.codigoProducto === sinPrecio.codigo);
  assert.equal(despues.find((l) => l.id === ventas[0].id).precioReal, 999);
  assert.ok(despues.every((l) => !l.observaciones.includes('SIN_PRECIO_REAL')));
  assert.equal(d.periodos[0], datos.periodos[0], 'el periodo anterior no cambia');
});

test('la corrección guarda su motivo y lo pierde al quitarse', () => {
  const datos = { periodos: [{ id: 'p', lineas: [{ id: 'a' }] }] };
  const d = corregirLinea('p', 'a', { precioReal: 100 }, { motivo: 'Precio autorizado', persona: 'Marta' })(datos);
  assert.equal(d.periodos[0].lineas[0].detalleCorreccion.motivo, 'Precio autorizado');
  assert.deepEqual(quitarCorreccion('p', 'a')(d).periodos[0].lineas[0], { id: 'a' });
});

test('camposParaLista descuenta el recargo y respeta el precio al que se vendió', () => {
  const config = { recargos: [{ formaPago: 'T', porcentaje: 5 }] };
  assert.deepEqual(camposParaLista({ precioReal: 4200 }, config, { formaPago: 'T TARJETA', escalon: null }), { precioBase: 4000 });
  assert.deepEqual(camposParaLista({ precioReal: 4200, comision1: 90 }, config, { formaPago: '00 CONTADO', escalon: 'P2' }), { precioTienda: 4200, comision1: 90 });
  assert.deepEqual(camposParaLista({ comision2: 90 }, config, { escalon: 'P1' }), { comision2: 90 });
});

test('completar un producto con cambio de lista escribe en la lista que rige para esa venta', () => {
  const p = { codigo: 'A', precioBase: 100, vigencias: [{ desde: '2026-09-01', precioBase: 110 }] };
  const con = (desde) => completarProducto('p', 'A', { precioBase: 120 }, desde)({ periodos: [{ id: 'p', productos: [p] }] }).periodos[0].productos[0];
  assert.deepEqual([con('2026-09-01').precioBase, con('2026-09-01').vigencias[0].precioBase], [100, 120]);
  assert.deepEqual([con().precioBase, con().vigencias[0].precioBase], [120, 110]);
});

test('revisarFila respeta el tope de un descuento', () => {
  const r = revisarFila({ PROVISION_DEPOSITO: '600' }, {}, { PROVISION_DEPOSITO: 50000 });
  assert.deepEqual([r.valores, r.errores], [{}, { PROVISION_DEPOSITO: 'El máximo es S/ 500.' }]);
});

test('vecesInusual avisa desde cinco veces y calla sin referencia', () => {
  assert.deepEqual(vecesInusual(409500, 4095), { veces: 100, mayor: true });
  assert.equal(vecesInusual(4500, 4095), null);
  assert.equal(vecesInusual(4500, null), null);
  assert.equal(vecesInusual(NaN, 4095), null);
});

test('ventasEquivalentes exige mismo producto, precios y observaciones', () => {
  const v = (id, c) => ({ id, estado: 'por-revisar', codigoProducto: 'A', precioVenta: 10, precioReal: 12, observaciones: ['SOBREPRECIO_NEGATIVO'], ...c });
  const lineas = [v(1), v(2), v(3, { precioVenta: 11 }), v(4, { observaciones: ['ANULADA'] }), v(5, { estado: 'corregida' }), v(6, { codigoProducto: 'B' })];
  assert.deepEqual(ventasEquivalentes(lineas, lineas[0]).map((l) => l.id), [2]);
});

test('leerPegado llena desde la celda elegida y no borra con vacíos', () => {
  const r = leerPegado('180 000\t200 000\r\n\t110 000\r\n', FILAS, COLUMNAS, { fila: 0, columna: 0 });
  assert.equal(r.porCodigo, false);
  assert.deepEqual(r.celdas.map((c) => [c.codigo, c.columna, c.texto]), [['01', 'cuota1', '180 000'], ['01', 'cuota2', '200 000'], ['13', 'cuota2', '110 000']]);
});

test('leerPegado ubica por código, aunque Excel quite los ceros y el orden sea otro', () => {
  const r = leerPegado('22\t-42,00\n1\t−36', FILAS, COLUMNAS, { fila: 2, columna: 2 });
  assert.equal(r.porCodigo, true);
  assert.deepEqual(r.celdas.map((c) => [c.codigo, c.columna, c.texto]), [['22', 'CELULAR', '42,00'], ['01', 'CELULAR', '36']]);
});

test('leerPegado cuenta lo que no tiene lugar', () => {
  assert.equal(leerPegado('1\n2\n3', FILAS, COLUMNAS, { fila: 2, columna: 0 }).sobran, 2);
});

test('leerPegado nunca toma una columna de códigos como montos', () => {
  const r = leerPegado('1\t10\n13\t15\n99\t30', FILAS, COLUMNAS, { fila: 0, columna: 0 });
  assert.deepEqual([r.porCodigo, r.desconocidos, r.celdas.length], [true, ['99'], 2]);
  const repetido = leerPegado('01\t10\n1\t20', FILAS, COLUMNAS, { fila: 0, columna: 0 });
  assert.match(repetido.error, /código repetido/);
  assert.deepEqual(repetido.celdas, []);
  assert.equal(leerPegado('42\t6\n36\t6', FILAS, COLUMNAS, { fila: 0, columna: 0 }).porCodigo, false);
});

test('revisarFila guarda las cuotas juntas y lo demás por separado', () => {
  const actuales = { cuota1: 18000000, cuota2: 20000000 };
  let r = revisarFila({ cuota1: '200 000', CELULAR: '42' }, actuales);
  assert.deepEqual(r.valores, { CELULAR: 4200 });
  assert.match(r.errores.cuota1, /nivel 2/);
  r = revisarFila({ cuota1: '200 000', cuota2: '220 000' }, actuales);
  assert.deepEqual(r.valores, { cuota1: 20000000, cuota2: 22000000 });
  assert.match(revisarFila({ CELULAR: 'cuarenta' }, {}).errores.CELULAR, /monto/);
  assert.match(revisarFila({ cuota2: '1000' }, {}).errores.cuota2, /nivel 1/);
  assert.deepEqual(revisarFila({ cuota1: '', cuota2: '' }, actuales).valores, { cuota1: null, cuota2: null });
});
