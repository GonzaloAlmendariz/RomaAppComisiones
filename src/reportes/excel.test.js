import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { libroExcel } from './excel.js';
import { armarReporte } from '../domain/reporte.js';
import { calcularPeriodo } from '../domain/calculo.js';
import { datosDemo } from '../domain/demo.js';
import { compararPagos } from '../domain/comparacionExcel.js';
import { aplicarCambios, elegir } from '../domain/eleccionExcel.js';
import { hojasDeExcelAnterior } from '../domain/ejemplo.js';
import { leerPagosDeExcel } from '../domain/excelAnterior.js';
import { datosPractica, MOMENTO } from '../domain/practica.js';
import { porCompra, resumirCompra } from '../domain/compras.js';
import { ajustarDescuento, cambiarEstadoPeriodo } from '../store/mutators.js';

const colores = JSON.parse(readFileSync(new URL('../../design/identity.json', import.meta.url))).tokens.color;
const datos = datosDemo('2026-09');
const periodo = datos.periodos.at(-1);
const reporte = armarReporte({ periodo, calculo: calcularPeriodo(datos, periodo), elaboradoPor: 'Prueba' });

async function leer(r) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await (await libroExcel(r, colores)).arrayBuffer());
  return libro;
}

/** Cifra de una celda, escrita o calculada. ExcelJS lee como vacío un resultado igual a cero. */
const numeroDe = (celda) => (celda.formula ? celda.result ?? 0 : celda.value ?? 0);

/** Recalcula una fórmula como Excel, a partir de las celdas de las que depende y sin mirar los resultados guardados. */
function recalcular(libro, hoja, formula) {
  const redondo = (x) => (Math.sign(x) * Math.round(Number((Math.abs(x) * 100).toPrecision(15)))) / 100;
  const sumar = (...xs) => xs.flat().reduce((a, x) => a + x, 0);
  const funciones = { SUM: sumar, SUBTOTAL: (_, ...xs) => sumar(...xs), MIN: (...xs) => Math.min(...xs.flat()), MAX: (...xs) => Math.max(...xs.flat()), ROUND: redondo,
    SUMIF: (donde, criterio, montos) => sumar(donde.map((x, i) => (x === criterio ? montos[i] : 0))) };
  const valor = (h, celda) => {
    if (celda.formula) return recalcular(libro, h, celda.formula);
    assert.ok(celda.value === null || typeof celda.value === 'number', `${h.name} ${celda.address}: ${celda.value} no es una cifra`);
    return celda.value ?? 0;
  };
  const celdas = [];
  const guardar = (v) => `c[${celdas.push(v) - 1}]`;
  const js = formula
    .replace(/'((?:[^']|'')+)'!\$([A-Z]+)\$(\d+)/g, (_, nombre, col, n) => {
      const otra = libro.getWorksheet(nombre.replace(/''/g, "'"));
      return guardar(valor(otra, otra.getCell(`${col}${n}`)));
    })
    .replace(/\$?\b([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)\b/g, (_, col, a, col2, b) => {
      assert.equal(col, col2);
      return guardar(Array.from({ length: b - a + 1 }, (_x, i) => valor(hoja, hoja.getCell(`${col}${Number(a) + i}`))));
    })
    .replace(/\b[A-Z]+\d+\b/g, (d) => guardar(valor(hoja, hoja.getCell(d))))
    .replace(/(\d)%/g, '$1/100')
    .replace(/\b(SUMIF|SUM|SUBTOTAL|MIN|MAX|ROUND)\(/g, 'f.$1(');
  assert.match(js, /^[-+*/(),.\d\sfc[\]A-Z]+$/, formula);
  return new Function('c', 'f', `return ${js}`)(celdas, funciones);
}

/** Todas las fórmulas de un libro, recalculadas y comparadas con el resultado que guardó la app. */
function comprobarFormulas(libro) {
  let cuenta = 0;
  for (const hoja of libro.worksheets) {
    hoja.eachRow((r) => r.eachCell((celda) => {
      if (!celda.formula || celda.isMerged && celda.master !== celda) return;
      const v = recalcular(libro, hoja, celda.formula);
      assert.ok(Math.abs(v - numeroDe(celda)) < 1e-6, `${hoja.name} ${celda.address} = ${celda.formula}: da ${v} y la app ${numeroDe(celda)}`);
      cuenta += 1;
    }));
  }
  return cuenta;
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
  const suma = reporte.vendedores.reduce((a, v, i) => a + numeroDe(hoja.getRow(encabezado.number + 1 + i).getCell(col)), 0);
  assert.equal(Math.round(suma * 100), reporte.totales.totalAPagar);
});

test('el archivo de un solo vendedor trae solo su hoja', async () => {
  const uno = armarReporte({ periodo, calculo: calcularPeriodo(datos, periodo), codigos: ['21'] });
  const nombres = (await leer(uno)).worksheets.map((h) => h.name);
  assert.deepEqual(nombres, ['21 Rosa Medina Paz']);
});

const textos = (hoja) => { const t = []; hoja.eachRow((r) => r.eachCell((c) => t.push(String(c.value)))); return t.join('\n'); };

const formulas = (hoja) => { const t = []; hoja.eachRow((r) => r.eachCell((c) => { if (c.formula) t.push(c.formula); })); return t.join('\n'); };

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
    for (let n = encabezado.number + 1; n < total.number; n += 1) suma += Math.round(numeroDe(hoja.getRow(n).getCell(col)) * 100);
    const { formula } = total.getCell(col).value;
    const letra = hoja.getColumn(col).letter;
    assert.equal(formula, `SUBTOTAL(9,${letra}${encabezado.number + 1}:${letra}${total.number - 1})`);
    assert.equal(Math.round(numeroDe(total.getCell(col)) * 100), suma, `${hoja.name}, ${t}: el resultado guardado es la suma de la columna`);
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

test('cada fórmula da el monto de la app', async () => {
  assert.ok(comprobarFormulas(await leer(reporte)) > 500);
});

test('las fórmulas dan lo mismo con días de menos, topes, notas de crédito, medios céntimos y totales en contra', async () => {
  const [uno, dos, tres] = reporte.vendedores.map((v) => v.codigo);
  const lineas = periodo.lineas.map((l, i) => {
    if (i % 9 === 0) return { ...l, excluida: true };
    if (i % 7 === 0) return { ...l, cantidad: -2.5, precioVenta: l.precioVenta - 333, tipoDoc: 'NC' };
    if (i % 5 === 0) return { ...l, cantidad: 0.35, precioVenta: 0 };
    return { ...l, cantidad: 8.645, precioVenta: l.precioVenta - 100, correccion: { comision1: 201, comision2: 1005 } };
  });
  const p = {
    ...periodo, lineas,
    ajustesCuota: { [uno]: { dias: 13, motivoDias: 'Vacaciones' }, [dos]: { dias: 0 } },
    montos: { [uno]: Object.fromEntries(periodo.config.conceptos.filter((c) => c.tipo === 'monto' && c.signo === -1).map((c) => [c.codigo, 9_999_999])), [tres]: {} },
  };
  const calculo = calcularPeriodo(datos, p);
  assert.ok(calculo.liquidaciones.some((l) => l.totalAPagar < 0) && calculo.liquidaciones.some((l) => l.sobreprecio < 0));
  const libro = await leer(armarReporte({ datos, periodo: p, calculo }));
  comprobarFormulas(libro);
  const hoja = libro.worksheets.find((h) => h.name.startsWith(`${uno} `));
  assert.match(formulas(hoja), /MIN\(99999\.99,500\)/, 'el tope se ve en la fórmula');
  assert.match(formulas(hoja), /ROUND\(D\d+\*D\d+\/D\d+,2\)/, 'la cuota proporcional se calcula');
});

test('cambiar una venta en el Excel llega hasta el total del periodo', async () => {
  const libro = await leer(reporte);
  const resumen = libro.getWorksheet('Resumen');
  const total = (() => { let c; resumen.eachRow((r) => r.eachCell((x) => { c ??= x.formula?.startsWith('SUM(') ? x : undefined; })); return c; })();
  const hoja = libro.getWorksheet('21 Rosa Medina Paz');
  let venta = null;
  hoja.eachRow((r) => { if (!venta && /^ROUND\([IJ]\d+\*E/.test(r.getCell(11).formula ?? '')) venta = r; });
  const unidad = venta.getCell(venta.getCell(11).formula[6] === 'I' ? 9 : 10);
  const antes = recalcular(libro, resumen, total.formula);
  unidad.value = numeroDe(unidad) + 100;
  assert.ok(Math.abs(recalcular(libro, resumen, total.formula) - antes - venta.getCell(5).value * 50) < 0.02, 'sube la comisión menos la retención de 50 %');
});

/** La hoja de un vendedor como tabla: el texto o la cifra de cada celda, por fila. */
const filasDe = (hoja) => { const t = []; hoja.eachRow({ includeEmpty: true }, (r) => t.push(Array.from({ length: 15 }, (_, i) => { const c = r.getCell(i + 1); return c.isMerged && c.master !== c ? null : c.formula ? c.result ?? 0 : c.value; }))); return t; };

test('la hoja del vendedor va en el orden de su Excel: ventas, cálculo y liquidación al pie', async () => {
  const filas = filasDe((await leer(reporte)).getWorksheet('21 Rosa Medina Paz'));
  const encabezado = filas.findIndex((f) => f[0] === 'Fecha');
  assert.deepEqual(filas[encabezado], ['Fecha', 'Documento', 'Código', 'Producto', 'Cantidad', 'Precio de venta', 'Total de la venta', 'Precio real', 'Comisión 1', 'Comisión 2', 'Comisión', 'Sobreprecio', 'Compra', 'Sobreprecio sin compensar', 'Observaciones']);
  const rosa = reporte.vendedores.find((v) => v.codigo === '21');
  const total = filas.findIndex((f) => f[0] === 'Total');
  assert.equal(total, encabezado + rosa.detalle.length + 1, 'las ventas van seguidas, sin filas en medio');
  const pie = filas.slice(total + 1);
  assert.deepEqual(pie.filter((f) => f[7] && f[10] !== null).map((f) => Math.round(f[10] * 100) + 0), rosa.filas.map((x) => x.monto + 0), 'los conceptos van debajo de la columna Comisión');
  assert.ok(pie.some((f) => f[0] === 'Nivel' && f[3] === rosa.nivel));
});

test('una venta Provis lleva PR y su comisión en la Comisión 1, y una rebajada muestra la cuenta', async () => {
  const conPrecio = calcularPeriodo(datos, periodo).lineas.find((l) => l.codigoVendedor === '21' && l.estado === 'calculada' && l.comision > 0);
  const productos = periodo.productos.map((x) => (x.codigo === conPrecio.codigoProducto ? { ...x, precioTienda: x.precioBase - 50, precioMinimo: x.precioBase - 300, comision1: 200, comision2: 250 } : x));
  const lineas = [
    { ...conPrecio, id: 'pr', provis: true, precioVenta: 0, total: 0, cantidad: 3, revisada: true },
    { ...conPrecio, id: 'tienda', precioVenta: conPrecio.precioReal - 50, total: Math.round((conPrecio.precioReal - 50) * 2), cantidad: 2 },
  ].map(({ correccion: _, ...l }) => l);
  const p = { ...periodo, productos, lineas, config: { ...periodo.config, recargos: [], cuotas: { 21: [100, 1e9] } } };
  const libro = await leer(armarReporte({ datos, periodo: p, calculo: calcularPeriodo(datos, p), codigos: ['21'] }));
  comprobarFormulas(libro);
  const hoja = libro.worksheets[0];
  const venta = (obs) => { let r; hoja.eachRow((x) => { if (new RegExp(obs).test(x.getCell(15).value)) r = x; }); return r; };
  const pr = venta('^PR');
  assert.deepEqual([9, 10, 11].map((c) => numeroDe(pr.getCell(c))), [2, 0, 6]);
  const tienda = venta('Rebaja por precio de tienda');
  assert.match(tienda.getCell(11).formula, /^ROUND\(\(I\d+-0\.5\)\*E\d+,2\)$/);
  assert.equal(numeroDe(tienda.getCell(11)), 3);
});

test('con lo elegido del Excel de comisiones, las fórmulas y el cierre dan el mismo total', async () => {
  const base = datosPractica(MOMENTO.REVISADO);
  const p = base.periodos.at(-1);
  const calculo = calcularPeriodo(base, p);
  const casos = compararPagos(base, p, calculo, leerPagosDeExcel(hojasDeExcelAnterior(calculo)).pagos).flatMap((f) => f.grupos.flatMap((g) => g.casos));
  const [uno, otro] = calculo.liquidaciones.filter((l) => l.nivelCuota).map((l) => l.codigoVendedor);
  // Además, lo que el Excel de ejemplo no trae: otra retención, un total escrito a mano y el sobreprecio del pie.
  const elegido = aplicarCambios(elegir(p, casos, 'excel'), [
    { vendedor: uno, retencion: 30 }, { vendedor: uno, montos: { AJUSTE_COMISIONES: -2500, SOBREPRECIO: 1200 } }, { vendedor: otro, montos: { AJUSTE_TOTAL: 3300 } },
  ]);
  const datosElegidos = { ...base, periodos: base.periodos.map((x) => (x.id === p.id ? elegido : x)) };
  const conElegido = calcularPeriodo(datosElegidos, elegido);
  assert.notDeepEqual(conElegido.liquidaciones.map((l) => l.totalAPagar), calculo.liquidaciones.map((l) => l.totalAPagar));
  assert.ok(comprobarFormulas(await leer(armarReporte({ periodo: elegido, calculo: conElegido, elaboradoPor: 'Prueba' }))) !== 0);
  const cerrado = cambiarEstadoPeriodo(p.id, 'cerrado')(datosElegidos).periodos.find((x) => x.id === p.id);
  assert.equal(cerrado.estado, 'cerrado');
  assert.deepEqual(calcularPeriodo(datosElegidos, cerrado).liquidaciones.map((l) => l.totalAPagar), conElegido.liquidaciones.map((l) => l.totalAPagar));
});

test('un periodo cerrado con la regla anterior conserva en el Excel lo que se pagó', async () => {
  const calculo = calcularPeriodo(datos, periodo);
  // Así quedaron guardados: sin compra en cada venta, un solo saldo por vendedor y la retención sobre todo el subtotal.
  const lineas = calculo.lineas.map(({ compra, ...l }) => (l.sobreprecio > 0 ? { ...l, sobreprecio: 0 } : l));
  const liquidaciones = calculo.liquidaciones.map(({ sinCompensar, ...liq }) => {
    const sobreprecio = lineas.filter((l) => l.codigoVendedor === liq.codigoVendedor && l.estado !== 'excluida').reduce((a, l) => a + l.sobreprecio, 0);
    let acumulado = 0;
    let base = 0;
    const filas = liq.filas.map(({ descontado, ...f }) => {
      if (f.tipo === 'subtotal' || f.tipo === 'total') { base = acumulado; return { ...f, monto: acumulado }; }
      const fila = f.tipo === 'sobreprecio' ? { ...f, monto: Math.min(0, sobreprecio) } : f.tipo === 'porcentaje' ? { ...f, base, monto: -Math.round(base * f.porcentaje / 100) + 0 } : f;
      acumulado += fila.monto;
      return fila;
    });
    return { ...liq, sobreprecio, filas, totalAPagar: acumulado };
  });
  assert.ok(liquidaciones.some((l) => l.filas.some((f) => f.tipo === 'sobreprecio' && f.monto < 0) && l.filas.some((f) => f.tipo === 'porcentaje' && f.monto < 0)));
  comprobarFormulas(await leer(armarReporte({ datos, periodo, calculo: { ...calculo, lineas, liquidaciones } })));
});

test('un descuento ajustado se ve en la hoja con su motivo, y su fórmula da el mismo monto', async () => {
  const calculo = calcularPeriodo(datos, periodo);
  const compra = [...porCompra(calculo.lineas.filter((l) => l.codigoVendedor === '21'))].map(([clave, ventas]) => resumirCompra(clave, ventas)).find((c) => c.falta > 1000);
  const ajustados = ajustarDescuento(periodo.id, compra.clave, { descontar: 1000, faltaba: compra.falta, motivo: 'Autorizado por gerencia' })(datos);
  const p = ajustados.periodos.find((x) => x.id === periodo.id);
  const libro = await leer(armarReporte({ datos: ajustados, periodo: p, calculo: calcularPeriodo(ajustados, p), codigos: ['21'] }));
  comprobarFormulas(libro);
  let fila;
  libro.worksheets[0].eachRow((r) => { if (/La empresa asume.*Autorizado por gerencia/.test(r.getCell(15).value)) fila = r; });
  assert.equal(numeroDe(fila.getCell(14)), -10);
});
