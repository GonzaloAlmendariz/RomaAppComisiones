import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularLinea, calcularPeriodo } from './calculo.js';
import { datosDemo } from './demo.js';
import { redondear } from './dinero.js';
import { evaluar, explicarCalculo, explicarVenta } from './explicacion.js';
import { configPredeterminada } from './reglas.js';
import { periodoPorId } from './periodo.js';

const comprobar = (op, donde) => {
  assert.equal(redondear(evaluar(op)) || 0, op.resultado.valor || 0, `${donde}: ${JSON.stringify(op)}`);
  assert.equal(op.redondeado, Math.abs(evaluar(op) - op.resultado.valor) > 1e-6, donde);
};

/** Rehace a mano cada operación y comprueba que lleva a los montos de la app. */
function comprobarPeriodo(datos, periodo) {
  const { lineas, liquidaciones } = calcularPeriodo(datos, periodo);
  let operaciones = 0;
  for (const l of lineas) {
    const pasos = explicarVenta(l);
    for (const p of pasos) for (const op of p.operaciones) { comprobar(op, `${l.id} ${p.id}`); operaciones += 1; }
    const de = (id) => pasos.find((p) => p.id === id);
    if (l.estado === 'excluida') { assert.equal(de('excluida').resultado.valor, 0); continue; }
    assert.equal(de('precio-real').resultado.valor, l.precioReal);
    assert.equal(de('comision').operaciones.at(-1).resultado.valor, l.comision);
    assert.equal(de('sobreprecio').resultado.valor, l.sobreprecio);
    // La cuenta de la comisión por unidad está completa: sin rebaja, es la comisión del nivel.
    if (!de('comision-unidad').operaciones.length) assert.equal(l.comisionUnidad, l.comisionNivel);
  }
  for (const liq of liquidaciones) {
    const suyas = lineas.filter((l) => l.codigoVendedor === liq.codigoVendedor);
    const pasos = explicarCalculo(liq, suyas, { porConfirmar: true });
    for (const p of pasos) for (const op of p.operaciones) { comprobar(op, `${liq.codigoVendedor} ${p.id}`); operaciones += 1; }
    const comisiones = pasos.find((p) => p.id === 'comisiones');
    assert.equal(comisiones.ventas.reduce((a, l) => a + l.comision, 0) + (liq.provis?.agregado ?? 0) - (liq.provis?.exceso ?? 0), comisiones.resultado.valor);
    assert.equal(pasos.at(-1).resultado.valor, liq.totalAPagar);
    // Un valor que viene de otro paso es el mismo que ese paso mostró.
    for (const p of pasos) for (const x of p.operaciones.flatMap((o) => o.terminos).filter((y) => y.de)) {
      assert.equal(Math.abs(x.valor), Math.abs(pasos.find((q) => q.id === x.de).resultado.valor), `${liq.codigoVendedor}: ${p.id} usa ${x.de}`);
    }
    // Ningún paso queda suelto: su resultado llega a otro, salvo el total y los que no mueven dinero.
    for (const p of pasos.slice(0, -1)) assert.ok(p.destinos.length || p.resultado.valor === 0, `${liq.codigoVendedor}: ${p.id} sin destino`);
  }
  return operaciones;
}

test('cada operación explicada da el monto de la app, en todos los periodos de demostración', () => {
  const datos = datosDemo();
  let total = 0;
  for (const p of datos.periodos) total += comprobarPeriodo(datos, p);
  assert.ok(total > 500);
});

test('también con cada nivel de cuota, descuentos, tope de Provis, ventas excluidas y cuotas ausentes', () => {
  const datos = datosDemo();
  const base = datos.periodos.at(-1);
  const montos = Object.fromEntries(datos.vendedores.map((v) => [v.codigo, { PROVISION_DEPOSITO: 62000, CELULAR: 4200, ANULADOS: 100, PRESTAMO: 15001 }]));
  const lineas = base.lineas.map((l, i) => (i % 9 === 0 ? { ...l, excluida: true } : i % 7 === 0 ? { ...l, precioVenta: Math.round(l.precioVenta * 0.9) } : i % 11 === 0 ? { ...l, correccion: { comision1: 133, precioReal: 2999 } } : l));
  for (const cuotas of [[1, 2], [1, 1e12], [1e12, 2e12], null]) {
    const config = { ...base.config, cuotas: cuotas ? Object.fromEntries(datos.vendedores.map((v) => [v.codigo, cuotas])) : {} };
    comprobarPeriodo({ ...datos, periodos: [{ ...base, lineas, montos, config }] }, { ...base, lineas, montos, config });
  }
});

const periodo = periodoPorId('2026-01');
const producto = { codigo: 'A', precioBase: 3900, precioTienda: 3850, precioMinimo: 3800, comision1: 100, comision2: 200 };
const venta = (extra, nivel = 2, prod = producto) => calcularLinea(
  { id: '1', codigoVendedor: '01', codigoProducto: 'A', fecha: '2026-01-05', cantidad: 8.64, unidad: 'MTK', precioVenta: 4000, total: 34560, tipoDoc: 'BV', formaPago: 'D DEPOSITO', ...extra },
  { periodo, config: configPredeterminada(), productos: new Map([['A', prod]]), vendedores: new Map([['01', { codigo: '01' }]]), nivel });
const paso = (l, id) => explicarVenta(l).find((p) => p.id === id);
const valores = (op) => [...op.terminos.map((x) => [x.operador ?? '', x.valor]), ['=', op.resultado.valor]];

test('venta con tarjeta: el recargo se ve como multiplicación', () => {
  const l = venta({ formaPago: 'T TARJETA', precioVenta: 4200 });
  assert.deepEqual(valores(paso(l, 'precio-real').operaciones[0]), [['', 3900], ['×', 1.05], ['=', 4095]]);
  assert.deepEqual(valores(paso(l, 'comision').operaciones[0]), [['', 200], ['×', 8.64], ['=', 1728]]);
  assert.deepEqual(valores(paso(l, 'sobreprecio').operaciones[0]), [['', 4200], ['−', 4095], ['=', 105]]);
});

test('venta a precio de tienda: la rebaja sale de la diferencia de precios', () => {
  const ops = paso(venta({ precioVenta: 3860 }), 'comision-unidad').operaciones;
  assert.deepEqual(ops.map(valores), [[['', 3900], ['−', 3850], ['=', 50]], [['', 200], ['−', 50], ['=', 150]]]);
});

test('venta a precio de tienda con una diferencia mayor que la comisión: queda en cero y lo dice', () => {
  const p = paso(venta({ precioVenta: 3860 }, 1, { ...producto, comision1: 30 }), 'comision-unidad');
  assert.equal(p.resultado.valor, 0);
  assert.match(p.texto, /queda en cero/);
});

test('dice qué comisión se usa cuando el producto no tiene la del nivel', () => {
  assert.match(paso(venta({}, 2, { ...producto, comision2: null }), 'comision-unidad').texto, /no la tiene y se usa la Comisión 1/);
  assert.match(paso(venta({}, 1, { ...producto, comision1: null }), 'comision-unidad').texto, /solo tiene Comisión 2/);
  assert.match(paso(venta({}, 0), 'comision-unidad').texto, /no alcanzó el nivel 1/);
});

test('las reglas sin confirmar se anuncian solo en el paso que afectan', () => {
  const datos = datosDemo();
  const p = datos.periodos.at(-1);
  const { lineas, liquidaciones } = calcularPeriodo(datos, p);
  const liq = liquidaciones[0];
  const suyas = lineas.filter((l) => l.codigoVendedor === liq.codigoVendedor);
  const con = explicarCalculo({ ...liq, filas: liq.filas.map((f) => (f.tipo === 'porcentaje' ? { ...f, base: -30000, monto: 15000 } : f)) }, suyas, { porConfirmar: true });
  assert.match(con.find((x) => x.id === 'RETENCION').provisional, /subtotal es negativo/);
  assert.ok(explicarCalculo(liq, suyas).every((x) => !x.provisional), 'con las reglas confirmadas no hay avisos');
});

test('el motivo del precio real concuerda con el precio de venta, también si la lista no trae todos los precios', () => {
  const texto = (precioVenta, precios) => paso(venta({ precioVenta }, 2, { ...producto, ...precios }), 'precio-real').texto;
  assert.match(texto(3900, {}), /al precio público o por encima/);
  assert.match(texto(3860, {}), /precio de tienda\.$/);
  assert.match(texto(3810, {}), /por debajo del precio de tienda, así que se compara con el precio mínimo/);
  assert.match(texto(3700, {}), /por debajo del precio mínimo/);
  assert.match(texto(3890, { precioTienda: null, precioMinimo: null }), /por debajo del precio público\. La lista no tiene otro/);
  assert.match(texto(3700, { precioMinimo: null }), /por debajo del precio de tienda\. La lista no tiene precio mínimo/);
  assert.match(texto(3850, { precioTienda: null }), /por debajo del precio público, así que se compara con el precio mínimo/);
});

test('explica el anticipo y el medio céntimo del recargo sin decir que se vendió por debajo', () => {
  const anticipo = venta({ codigoProducto: 'ANTICIPO', cantidad: 1, precioVenta: -50000 });
  assert.match(paso(anticipo, 'precio-real').texto, /No es un producto de la lista/);
  assert.equal(paso(anticipo, 'sobreprecio').resultado.valor, 0);
  const medio = venta({ formaPago: 'T TARJETA', precioVenta: 2887 }, 2, { ...producto, precioBase: 2750, precioTienda: null, precioMinimo: null });
  assert.match(paso(medio, 'precio-real').texto, /al precio público o por encima/);
});
