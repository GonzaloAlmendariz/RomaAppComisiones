import test from 'node:test';
import assert from 'node:assert/strict';
import { aFechaIso, leerCargaSieerp } from './sieerp.js';

const fila = (extra = {}) => ({
  Emp: '003', PUNTO_DE_VENTA: 'TIENDA DEMO', Tdoc: 'BV', Serie: 'B002', NroDoc: '0000101',
  Fecha: new Date(2025, 11, 22), Codigo: '9000034', 'Descripcion del Articulo': 'PEGAMENTO 25KG DEMO',
  Unidad: 'UND', Cantidad: 10, Precio: 27.9, Total: 279, cdVend: '01', NOMBRE_VENDEDOR: 'VENDEDOR DEMO', Est: 'ok',
  ...extra,
});

test('normaliza una fila válida a céntimos y fecha ISO', () => {
  const { lineas, errores } = leerCargaSieerp([fila()]);
  assert.deepEqual(errores, []);
  assert.equal(lineas[0].fecha, '2025-12-22');
  assert.equal(lineas[0].precioVenta, 2790);
  assert.equal(lineas[0].total, 27900);
  assert.equal(lineas[0].descripcion, 'PEGAMENTO 25KG DEMO');
  assert.equal(lineas[0].id, '003|BV|B002|0000101|9000034|1');
});

test('numera el mismo producto repetido en un documento', () => {
  const { lineas } = leerCargaSieerp([fila(), fila()]);
  assert.deepEqual(lineas.map((l) => l.id.at(-1)), ['1', '2']);
});

test('salta encabezados repetidos y filas de subtotal', () => {
  const { lineas, errores } = leerCargaSieerp([fila(), { Tdoc: 'Tdoc' }, { Total: 1000 }]);
  assert.equal(lineas.length, 1);
  assert.deepEqual(errores, []);
});

test('rechaza el archivo completo si falta una columna obligatoria', () => {
  const { lineas, errores } = leerCargaSieerp([{ Tdoc: 'BV' }]);
  assert.equal(lineas.length, 0);
  assert.ok(errores.some((e) => e.columna === 'cdVend'));
});

test('informa fila y columna del dato inválido', () => {
  const { lineas, errores } = leerCargaSieerp([fila({ Cantidad: 'diez' })], { primeraFila: 3 });
  const { serie, numero, codigoProducto } = errores[0].venta;
  assert.deepEqual([serie, numero, codigoProducto], ['B002', '0000101', '9000034']);
  delete errores[0].venta;
  assert.equal(lineas.length, 0);
  assert.deepEqual(errores[0], { fila: 3, columna: 'Cantidad', mensaje: 'La cantidad no es un número: "diez". Escribe solo la cifra, por ejemplo 10 o 8.64.' });
});

test('una fecha de Excel conserva su día en la hora de Lima', () => {
  const zona = process.env.TZ;
  process.env.TZ = 'America/Lima';
  try {
    assert.equal(aFechaIso(new Date(Date.UTC(2025, 11, 22))), '2025-12-22');
    assert.equal(aFechaIso(new Date(2025, 11, 22)), '2025-12-22');
  } finally {
    if (zona === undefined) delete process.env.TZ; else process.env.TZ = zona;
  }
});

test('aFechaIso acepta los formatos habituales', () => {
  assert.equal(aFechaIso('22/12/2025'), '2025-12-22');
  assert.equal(aFechaIso('2025-12-22T00:00:00'), '2025-12-22');
  assert.equal(aFechaIso(46013), '2025-12-22');
  assert.equal(aFechaIso('mañana'), null);
});
