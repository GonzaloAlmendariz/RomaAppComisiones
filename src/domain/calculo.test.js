import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularLinea, calcularLiquidacion, calcularPeriodo, ESTADO_LINEA, nivelDeCuota } from './calculo.js';
import { OBS } from './observaciones.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';

const periodo = periodoPorId('2026-01');
// Reglas de los periodos anteriores: recargo en todas las ventas y suma de ambas comisiones.
const { porConfirmar: _, ...config } = configPredeterminada();
const productos = new Map([
  ['9000013', { codigo: '9000013', precioBase: 3900, comision1: null, comision2: 200 }],
  ['9000034', { codigo: '9000034', precioBase: 2720, comision1: 180, comision2: null, precioMinimo: 2600 }],
  ['9000001', { codigo: '9000001', precioBase: 1000, comision1: null, comision2: null, sinComision: true }],
  ['9000002', { codigo: '9000002', precioBase: null, comision1: 100 }],
]);
const vendedores = new Map([['01', { codigo: '01', nombre: 'Vendedor Demo' }]]);
const ctx = { periodo, config, productos, vendedores };

const linea = (extra = {}) => ({
  id: 'x', tipoDoc: 'BV', fecha: '2025-12-22', codigoProducto: '9000013', codigoVendedor: '01',
  cantidad: 8.64, precioVenta: 4165, total: 35986, formaPago: 'T TARJETA', estadoSieerp: 'ok', ...extra,
});

test('reproduce la fórmula del Excel: precio real, comisión y sobreprecio', () => {
  const r = calcularLinea(linea(), ctx);
  assert.equal(r.precioReal, 4095); // 39 × 1.05, pagado con tarjeta
  assert.equal(r.comision, 1728); // (0 + 2,00) × 8,64
  assert.equal(r.sobreprecio, 605); // (41,65 − 40,95) × 8,64
  assert.equal(r.estado, ESTADO_LINEA.CALCULADA);
});

test('la nota de crédito resta comisión y queda por revisar', () => {
  const r = calcularLinea(linea({ tipoDoc: 'NC', cantidad: -8.64, total: -35986 }), ctx);
  assert.equal(r.comision, -1728);
  assert.deepEqual(r.observaciones, [OBS.NOTA_DE_CREDITO]);
  assert.equal(r.estado, ESTADO_LINEA.POR_REVISAR);
});

test('detecta producto y vendedor desconocidos, y fecha fuera del periodo', () => {
  const r = calcularLinea(linea({ codigoProducto: 'NOEXISTE', codigoVendedor: '99', fecha: '2026-01-22' }), ctx);
  assert.deepEqual(r.observaciones.sort(), [OBS.FUERA_DE_PERIODO, OBS.PRODUCTO_DESCONOCIDO, OBS.VENDEDOR_DESCONOCIDO].sort());
  assert.equal(r.comision, 0);
});

test('bajo el precio mínimo (P1): queda por revisar, sin comisión y con sobreprecio negativo', () => {
  const r = calcularLinea(linea({ codigoProducto: '9000034', cantidad: 10, precioVenta: 2500 }), ctx);
  assert.deepEqual(r.observaciones, [OBS.BAJO_PRECIO_MINIMO]);
  assert.equal(r.escalon, 'BAJO_P1');
  assert.equal(r.comision, 0);
  assert.equal(r.sobreprecio, -2300); // (25 − 26 × 1,05) × 10
});

test('a precio cero no hay sobreprecio, salvo que se indique el precio real del obsequio', () => {
  const regalo = linea({ precioVenta: 0, total: 0, cantidad: 2 });
  assert.equal(calcularLinea(regalo, ctx).sobreprecio, 0);
  assert.deepEqual(calcularLinea(regalo, ctx).observaciones, [OBS.PRECIO_CERO]);
  assert.equal(calcularLinea({ ...regalo, correccion: { precioReal: 4095 } }, ctx).sobreprecio, -8190);
});

test('el recargo solo se aplica con tarjeta o crédito Cálidda', () => {
  assert.equal(calcularLinea(linea({ formaPago: 'D DEPOSITO' }), ctx).precioReal, 3900);
  assert.equal(calcularLinea(linea({ formaPago: '00 CONTADO ' }), ctx).precioReal, 3900);
  assert.equal(calcularLinea(linea({ formaPago: 'CC CALIDDA' }), ctx).precioReal, 4095);
  const c = { ...config, recargos: [{ formaPago: 'CC', nombre: 'Cálidda', porcentaje: 8 }] };
  assert.equal(calcularLinea(linea({ formaPago: 'CC CALIDDA' }), { ...ctx, config: c }).precioReal, 4212);
});

test('la comisión depende del nivel de cuota', () => {
  const ambas = new Map([['A', { codigo: 'A', precioBase: 2200, comision1: 150, comision2: 300 }]]);
  const solo2 = new Map([['A', { codigo: 'A', precioBase: 2200, comision1: null, comision2: 300 }]]);
  const solo1 = new Map([['A', { codigo: 'A', precioBase: 2200, comision1: 150, comision2: null }]]);
  const venta = linea({ codigoProducto: 'A', cantidad: 10, precioVenta: 2200, formaPago: 'D DEPOSITO' });
  const com = (productosNivel, nivel) => calcularLinea(venta, { ...ctx, productos: productosNivel, nivel }).comision;
  assert.equal(com(ambas, 0), 0, 'sin cuota 1 no hay comisión');
  assert.equal(com(ambas, 1), 1500);
  assert.equal(com(ambas, 2), 3000);
  assert.equal(com(solo2, 1), 0, 'hay productos que solo pagan desde la cuota 2');
  assert.equal(com(solo1, 2), 1500, 'si no tiene Comisión 2, en la cuota 2 paga la 1');
});

test('vender a P2 rebaja la comisión en la diferencia con P3; a P1 no hay comisión', () => {
  const productosP = new Map([['A', { codigo: 'A', precioBase: 2200, precioTienda: 2100, precioMinimo: 2000, comision1: 200, comision2: 400 }]]);
  const c = (precioVenta, nivel = 2) => calcularLinea(linea({ codigoProducto: 'A', cantidad: 10, precioVenta, formaPago: 'D DEPOSITO' }),
    { ...ctx, productos: productosP, nivel });
  assert.equal(c(2200).escalon, 'P3');
  assert.equal(c(2200).comision, 4000);
  assert.equal(c(2100).escalon, 'P2');
  assert.equal(c(2100).comision, 3000, 'de 4 a 3 soles por unidad');
  assert.equal(c(2100).precioReal, 2100);
  assert.equal(c(2100).sobreprecio, 0);
  assert.equal(c(2100, 1).comision, 1000, 'nivel 1: de 2 a 1 sol');
  assert.equal(c(2000).escalon, 'P1');
  assert.equal(c(2000).comision, 0);
  assert.deepEqual(c(2000).observaciones, []);
});

test('sin precio real y sin comisión configurada', () => {
  assert.ok(calcularLinea(linea({ codigoProducto: '9000002' }), ctx).observaciones.includes(OBS.SIN_PRECIO_REAL));
  assert.deepEqual(calcularLinea(linea({ codigoProducto: '9000001', precioVenta: 1050 }), ctx).observaciones, []);
  const sinConfig = new Map([['X', { codigo: 'X', precioBase: 1000 }]]);
  const r = calcularLinea(linea({ codigoProducto: 'X', precioVenta: 1050 }), { ...ctx, productos: sinConfig });
  assert.deepEqual(r.observaciones, [OBS.SIN_COMISION_CONFIGURADA]);
});

test('una corrección manual manda sobre el producto y marca la línea', () => {
  const r = calcularLinea(linea({ correccion: { precioReal: 4165, comision2: 300 } }), ctx);
  assert.equal(r.sobreprecio, 0);
  assert.equal(r.comision, 2592);
  assert.equal(r.estado, ESTADO_LINEA.CORREGIDA);
});

test('una línea excluida no suma comisión ni sobreprecio', () => {
  const r = calcularLinea(linea({ excluida: true }), ctx);
  assert.equal(r.comision, 0);
  assert.equal(r.sobreprecio, 0);
  assert.equal(r.estado, ESTADO_LINEA.EXCLUIDA);
});

test('las observaciones ignoradas no ponen la línea por revisar', () => {
  const c = { ...config, observacionesIgnoradas: [OBS.NOTA_DE_CREDITO] };
  const r = calcularLinea(linea({ tipoDoc: 'NC', cantidad: -1 }), { ...ctx, config: c });
  assert.equal(r.estado, ESTADO_LINEA.CALCULADA);
});

test('nivelDeCuota', () => {
  assert.equal(nivelDeCuota(100, [170, 190]), 0);
  assert.equal(nivelDeCuota(180, [170, 190]), 1);
  assert.equal(nivelDeCuota(338, [170, 190]), 2);
});

test('la liquidación sigue la estructura del Excel', () => {
  // Montos ficticios, con comisiones ya en céntimos.
  const liq = calcularLiquidacion({
    lineas: [{ total: 25000000, comision: 1200000, sobreprecio: 321000, estado: 'calculada' }],
    conceptos: config.conceptos,
    cuotas: [18000000, 20000000],
    montos: { PROVISION_DEPOSITO: 25000, CELULAR: 4500, ANULADOS: 700 },
  });
  const m = Object.fromEntries(liq.filas.map((f) => [f.codigo, f.monto]));
  assert.equal(m.COMISIONES, 1200000);
  assert.equal(m.PROVISION_DEPOSITO, -25000);
  assert.equal(m.SUBTOTAL, 1175000);
  assert.equal(m.RETENCION, -587500);
  assert.equal(m.TOTAL_A_PAGAR, 582300);
  assert.equal(liq.totalAPagar, 582300);
  assert.equal(liq.nivelCuota, 2);
  assert.equal(liq.sobreprecio, 321000); // positivo: se informa, pero no entra al total
  assert.equal(m.SOBREPRECIO, 0);
});

test('el sobreprecio negativo que no se compensa se descuenta, y la tarjeta Provis tiene tope de 500', () => {
  const liq = calcularLiquidacion({
    lineas: [
      { total: 100000, comision: 100000, sobreprecio: 30000, estado: 'calculada' },
      { total: 50000, comision: 0, sobreprecio: -45000, estado: 'calculada' },
    ],
    conceptos: config.conceptos,
    montos: { PROVISION_DEPOSITO: 80000 },
  });
  const m = Object.fromEntries(liq.filas.map((f) => [f.codigo, f.monto]));
  assert.equal(m.PROVISION_DEPOSITO, -50000);
  assert.equal(m.SUBTOTAL, 50000);
  // Se retiene sobre lo que queda después de restar el sobreprecio: 50 % de 350,00.
  assert.equal(m.RETENCION, -17500);
  assert.equal(m.SOBREPRECIO, -15000);
  assert.equal(liq.totalAPagar, 17500);
});

test('el sobreprecio sin compensar se resta antes de la retención, que nunca pasa a favor por él', () => {
  const de = (comision, sobreprecio, montos = {}) => {
    const liq = calcularLiquidacion({ lineas: [{ total: 1000, comision, sobreprecio, estado: 'calculada' }], conceptos: config.conceptos, montos });
    return [liq.filas.find((f) => f.codigo === 'RETENCION').monto + 0, liq.totalAPagar];
  };
  assert.deepEqual(de(100, -100), [0, 0], 'S/ 1 de comisión y S/ 1 menos de precio dan cero');
  assert.deepEqual(de(300, -100), [-100, 100]);
  assert.deepEqual(de(100, 500), [-50, 50], 'a favor no se paga');
  assert.deepEqual(de(100, -300), [0, -200]);
  assert.deepEqual(de(0, -300), [0, -300]);
  assert.deepEqual(de(-200, -300), [100, -400], 'una devolución sigue devolviendo su retención');
  assert.deepEqual(de(300, -100, { SOBREPRECIO: 100 }), [-150, 50], 'lo elegido del Excel de comisiones sigue su orden');
});

test('una nota de crédito de otro periodo resta con el nivel que se pagó en ese periodo', () => {
  const prods = [{ codigo: 'A', precioBase: 1000, comision1: 100, comision2: 300 }];
  const vend = [{ codigo: '01', nombre: 'Vendedor Demo' }];
  const anterior = { ...periodoPorId('2025-12'), config: { ...config, cuotas: { '01': [100000, 200000] } }, montos: {}, productos: prods,
    lineas: [{ id: 'v', tipoDoc: 'FT', serie: 'F001', numero: '77', fecha: '2025-12-01', codigoProducto: 'A', codigoVendedor: '01',
      cantidad: 300, precioVenta: 1000, total: 300000, estadoSieerp: 'ok' }] };
  const actual = { ...periodo, config: { ...config, cuotas: { '01': [100000, 200000] } }, montos: {}, productos: prods,
    lineas: [
      { id: 'w', tipoDoc: 'FT', serie: 'F001', numero: '90', fecha: '2026-01-05', codigoProducto: 'A', codigoVendedor: '01',
        cantidad: 120, precioVenta: 1000, total: 120000, estadoSieerp: 'ok' },
      { id: 'nc', tipoDoc: 'NC', serie: 'F001', numero: '91', refTipoDoc: 'FT', refSerie: 'F001', refNumero: '77', fecha: '2026-01-06',
        codigoProducto: 'A', codigoVendedor: '01', cantidad: -10, precioVenta: 1000, total: -10000, estadoSieerp: 'ok' },
    ] };
  const r = calcularPeriodo({ vendedores: vend, periodos: [anterior, actual] }, actual);
  const venta = r.lineas.find((l) => l.id === 'w');
  const nc = r.lineas.find((l) => l.id === 'nc');
  assert.equal(venta.nivelComision, 1, 'este periodo solo llegó a la cuota 1');
  assert.equal(nc.nivelComision, 2, 'la venta original se pagó con la cuota 2');
  assert.equal(nc.periodoOrigen, '2025-12');
  assert.equal(nc.comision, -3000);
});

test('calcularPeriodo agrupa por vendedor', () => {
  const datos = { productos: [...productos.values()], vendedores: [...vendedores.values()] };
  const p = { ...periodo, config, montos: {}, lineas: [linea(), linea({ id: 'y', codigoVendedor: '02', nombreVendedor: 'OTRO' })] };
  const r = calcularPeriodo(datos, p);
  assert.equal(r.lineas.length, 2);
  assert.deepEqual(r.liquidaciones.map((l) => l.codigoVendedor), ['01', '02']);
  assert.equal(r.liquidaciones[1].vendedor.desconocido, true);
});

test('una venta posterior a la salida del vendedor queda por revisar', () => {
  const conSalida = new Map([['01', { codigo: '01', nombre: 'Vendedor Demo', estado: 'retirado', fechaSalida: '2025-12-31' }]]);
  const antes = calcularLinea(linea({ fecha: '2025-12-30' }), { ...ctx, vendedores: conSalida });
  const despues = calcularLinea(linea({ fecha: '2026-01-05' }), { ...ctx, vendedores: conSalida });
  assert.deepEqual(antes.observaciones, []);
  assert.deepEqual(despues.observaciones, [OBS.POSTERIOR_A_SALIDA]);
});

test('con las reglas provisionales el recargo va solo en tarjeta y Cálidda', () => {
  const c = { ...ctx, config: configPredeterminada() };
  const real = (formaPago) => calcularLinea(linea({ formaPago }), c).precioReal;
  assert.deepEqual(['T TARJETA', 'CC CALIDDA', 'D DEPOSITO', '00 CONTADO', ''].map(real), [4095, 4095, 3900, 3900, 3900]);
});

test('mientras las reglas estén por confirmar, el total se anuncia como provisional', () => {
  const total = (porConfirmar) => calcularPeriodo({ vendedores: [] }, {
    ...periodo, montos: {}, config: { ...configPredeterminada(), porConfirmar }, productos: [], lineas: [linea()],
  }).liquidaciones[0].filas.at(-1).nombre;
  assert.equal(total(true), 'Total a pagar provisional');
  assert.equal(total(false), 'Total a pagar');
});

test('en el nivel 1, un producto con solo Comisión 2 no paga; si vino del Excel por confirmar, además se revisa', () => {
  const con = (nivel, producto = {}, extra = {}) => calcularLinea(linea({ precioVenta: 4095, ...extra }), {
    ...ctx, nivel, productos: new Map([['9000013', { ...productos.get('9000013'), ...producto }]]) });
  const dudoso = { porConfirmar: true };
  assert.deepEqual([con(1).comision, con(1).observaciones], [0, []]);
  assert.deepEqual([con(1, dudoso).comision, con(1, dudoso).observaciones], [0, [OBS.SIN_COMISION_1]]);
  assert.deepEqual([con(2, dudoso).observaciones, con(0, dudoso).observaciones], [[], []]);
  assert.deepEqual(con(1, dudoso, { correccion: { comision1: 150 } }).observaciones, []);
});

test('un anticipo no es un producto: sin comisión, sin sobreprecio y sin observaciones, aunque esté en la lista', () => {
  const conAnticipo = new Map([...productos, ['ANTICIPO', { codigo: 'ANTICIPO', precioBase: 400000, comision1: 100, porConfirmar: true }]]);
  for (const precioVenta of [150000, -150000]) {
    for (const lista of [productos, conAnticipo]) {
      const r = calcularLinea(linea({ codigoProducto: 'ANTICIPO', cantidad: 1, precioVenta, total: precioVenta }), { ...ctx, productos: lista });
      assert.deepEqual([r.comision, r.sobreprecio, r.observaciones, r.estado], [0, 0, [], ESTADO_LINEA.CALCULADA]);
      assert.equal(r.total, precioVenta, 'cuenta para la cuota: el adelanto suma y su descuento resta');
    }
  }
  const nota = calcularLinea(linea({ codigoProducto: 'TEXTO', cantidad: 0, precioVenta: 0, total: 0 }), ctx);
  assert.deepEqual([nota.comision, nota.sobreprecio, nota.observaciones], [0, 0, []]);
});

test('medio céntimo del recargo no baja la venta de escalón ni la pone por revisar', () => {
  const p = new Map([['A', { codigo: 'A', precioBase: 2750, precioTienda: 2700, precioMinimo: 2600, comision1: 100, comision2: 200 }]]);
  const con = (precioVenta) => calcularLinea(linea({ codigoProducto: 'A', cantidad: 10, precioVenta }), { ...ctx, productos: p });
  // 27,50 × 1,05 = 28,875: SIEERP puede traer 28,87 o 28,88.
  for (const precio of [2887, 2888]) assert.deepEqual([con(precio).escalon, con(precio).comision, con(precio).observaciones], ['P3', 2000, []]);
  assert.deepEqual([con(2886).escalon, con(2886).comision], ['P2', 1500]);
});

test('un precio de venta negativo en un producto queda por revisar', () => {
  assert.ok(calcularLinea(linea({ precioVenta: -4095 }), ctx).observaciones.includes(OBS.SOBREPRECIO_NEGATIVO));
});

test('sin días trabajados la cuota queda en cero y no se alcanza ningún nivel', () => {
  assert.equal(nivelDeCuota(500, [0, 0]), 0);
  const p = { ...periodo, config: { ...config, cuotas: { '01': [100000, 200000] } }, montos: {}, productos: [...productos.values()], lineas: [linea()] };
  const con = (ajustes) => calcularPeriodo({ vendedores: [...vendedores.values()] }, { ...p, ajustesCuota: { '01': ajustes } }).liquidaciones[0];
  assert.deepEqual([con({ dias: 0 }).nivelCuota, con({ dias: 0 }).comisiones], [0, 0]);
  assert.equal(con({ dias: 0, nivel: 2 }).comisiones, 1728, 'el nivel concedido se respeta');
});
