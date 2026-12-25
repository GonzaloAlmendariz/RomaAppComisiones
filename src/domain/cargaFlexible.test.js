// Columnas con nombres propios, filas dañadas que quedan pendientes y precios corregidos en el Excel de comisiones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCarga, compararCarga, conPrecioDeExcel, leerHojasSieerp, ventasQueCambian } from './carga.js';
import { columnasRecordadas, recordarColumnas } from './columnasPropias.js';
import { deshacerCarga } from './deshacerCarga.js';
import { conFilasPendientes, descartarFila, filasDanadas, repartirFilas } from './filasPendientes.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';

const ID = '2026-09';
const [A, B, C] = [10, 17, 24].map((d) => `2026-09-${d}T15:00:00.000Z`);
const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago'];
const venta = (x = {}) => {
  const v = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '0000001', Fecha: '2026-09-01', Codigo: '9000001', Cantidad: 2, Precio: 20, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return { ...v, Total: x.Total ?? (Number(v.Cantidad) || 1) * v.Precio };
};
const hoja = (ventas, archivo = 'ventas.xlsx', nombres = COLUMNAS) => ({ archivo, sheet: 'Hoja1', data: [nombres, ...ventas.map((v) => COLUMNAS.map((c) => v[c] ?? null))] });
const inicial = () => ({
  vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }, { codigo: '05', nombre: 'Luz Demo', estado: 'activo' }], historial: [],
  periodos: [{ ...periodoPorId(ID), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas: [] }],
});
const elDe = (d) => d.periodos[0];
const VENTAS = [venta(), venta({ NroDoc: '0000002', cdVend: '05', Cantidad: 3, Fecha: '2026-09-02' }), venta({ NroDoc: '0000003', Precio: 11, Fecha: '2026-09-03' })];

test('una columna con otro nombre se propone por su contenido, y la respuesta vale para los archivos siguientes', () => {
  const nombres = COLUMNAS.map((c) => ({ cdVend: 'Asesor', Total: 'Venta' })[c] ?? c);
  const conocidos = { vendedores: ['02', '05'], productos: ['9000001'] };
  const sin = leerHojasSieerp([hoja(VENTAS, 'v.xlsx', nombres)], { conocidos });
  assert.equal(sin.lineas.length, 0);
  assert.deepEqual(sin.porReconocer.faltan, ['cdVend', 'Total']);
  assert.deepEqual(sin.porReconocer.propuesta, { cdVend: 'Asesor', Total: 'Venta' });
  assert.deepEqual(sin.porReconocer.libres[0], { nombre: 'Venta', ejemplos: ['40', '60', '22'] });
  const d = recordarColumnas({ Asesor: 'cdVend', Venta: 'Total' })(inicial());
  const con = leerHojasSieerp([hoja(VENTAS, 'v.xlsx', nombres)], { columnas: columnasRecordadas(d) });
  assert.deepEqual(con.lineas.map((l) => l.codigoVendedor), ['02', '05', '02']);
  assert.deepEqual(con.recordadas.map((c) => c.nombre).sort(), ['Asesor', 'Venta']);
  assert.deepEqual(leerHojasSieerp([hoja(VENTAS)], { columnas: columnasRecordadas(d) }).recordadas, [], 'con los nombres de SIEERP no hace falta');
});

test('sin una columna que se parezca, no se propone ninguna', () => {
  const nombres = COLUMNAS.map((c) => (c === 'cdVend' ? 'Asesor' : c));
  const r = leerHojasSieerp([hoja(VENTAS, 'v.xlsx', nombres)], { conocidos: { vendedores: ['77'], productos: [] } });
  assert.deepEqual([r.porReconocer.faltan, r.porReconocer.propuesta], [['cdVend'], {}]);
});

const MALA = venta({ NroDoc: '0000009', Cantidad: 'dos', Fecha: '2026-09-04' });
const cargar = (d, ventas, cuando, extra = {}) => {
  const leido = leerHojasSieerp([hoja(ventas)]);
  const r = repartirFilas(d, filasDanadas(leido.errores), d.periodos, ID);
  return aplicarCarga(ID, compararCarga(d, elDe(d), leido.lineas), { filas: r.quedan.get(ID), leidas: leido.lineas, ...extra }, cuando)(d);
};

test('una fila dañada queda pendiente, y sale al llegar corregida o al descartarla', () => {
  const uno = cargar(inicial(), [...VENTAS, MALA], A);
  assert.equal(elDe(uno).lineas.length, 3);
  assert.deepEqual(elDe(uno).filasPendientes.map((f) => [f.venta.numero, f.datos[0].celda, f.carga]), [['0000009', 'G5', A]]);
  assert.equal(elDe(cargar(uno, [...VENTAS, MALA], B)).filasPendientes.length, 1, 'no se repite');
  const corregida = cargar(uno, [...VENTAS, { ...MALA, Cantidad: 2 }], B);
  assert.equal(elDe(corregida).filasPendientes, undefined);
  assert.equal(elDe(deshacerCarga(ID, B)(corregida)).filasPendientes.length, 1, 'al deshacer vuelve a faltar');
  assert.equal(elDe(deshacerCarga(ID, A)(uno)).filasPendientes, undefined);
  const sin = descartarFila(ID, elDe(uno).filasPendientes[0].id, B)(uno);
  assert.equal(elDe(sin).filasPendientes, undefined);
  assert.equal(elDe(cargar(sin, [...VENTAS, MALA], C)).filasPendientes, undefined, 'no se vuelve a pedir');
});

test('las filas dañadas de otros periodos solo se mencionan, y la de una venta ya cargada no queda pendiente', () => {
  const d = cargar(inicial(), VENTAS, A);
  const filas = filasDanadas(leerHojasSieerp([hoja([...VENTAS.slice(1), { ...VENTAS[0], Precio: 'x', Total: 5 }, { ...MALA, Fecha: '2026-03-04' }, { ...MALA, NroDoc: '0000010', Fecha: 'ayer' }])]).errores);
  const r = repartirFilas(d, filas, d.periodos, ID);
  assert.deepEqual([r.yaCargadas, r.deOtros, r.quedan.get(ID)].map((x) => x.map((f) => f.venta.numero)), [['0000001'], ['0000009'], ['0000010']]);
  assert.equal(conFilasPendientes(elDe(d), {}, B), elDe(d));
});

test('se puede conservar el precio de su Excel, y no se vuelve a preguntar mientras SIEERP no cambie', () => {
  const suyo = cargar(inicial(), [{ ...VENTAS[0], Precio: 18, Total: 36 }], A, { deComisiones: true });
  const c = compararCarga(suyo, elDe(suyo), leerHojasSieerp([hoja([VENTAS[0]])]).lineas);
  assert.equal(c.precioDeExcel.length, 1);
  assert.equal(ventasQueCambian(conPrecioDeExcel(c)), 0);
  const d = aplicarCarga(ID, conPrecioDeExcel(c), {}, B)(suyo);
  assert.deepEqual([elDe(d).lineas[0].precioVenta, elDe(d).lineas[0].total], [1800, 3600]);
  assert.equal(compararCarga(d, elDe(d), leerHojasSieerp([hoja([VENTAS[0]])]).lineas).cambiadas.length, 0);
  const otro = compararCarga(d, elDe(d), leerHojasSieerp([hoja([{ ...VENTAS[0], Precio: 25, Total: 50 }])]).lineas);
  assert.equal(otro.precioDeExcel.length, 1, 'con otro precio se pregunta de nuevo');
  assert.equal(elDe(aplicarCarga(ID, otro, {}, C)(d)).lineas[0].precioExcel, undefined);
  assert.equal(elDe(aplicarCarga(ID, c, {}, B)(suyo)).lineas[0].precioVenta, 2000);
});
