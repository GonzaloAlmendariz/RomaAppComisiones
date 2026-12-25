import test from 'node:test';
import assert from 'node:assert/strict';
import { armarReporte, cuentasDelVendedor, motivoSinComision, nombreArchivo, notasDelReporte, pasosDelVendedor, textoNivel } from './reporte.js';
import { calcularPeriodo } from './calculo.js';
import { datosDemo } from './demo.js';
import { evaluar } from './explicacion.js';
import { redondear } from './dinero.js';

const datos = datosDemo('2026-09');
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);

test('armarReporte suma lo mismo que las liquidaciones', () => {
  const r = armarReporte({ periodo, calculo, elaboradoPor: ' Carmen ', ahora: new Date('2026-09-29T15:00:00Z') });
  assert.equal(r.vendedores.length, calculo.liquidaciones.length);
  assert.equal(r.totales.totalAPagar, calculo.liquidaciones.reduce((a, l) => a + l.totalAPagar, 0));
  assert.equal(r.totales.filas.at(-1).monto, r.totales.totalAPagar);
  assert.equal(r.elaboradoPor, 'Carmen');
  assert.equal(r.periodo.nombre, 'Del 22 de agosto al 21 de setiembre de 2026');
  assert.equal(r.borrador, true, 'quedan ventas por revisar');
  const ana = r.vendedores.find((v) => v.codigo === '02');
  assert.equal(ana.detalle.length, ana.cantidadVentas);
  assert.ok(ana.detalle.every((d, i, a) => i === 0 || a[i - 1].fecha <= d.fecha), 'detalle ordenado por fecha');
});

test('armarReporte de un solo vendedor', () => {
  const r = armarReporte({ periodo, calculo, codigos: ['21'] });
  assert.deepEqual(r.vendedores.map((v) => v.codigo), ['21']);
  assert.equal(r.totales.totalAPagar, r.vendedores[0].totalAPagar);
});

test('un periodo cerrado no es borrador', () => {
  const cerrado = datos.periodos[0];
  const r = armarReporte({ periodo: cerrado, calculo: calcularPeriodo(datos, cerrado) });
  assert.equal(r.borrador, false);
  assert.equal(r.periodo.estadoNombre, 'Cerrado');
});

test('textoNivel y notas del reporte', () => {
  assert.equal(textoNivel({ cuotas: [], nivelCuota: 0 }), 'Cuota pendiente');
  assert.equal(textoNivel({ cuotas: [], nivelCuota: 0, cuota: { sinCuota: true } }), 'Sin cuota');
  assert.equal(textoNivel({ cuotas: [1], nivelCuota: 0, nivelAlcanzado: 0 }), 'Bajo el nivel 1');
  assert.equal(textoNivel({ cuotas: [1, 2], nivelCuota: 2, nivelAlcanzado: 1 }), 'Nivel 2, concedido');
  const r = armarReporte({ periodo, calculo });
  const notas = notasDelReporte(r, (c) => String(c / 100));
  assert.ok(notas.some((n) => n.startsWith('Rosa Medina Paz: cuota proporcional a 20 de 31 días (vacaciones)')));
  assert.ok(notas.some((n) => n.startsWith('Pedro Castro Díaz: cuota proporcional a 15 de 31 días (salida el 5 de setiembre)')));
});

test('nombreArchivo quita caracteres no permitidos', () => {
  assert.equal(nombreArchivo('Liquidación', '2026-09', 'A/B: C'), 'Liquidación 2026-09 A B C');
});

test('un producto por confirmar se señala en su venta y en los avisos', () => {
  const d = structuredClone(datos);
  const p = d.periodos.at(-1);
  p.productos[0].porConfirmar = true;
  const [v] = armarReporte({ datos: d, periodo: p, calculo: calcularPeriodo(d, p), codigos: ['02'] }).vendedores;
  const n = v.detalle.filter((x) => x.observaciones.includes('Producto por confirmar')).length;
  assert.equal(n, p.lineas.filter((l) => l.codigoProducto === p.productos[0].codigo && l.codigoVendedor === '02').length);
  assert.ok(n > 0 && v.avisos.some((a) => a.startsWith(`${n} venta`) && a.includes('por confirmar')));
});

test('lo pendiente de un vendedor no vuelve borrador el reporte de otro', () => {
  const p = { ...periodo, lineas: periodo.lineas.map((l) => (l.codigoVendedor === '21' ? { ...l, revisada: true } : l)) };
  const con = (codigos) => armarReporte({ datos, periodo: p, calculo: calcularPeriodo(datos, p), codigos });
  assert.equal(con(['21']).borrador, false);
  assert.equal(con(null).borrador, true);
});

test('toda venta sin comisión dice por qué, y solo esas', () => {
  const lineas = calculo.lineas.map((l) => [l, motivoSinComision(l)]);
  assert.ok(lineas.every(([l, m]) => (l.comision === 0) === Boolean(m)));
  assert.ok(!lineas.some(([, m]) => m === 'Comisión en cero'), 'cada motivo tiene nombre');
  assert.equal(motivoSinComision({ ...calculo.lineas[0], comision: 0, estado: 'excluida' }), null);
});

test('el cálculo de un vendedor cuenta sus ventas sin comisión', () => {
  const r = armarReporte({ datos, periodo, calculo });
  const frases = (codigo) => pasosDelVendedor(r.vendedores.find((v) => v.codigo === codigo), (c) => String(c)).join(' ');
  const n = calculo.lineas.filter((l) => l.codigoVendedor === '21' && l.comision === 0).length;
  assert.match(frases('21'), new RegExp(`${n} ventas no llevan comisión: `));
  assert.doesNotMatch(frases('02'), /no llevan comisión: /, 'bajo el nivel 1 ya lo dice la cuota');
  assert.match(frases('99'), /^No tiene cuota registrada/);
});

test('las ventas excluidas van aparte y no se cuentan', () => {
  const lineas = periodo.lineas.map((l, i) => (i === 0 ? { ...l, excluida: true } : l));
  const p = { ...periodo, lineas };
  const c = calcularPeriodo(datos, p);
  const v = armarReporte({ datos, periodo: p, calculo: c }).vendedores.find((x) => x.codigo === lineas[0].codigoVendedor);
  assert.equal(v.excluidas.length, 1);
  assert.equal(v.detalle.length, v.cantidadVentas);
  assert.equal(v.detalle.reduce((a, d) => a + d.total, 0), v.ventas);
});

test('las cuentas del papel se rehacen con una calculadora y terminan en el total', () => {
  const codigo = calculo.liquidaciones[0].codigoVendedor;
  const montos = Object.fromEntries(periodo.config.conceptos.filter((c) => c.tipo === 'monto').map((c) => [c.codigo, 70000]));
  const casos = [periodo, { ...periodo, montos: {} }, { ...periodo, montos: { [codigo]: montos }, ajustesCuota: { [codigo]: { dias: 7 } } }];
  for (const p of casos) {
    const r = armarReporte({ datos, periodo: p, calculo: calcularPeriodo(datos, p) });
    for (const v of r.vendedores) {
      const { textos, cuentas, topes } = cuentasDelVendedor(v);
      assert.ok(textos.length);
      for (const c of cuentas) assert.equal(redondear(evaluar(c)), c.resultado.valor, `${v.nombre}, ${c.resultado.nombre}`);
      assert.ok(cuentas.at(-1).final);
      assert.equal(cuentas.at(-1).resultado.valor, v.totalAPagar);
      if (p === casos[2] && v.codigo === codigo) {
        assert.ok(cuentas.some((c) => c.resultado.nombre === 'Cuota nivel 1'), 'la cuota proporcional se calcula');
        assert.deepEqual(topes.map((x) => [x.ingresado, x.maximo]), [[70000, 50000]]);
      }
    }
  }
});
