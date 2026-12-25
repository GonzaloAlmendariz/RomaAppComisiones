import test from 'node:test';
import assert from 'node:assert/strict';
import { explicarLiquidacion, situacionCuota, productosSinRegistrar, vendedoresSinRegistrar, tareasPendientes, ventasPorDia, principalesYResto, comisionPorLineaProducto, conteoPorEstado, iniciales, liquidacionAgregada, pendientesPorMotivo, progresoRevision, tramosCascada, escalaCascada } from './analisis.js';

const l = (estado, observaciones = [], extra = {}) => ({ estado, observaciones, comision: 100, total: 1000, linea: '03 Porcelanato', ...extra });

test('conteoPorEstado y progresoRevision', () => {
  const lineas = [l('calculada'), l('por-revisar', ['PRECIO_CERO']), l('calculada', ['NOTA_DE_CREDITO']), l('corregida'), l('excluida')];
  assert.deepEqual(conteoPorEstado(lineas), { calculada: 2, 'por-revisar': 1, corregida: 1, excluida: 1 });
  assert.deepEqual(progresoRevision(lineas), { total: 4, pendientes: 1, resueltas: 3, fraccion: 0.75 });
  assert.equal(progresoRevision([l('calculada')]).fraccion, 1);
});

test('pendientesPorMotivo ordena de mayor a menor y omite ceros', () => {
  const r = pendientesPorMotivo([l('por-revisar', ['PRECIO_CERO']), l('por-revisar', ['NOTA_DE_CREDITO', 'PRECIO_CERO']), l('calculada', ['ANULADA'])]);
  assert.deepEqual(r, [{ codigo: 'PRECIO_CERO', cantidad: 2 }, { codigo: 'NOTA_DE_CREDITO', cantidad: 1 }]);
});

test('comisionPorLineaProducto limpia el prefijo numérico y excluye líneas excluidas', () => {
  const r = comisionPorLineaProducto([l('calculada'), l('calculada', [], { linea: '07 PEGAMENTO', comision: 500 }), l('excluida')]);
  assert.deepEqual(r.map((g) => [g.nombre, g.comision]), [['Pegamento', 500], ['Porcelanato', 100]]);
});

test('tramosCascada y liquidacionAgregada', () => {
  const filas = [
    { codigo: 'C', tipo: 'comisiones', monto: 1000 }, { codigo: 'D', tipo: 'monto', monto: -200 },
    { codigo: 'S', tipo: 'subtotal', monto: 800 }, { codigo: 'T', tipo: 'total', monto: 800 },
  ];
  const t = tramosCascada(filas);
  assert.deepEqual(t.map((x) => [x.desde, x.hasta]), [[0, 1000], [1000, 800], [0, 800], [0, 800]]);
  const ag = liquidacionAgregada([{ filas }, { filas }]);
  assert.equal(ag[0].monto, 2000);
});

test('escalaCascada conserva la proporción cuando el saldo es negativo', () => {
  const tramos = tramosCascada([
    { tipo: 'comisiones', monto: 0 }, { tipo: 'monto', monto: -30000 }, { tipo: 'subtotal' },
    { tipo: 'porcentaje', monto: 15000 }, { tipo: 'monto', monto: -100 }, { tipo: 'total' },
  ]);
  const { cero, barras } = escalaCascada(tramos);
  assert.equal(cero, 1);
  assert.deepEqual(barras.map((b) => Math.round(b.largo * 1000)), [0, 1000, 1000, 500, 3, 503]);
  assert.ok(barras.every((b) => b.inicio >= 0 && b.inicio + b.largo <= 1 + 1e-9));
  assert.equal(escalaCascada(tramosCascada([{ tipo: 'comisiones', monto: 1000 }, { tipo: 'total' }])).cero, 0);
});

test('iniciales', () => {
  assert.equal(iniciales('Ana Torres Ruiz'), 'AT');
  assert.equal(iniciales(''), '?');
});

test('principalesYResto agrupa el resto', () => {
  const g = [5, 4, 3, 2, 1].map((c) => ({ nombre: `L${c}`, comision: c, ventas: c, lineas: 1 }));
  const r = principalesYResto(g, 3);
  assert.deepEqual(r.map((x) => [x.nombre, x.comision]), [['L5', 5], ['L4', 4], ['Otras líneas de producto', 6]]);
  assert.equal(principalesYResto(g, 9).length, 5);
});

test('ventasPorDia cubre todo el periodo y acumula', () => {
  const periodo = { desde: '2026-08-22', hasta: '2026-09-21' };
  const r = ventasPorDia([
    { fecha: '2026-08-22', total: 100, estado: 'calculada' },
    { fecha: '2026-08-22', total: 50, estado: 'calculada' },
    { fecha: '2026-09-21', total: 30, estado: 'calculada' },
    { fecha: '2026-09-01', total: 999, estado: 'excluida' },
  ], periodo);
  assert.equal(r.length, 31);
  assert.deepEqual(r[0], { fecha: '2026-08-22', ventas: 150, acumulado: 150 });
  assert.equal(r.at(-1).acumulado, 180);
});

test('tareasPendientes pone primero los datos que faltan, del que afecta a más ventas al que menos', () => {
  const datos = { periodos: [], vendedores: [], productos: [
    { codigo: 'A', precioBase: null, comision1: 1, comision2: null },
    { codigo: 'B', precioBase: 100, comision1: null, comision2: null },
    { codigo: 'C', precioBase: 100, comision1: null, comision2: null, sinComision: true },
  ] };
  const lineas = [
    { codigoProducto: 'A', codigoVendedor: '01', fecha: '2026-09-21', estado: 'por-revisar', observaciones: ['SIN_PRECIO_REAL'] },
    { codigoProducto: 'B', codigoVendedor: '99', fecha: '2026-09-21', estado: 'por-revisar', observaciones: ['VENDEDOR_DESCONOCIDO'] },
    { codigoProducto: 'C', codigoVendedor: '01', fecha: '2026-09-21', estado: 'calculada', observaciones: [] },
  ];
  const liquidaciones = [
    { codigoVendedor: '01', vendedor: { codigo: '01' }, lineas: 2, vigentes: 2, porRevisar: 1, totalAPagar: 0 },
    { codigoVendedor: '99', vendedor: { codigo: '99', desconocido: true }, lineas: 1, vigentes: 1, porRevisar: 1, totalAPagar: 0 },
  ];
  const periodo = { id: '2026-09', desde: '2026-08-22', hasta: '2026-09-21', estado: 'en-revision', config: { cuotas: {} }, lineas };
  const t = tareasPendientes({ datos, periodo, calculo: { lineas, liquidaciones } });
  const m = Object.fromEntries(t.map((x) => [x.id, x.cantidad]));
  assert.deepEqual(m, { carga: 0, revisar: 2, 'vendedores-desconocidos': 1, 'productos-desconocidos': 0, 'productos-sin-precio': 1, 'productos-sin-comision': 1, cuotas: 1, saldos: 0 });
  assert.deepEqual(t.map((x) => x.id).slice(-4), ['revisar', 'carga', 'productos-desconocidos', 'saldos']);
  const masPrecio = tareasPendientes({ datos, periodo, calculo: { lineas: [...lineas, lineas[0]], liquidaciones } });
  assert.deepEqual([masPrecio[0].id, masPrecio[0].ventas], ['productos-sin-precio', 2]);
  assert.equal(tareasPendientes({ datos, periodo, calculo: { lineas: [], liquidaciones: [] } })[0].id, 'carga');
  const cerrado = tareasPendientes({ datos, periodo: { ...periodo, estado: 'cerrado' }, calculo: { lineas, liquidaciones } });
  assert.ok(cerrado.every((x) => x.cantidad === 0));
});

test('vendedoresSinRegistrar y productosSinRegistrar', () => {
  const lineas = [
    { codigoVendedor: '99', nombreVendedor: 'NUEVO', codigoProducto: 'X', descripcion: 'PROD X', unidad: 'UND' },
    { codigoVendedor: '99', nombreVendedor: 'NUEVO', codigoProducto: 'A', descripcion: 'PROD A' },
    { codigoVendedor: '01', nombreVendedor: 'ANA', codigoProducto: 'X', descripcion: 'PROD X', unidad: 'UND' },
  ];
  assert.deepEqual(vendedoresSinRegistrar(lineas, [{ codigo: '01' }]), [{ codigo: '99', nombre: 'NUEVO', ventas: 2 }]);
  const p = productosSinRegistrar(lineas, [{ codigo: 'A' }]);
  assert.deepEqual(p.map((x) => [x.codigo, x.ventas]), [['X', 2]]);
});

test('situacionCuota dice cuánto falta para el siguiente nivel', () => {
  assert.deepEqual(situacionCuota(5000, [8500, 11000]), { nivel: 0, faltaPara: 1, falta: 3500 });
  assert.deepEqual(situacionCuota(9000, [8500, 11000]), { nivel: 1, faltaPara: 2, falta: 2000 });
  assert.deepEqual(situacionCuota(12000, [8500, 11000]), { nivel: 2, faltaPara: null, falta: null });
  assert.deepEqual(situacionCuota(12000, []), { nivel: null, faltaPara: null, falta: null });
});

test('explicarLiquidacion cuenta el cálculo en frases y omite los ceros', () => {
  const liq = { lineas: 3, filas: [
    { codigo: 'C', nombre: 'Comisiones', tipo: 'comisiones', monto: 1000 },
    { codigo: 'P', nombre: 'Provisión de depósito', tipo: 'monto', monto: -300 },
    { codigo: 'X', nombre: 'Cuota Celima', tipo: 'monto', monto: 0 },
    { codigo: 'S', nombre: 'Subtotal', tipo: 'subtotal', monto: 700 },
    { codigo: 'R', nombre: 'Retención', tipo: 'porcentaje', porcentaje: 50, monto: -350 },
    { codigo: 'T', nombre: 'Total a pagar', tipo: 'total', monto: 350 },
  ] };
  assert.deepEqual(explicarLiquidacion(liq, (c) => `S/ ${c / 100}`), [
    'Se suma la comisión de sus 3 ventas: S/ 10.',
    'Se resta S/ 3 por el concepto "Provisión de depósito".',
    'El subtotal es S/ 7.',
    'Se retiene el 50 % del subtotal: S/ 3.5.',
    'Total a pagar: S/ 3.5.',
  ]);
});

test('explicarLiquidacion dice por qué el total es negativo', () => {
  const liq = { lineas: 2, filas: [
    { codigo: 'S', nombre: 'Subtotal', tipo: 'subtotal', monto: -30000 },
    { codigo: 'R', nombre: 'Retención', tipo: 'porcentaje', porcentaje: 50, monto: 15000 },
    { codigo: 'T', nombre: 'Total a pagar', tipo: 'total', monto: -15000 },
  ] };
  assert.deepEqual(explicarLiquidacion(liq, (c) => `S/ ${c / 100}`).slice(1), [
    'El subtotal es negativo, así que la retención del 50 % reduce los descuentos en S/ 150.',
    'Los descuentos superan a las comisiones, así que el total es negativo. Total a pagar: S/ -150.',
  ]);
});

test('situacionCuota con nivel concedido y vendedores cerca del siguiente nivel', () => {
  assert.deepEqual(situacionCuota(10500, [8500, 11000]), { nivel: 1, faltaPara: 2, falta: 500, cerca: true });
  assert.deepEqual(situacionCuota(10500, [8500, 11000], 2), { nivel: 1, faltaPara: 2, falta: 500, concedido: 2, faltaba: 500 });
  assert.equal(situacionCuota(12000, [8500, 11000], 2).concedido, undefined, 'si ya lo alcanzó, no hay concesión');
});

test('explicarLiquidacion cuenta la cuota proporcional y el nivel concedido', () => {
  const liq = { lineas: 1, nivelCuota: 2, nivelAlcanzado: 1, filas: [],
    cuota: { proporcional: true, dias: 20, diasPeriodo: 31, motivoDias: 'Vacaciones', cuotas: [5161290, 6451613], nivelConcedido: 2, motivoNivel: 'Se quedó cerca.' } };
  assert.deepEqual(explicarLiquidacion(liq, (c) => `S/ ${c / 100}`), [
    'Trabajó 20 de 31 días (vacaciones). Su cuota baja en la misma proporción, a S/ 51612.9 para el nivel 1 y S/ 64516.13 para el nivel 2.',
    'Se le concede el nivel 2 por consideración: se quedó cerca.',
  ]);
});

test('un anticipo no se pide registrar como producto, y una cuota en cero no se da por superada', () => {
  assert.deepEqual(productosSinRegistrar([{ codigoProducto: 'ANTICIPO' }, { codigoProducto: 'X' }], []).map((p) => p.codigo), ['X']);
  assert.equal(situacionCuota(500, [0, 0]).nivel, null);
});
