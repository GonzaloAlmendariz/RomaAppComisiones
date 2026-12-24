import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { libroExcel } from './excel.js';
import { armarReporte } from '../domain/reporte.js';
import { calcularPeriodo } from '../domain/calculo.js';
import { datosDemo } from '../domain/demo.js';

const colores = JSON.parse(readFileSync(new URL('../../design/identity.json', import.meta.url))).tokens.color;
const datos = datosDemo('2026-09');
const periodo = datos.periodos.at(-1);
const reporte = armarReporte({ periodo, calculo: calcularPeriodo(datos, periodo), elaboradoPor: 'Prueba' });

async function leer(r) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await (await libroExcel(r, colores)).arrayBuffer());
  return libro;
}

test('el libro trae resumen, una hoja por vendedor y todas las ventas', async () => {
  const libro = await leer(reporte);
  const nombres = libro.worksheets.map((h) => h.name);
  assert.equal(nombres[0], 'Resumen');
  assert.equal(nombres.at(-1), 'Todas las ventas');
  assert.equal(nombres.length, reporte.vendedores.length + 2);
  assert.ok(nombres.includes('02 Ana Torres Ruiz'));
});

test('la fila de totales del resumen suma con fórmula y el total a pagar cuadra', async () => {
  const hoja = (await leer(reporte)).getWorksheet('Resumen');
  let fila = null;
  hoja.eachRow((r) => { if (r.getCell(1).value === 'Total') fila = r; });
  assert.ok(fila, 'hay fila de totales');
  const encabezado = hoja.getRow(fila.number - reporte.vendedores.length - 1);
  const col = encabezado.values.indexOf('Total a pagar provisional');
  assert.ok(col > 0);
  assert.match(fila.getCell(col).value.formula, /^SUBTOTAL\(9,/);
  const suma = reporte.vendedores.reduce((a, v, i) => a + hoja.getRow(encabezado.number + 1 + i).getCell(col).value, 0);
  assert.equal(Math.round(suma * 100), reporte.totales.totalAPagar);
});

test('el archivo de un solo vendedor trae solo su hoja', async () => {
  const uno = armarReporte({ periodo, calculo: calcularPeriodo(datos, periodo), codigos: ['21'] });
  const nombres = (await leer(uno)).worksheets.map((h) => h.name);
  assert.deepEqual(nombres, ['21 Rosa Medina Paz']);
});

const textos = (hoja) => { const t = []; hoja.eachRow((r) => r.eachCell((c) => t.push(String(c.value)))); return t.join('\n'); };

test('cada hoja anuncia las reglas por confirmar, y deja de hacerlo cuando se confirman', async () => {
  const provisional = await leer(armarReporte({ datos, periodo, calculo: calcularPeriodo(datos, periodo) }));
  assert.ok(provisional.worksheets.every((h) => /Montos provisionales/.test(textos(h)) && /Datos de demostración/.test(textos(h))));
  const confirmado = { ...periodo, config: { ...periodo.config, porConfirmar: false } };
  const reales = { ...datos, demo: false };
  const libro = await leer(armarReporte({ datos: reales, periodo: confirmado, calculo: calcularPeriodo(reales, confirmado) }));
  assert.ok(libro.worksheets.every((h) => !/provisional|datos de demostración/i.test(textos(h))));
});

test('el archivo de un vendedor no nombra a los demás', async () => {
  const libro = await leer(armarReporte({ datos, periodo, calculo: calcularPeriodo(datos, periodo), codigos: ['21'] }));
  const todo = libro.worksheets.map(textos).join('\n');
  for (const v of reporte.vendedores.filter((x) => x.codigo !== '21')) assert.ok(!todo.includes(v.nombre));
});

/** Los céntimos de cada columna en la fila «Total» de la tabla cuyo encabezado contiene todos los títulos. */
function filaTotal(hoja, titulos) {
  let encabezado = null;
  let total = null;
  hoja.eachRow((r) => {
    const valores = r.values.slice(1);
    if (!encabezado && titulos.every((t) => valores.includes(t))) encabezado = r;
    else if (encabezado && !total && r.getCell(1).value === 'Total') total = r;
  });
  return Object.fromEntries(titulos.map((t) => {
    const col = encabezado.values.indexOf(t);
    let suma = 0;
    for (let n = encabezado.number + 1; n < total.number; n += 1) suma += Math.round((hoja.getRow(n).getCell(col).value ?? 0) * 100);
    const { formula, result } = total.getCell(col).value;
    const letra = hoja.getColumn(col).letter;
    assert.equal(formula, `SUBTOTAL(9,${letra}${encabezado.number + 1}:${letra}${total.number - 1})`);
    // ExcelJS lee como vacío un resultado igual a cero.
    assert.equal(Math.round((result ?? 0) * 100), suma, `${hoja.name}, ${t}: el resultado guardado es la suma de la columna`);
    return [t, suma];
  }));
}

test('los totales de cada hoja son los de la app, también con ventas excluidas', async () => {
  const lineas = periodo.lineas.map((l, i) => (i % 9 === 0 ? { ...l, excluida: true } : l));
  const p = { ...periodo, lineas };
  const calculo = calcularPeriodo(datos, p);
  const libro = await leer(armarReporte({ datos, periodo: p, calculo }));
  const suma = (campo) => calculo.liquidaciones.reduce((a, l) => a + l[campo], 0);

  const resumen = filaTotal(libro.getWorksheet('Resumen'), ['Ventas', 'Comisiones', 'Total a pagar provisional', 'Saldo de sobreprecio']);
  assert.deepEqual(Object.values(resumen), [suma('ventas'), suma('comisiones'), suma('totalAPagar'), suma('sobreprecio')]);

  const columnas = ['Total de la venta', 'Comisión', 'Sobreprecio'];
  assert.deepEqual(Object.values(filaTotal(libro.getWorksheet('Todas las ventas'), columnas)), [suma('ventas'), suma('comisiones'), suma('sobreprecio')]);
  for (const l of calculo.liquidaciones) {
    if (!l.vigentes) continue;
    const hoja = libro.worksheets.find((h) => h.name.startsWith(`${l.codigoVendedor} `));
    assert.deepEqual(Object.values(filaTotal(hoja, columnas)), [l.ventas, l.comisiones, l.sobreprecio], hoja.name);
  }
  assert.match(textos(libro.getWorksheet('02 Ana Torres Ruiz')), /Ventas excluidas \(\d+\)/);
  assert.equal(libro.worksheets.at(-1).name, 'Ventas excluidas');
});
