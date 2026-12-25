import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { hojasDeExcelAnterior } from './ejemplo.js';
import { leerPagosDeExcel, periodosDelExcel } from './excelAnterior.js';
import { datosPractica, MOMENTO } from './practica.js';

const datos = datosPractica(MOMENTO.REVISADO);
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);
const col = (hoja, nombre) => hoja.data[0].indexOf(nombre);
/** Un Excel igual a la app: el de ejemplo sin sus diferencias. */
const iguales = () => {
  const hojas = hojasDeExcelAnterior(calculo);
  return hojas.map((h, i) => {
    const liq = calculo.liquidaciones[i];
    const suyas = calculo.lineas.filter((l) => l.codigoVendedor === liq.codigoVendedor && l.estado !== 'excluida');
    const com = col(h, 'COM');
    const pie = h.data.length - liq.filas.length;
    return { ...h, data: h.data.map((f, n) => (n === 0 ? f : f.with(com, (n < pie ? suyas[n - 1].comision : liq.filas[n - pie].monto) / 100))) };
  });
};

test('cada periodo de la hoja se lee por separado, y un encabezado repetido no lo corta', () => {
  const [h] = iguales();
  const fecha = col(h, 'Fecha');
  const antes = h.data.map((f, i) => (i && f[fecha] ? f.with(fecha, '2025-03-01') : f));
  const cortada = h.data.toSpliced(3, 0, h.data[0]);
  const { pagos, sinLeer } = leerPagosDeExcel([{ sheet: 'Uno', data: [['CUOTAS'], ...antes, [null], ...cortada] }]);
  assert.deepEqual(pagos.map((p) => p.periodo), ['2025-03', periodo.id]);
  assert.deepEqual(periodosDelExcel(pagos), [periodo.id, '2025-03']);
  assert.equal(pagos[0].ventas.length, pagos[1].ventas.length);
  assert.deepEqual(sinLeer, []);
});

test('el total que falta se nombra con su periodo, no con el que se compara', () => {
  const [h] = iguales();
  const fecha = col(h, 'Fecha');
  const antes = h.data.slice(0, -1).map((f, i) => (i && f[fecha] ? f.with(fecha, '2025-03-01') : f));
  const { pagos, sinLeer } = leerPagosDeExcel([{ sheet: 'Uno', data: [...antes, [null], ...h.data] }]);
  assert.deepEqual(pagos.map((p) => p.periodo), [periodo.id]);
  assert.deepEqual(sinLeer, [{ hoja: 'Uno', periodo: '2025-03' }]);
});

test('nombra la hoja que no termina en su total y rechaza otros archivos', () => {
  const [a, b, ...resto] = iguales();
  const { pagos, sinLeer } = leerPagosDeExcel([{ ...a, data: a.data.slice(0, -1) }, b, ...resto]);
  assert.deepEqual(sinLeer, [{ hoja: a.sheet, periodo: periodo.id }]);
  assert.equal(pagos.length, calculo.liquidaciones.length - 1);
  assert.match(leerPagosDeExcel([{ sheet: 'x', data: [['a']] }]).error, /No es un Excel de comisiones/);
  assert.match(leerPagosDeExcel([{ ...a, data: a.data.slice(0, 5) }]).error, /TOTAL A PAGAR/);
});
