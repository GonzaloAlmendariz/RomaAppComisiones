import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { hojasDeExcelAnterior } from './ejemplo.js';
import { compararPagos, leerPagosDeExcel, periodosDelExcel, resumenComparacion } from './excelAnterior.js';
import { datosPractica, MOMENTO } from './practica.js';

const datos = datosPractica(MOMENTO.REVISADO);
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);
const comparar = (hojas) => compararPagos(periodo, calculo, leerPagosDeExcel(hojas).pagos);
const col = (hoja, nombre) => hoja.data[0].indexOf(nombre);
/** Un Excel igual a la app: el de ejemplo sin sus dos diferencias. */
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
const cambiarPie = (hoja, rotulo, monto) => {
  const n = hoja.data.findIndex((f) => f[col(hoja, 'Nombres del Cliente')] === rotulo);
  return { ...hoja, data: hoja.data.with(n, hoja.data[n].with(col(hoja, 'COM'), monto)) };
};

test('un Excel con los mismos pagos coincide con la app', () => {
  const filas = comparar(iguales());
  assert.equal(filas.length, calculo.liquidaciones.length);
  assert.ok(filas.every((f) => f.igual && f.diferencia === 0), JSON.stringify(filas.filter((f) => !f.igual).map((f) => [f.nombre, f.causas])));
  assert.equal(resumenComparacion(filas), `Los ${filas.length} pagos coinciden.`);
});

test('primero van los distintos, cada uno con su causa', () => {
  const filas = comparar(hojasDeExcelAnterior(calculo));
  const distintos = filas.filter((f) => !f.igual);
  assert.equal(distintos.length, 2);
  assert.deepEqual(filas.slice(0, 2), distintos);
  assert.deepEqual(distintos.map((f) => f.causas.map((c) => c.texto)).flat().sort(), ['1 venta con otra comisión', 'Otro monto en "Descuento por celular"']);
  const deVenta = distintos.find((f) => f.distintas.length);
  assert.equal(deVenta.distintas[0].excel, deVenta.distintas[0].app * 2);
  assert.match(resumenComparacion(filas), /pagos coinciden\. Hay 2 por comprobar\.$/);
});

test('la causa distingue otro precio real, ventas que faltan y ventas excluidas', () => {
  const [hoja, ...otras] = iguales();
  const [pv, com] = [col(hoja, 'PV'), col(hoja, 'COM')];
  const n = hoja.data.findIndex((f, i) => i > 0 && f[com] > 5 && f[pv]);
  const con = (data) => comparar([{ ...hoja, data }, ...otras]).find((f) => f.codigo === calculo.liquidaciones[0].codigoVendedor);
  const conTotal = (data, resta) => cambiarPie({ ...hoja, data }, 'TOTAL A PAGAR', calculo.liquidaciones[0].totalAPagar / 100 - resta).data;
  assert.ok(con(conTotal(hoja.data.with(n, hoja.data[n].with(pv, hoja.data[n][pv] + 1).with(com, 0)), 9)).causas.some((c) => c.texto === '1 venta con otro precio real'));
  assert.ok(con(conTotal(hoja.data.toSpliced(n, 1), 9)).causas.some((c) => c.texto === '1 venta que no está en el Excel'));
  const demas = hoja.data[n].with(col(hoja, 'NroDoc'), '9999999');
  assert.ok(con(conTotal(hoja.data.toSpliced(n, 0, demas), -9)).causas.some((c) => c.texto === '1 venta que no está en la app'));
});

test('con otro nivel de cuota, la causa es el nivel y no cada venta', () => {
  const i = calculo.liquidaciones.findIndex((l) => l.nivelCuota === 2);
  const hojas = iguales();
  const h = hojas[i];
  const [marca, com] = [col(h, 'NOMBRE_VENDEDOR'), col(h, 'COM')];
  hojas[i] = { ...h, data: h.data.map((f, n) => (n === 0 ? f : /^CUOTA/.test(f[marca]) ? f.with(marca, 'CUOTA 1') : f.with(com, f[com] / 2))) };
  assert.equal(comparar(hojas).find((f) => f.codigo === calculo.liquidaciones[i].codigoVendedor).causas[0].texto, 'Nivel 2 en la app y nivel 1 en el Excel');
});

test('un Provis pagado dentro del total y una fila con otro nombre se dicen', () => {
  const hojas = iguales();
  const codigo = calculo.liquidaciones[0].codigoVendedor;
  const causas = (h) => comparar([h, ...hojas.slice(1)]).find((f) => f.codigo === codigo).causas.map((c) => c.texto);
  const total = calculo.liquidaciones[0].totalAPagar / 100;
  assert.ok(causas(cambiarPie(cambiarPie(hojas[0], 'PROVIS-DPST', 90), 'TOTAL A PAGAR', total + 90)).includes('El Excel suma la comisión Provis al pago'));
  assert.ok(causas(cambiarPie(cambiarPie(hojas[0], 'XXX', -30), 'TOTAL A PAGAR', total - 30)).includes('Otros montos del Excel'));
});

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
  const filas = compararPagos(periodo, calculo, pagos);
  assert.equal(filas[0].causas[0].texto, 'No está en el Excel');
  assert.match(leerPagosDeExcel([{ sheet: 'x', data: [['a']] }]).error, /No es un Excel de comisiones/);
  assert.match(leerPagosDeExcel([{ ...a, data: a.data.slice(0, 5) }]).error, /TOTAL A PAGAR/);
});

test('un vendedor repetido o que no está en la app también se muestra', () => {
  const hojas = iguales();
  const ajeno = { ...hojas[1], sheet: 'Otra', data: hojas[1].data.map((f, i) => (i && f[col(hojas[1], 'cdVend')] ? f.with(col(hojas[1], 'cdVend'), '888') : f)) };
  const filas = comparar([...hojas, { ...hojas[0], sheet: 'Copia' }, ajeno]);
  assert.deepEqual(filas.filter((f) => f.diferencia === null).map((f) => f.causas[0].texto).sort(), ['Está más de una vez en el Excel', 'No tiene ventas en la app']);
  assert.equal(new Set(filas.map((f) => f.codigo)).size, filas.length);
});
