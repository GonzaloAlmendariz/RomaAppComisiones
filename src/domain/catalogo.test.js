import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularLinea, calcularPeriodo } from './calculo.js';
import { buscarProductos, buscarVentas, historialDeProducto, pendientesDeProducto, tarifaDeProducto, ventasAnteriores, ventasDeProducto, ventasPorProducto } from './catalogo.js';
import { datosDemo } from './demo.js';
import { alCierre } from './listasPrecios.js';

const producto = (cambios = {}) => ({ codigo: 'A', descripcion: 'PORCELANATO 60X60 DEMO GRIS', precioBase: 4000, precioTienda: 3900, precioMinimo: 3700, comision1: 200, comision2: 300, sinComision: false, ...cambios });
const datos = datosDemo();
const [anterior, actual] = datos.periodos;
const calculo = calcularPeriodo(datos, actual);

test('la búsqueda acepta palabras en cualquier orden, sin tildes, y también el SAP y la marca', () => {
  const lista = [producto({ sap: '990', marca: 'DEMOCER' }), producto({ codigo: 'B', descripcion: 'GRIFERÍA DEMO' })];
  assert.deepEqual(buscarProductos(lista, 'gris 60x60').map((p) => p.codigo), ['A']);
  assert.deepEqual(buscarProductos(lista, 'griferia').map((p) => p.codigo), ['B']);
  assert.deepEqual(buscarProductos(lista, '990 democer').map((p) => p.codigo), ['A']);
  assert.equal(buscarProductos(lista, '  ').length, 2);
  assert.equal(buscarProductos(lista, 'gris blanco').length, 0);
});

test('los pendientes van del que más afecta al cálculo al que menos', () => {
  assert.deepEqual(pendientesDeProducto(producto()), []);
  assert.deepEqual(pendientesDeProducto(producto({ precioBase: null, comision1: null, comision2: null, porConfirmar: true })), ['sin-precio', 'sin-comision', 'por-confirmar']);
  assert.deepEqual(pendientesDeProducto(producto({ comision1: null, porConfirmar: true })), ['sin-comision-1', 'por-confirmar']);
  // En una lista de logística, un producto con solo Comisión 2 está completo.
  assert.deepEqual(pendientesDeProducto(producto({ comision1: null })), []);
  assert.deepEqual(pendientesDeProducto(producto({ comision1: null, comision2: null, sinComision: true })), []);
});

test('la tarifa paga lo mismo que una venta calculada a ese precio', () => {
  const p = producto();
  const tarifa = tarifaDeProducto(p);
  assert.deepEqual(tarifa.map((f) => [f.id, f.precio, f.nivel1, f.nivel2]), [['P3', 4000, 200, 300], ['P2', 3900, 100, 200], ['P1', 3700, 0, 0]]);
  for (const f of tarifa) {
    for (const nivel of [1, 2]) {
      const venta = calcularLinea({ id: 'v', codigoProducto: 'A', codigoVendedor: '1', fecha: '2026-09-01', tipoDoc: 'BV', cantidad: 1, precioVenta: f.precio, total: f.precio },
        { periodo: null, config: { recargos: [] }, productos: new Map([['A', p]]), vendedores: new Map([['1', {}]]), nivel });
      assert.equal(venta.comisionUnidad, f[`nivel${nivel}`], `${f.id}, nivel ${nivel}`);
    }
  }
});

test('la tarifa no inventa lo que falta', () => {
  const de = (cambios) => tarifaDeProducto(producto(cambios)).map((f) => [f.nivel1, f.nivel2]);
  assert.deepEqual(de({ precioTienda: null, precioMinimo: null }), [[200, 300], [null, null], [null, null]]);
  assert.deepEqual(de({ comision1: null, comision2: null }), [[null, null], [null, null], [null, null]]);
  assert.deepEqual(de({ comision1: null, porConfirmar: true })[0], [null, 300]);
  assert.deepEqual(de({ comision1: null })[0], [0, 300]);
  assert.deepEqual(de({ sinComision: true }), [[0, 0], [0, 0], [0, 0]]);
});

test('el historial solo trae las fechas en que algo cambió, con su lista', () => {
  const h = historialDeProducto(datos, actual, '9100001');
  assert.deepEqual(h.map((c) => [c.desde, c.lista, c.producto.precioBase]), [
    ['2026-09-09', 'Lista 54 Democer', 4095], ['2026-08-29', 'Lista 53 Democer', 4017], ['2026-08-22', null, 3900], ['2026-07-22', null, 3750],
  ]);
  assert.equal(h.at(-1).antes, null);
  assert.equal(h[0].producto.precioBase, alCierre(actual.productos.find((p) => p.codigo === '9100001')).precioBase);
  // Sin cambios entre periodos queda un solo registro, y un periodo no ve los cambios posteriores.
  assert.equal(historialDeProducto(datos, actual, '9100012').length, 1);
  assert.equal(historialDeProducto(datos, anterior, '9100001').length, 1);
  assert.deepEqual(historialDeProducto(datos, actual, 'NO EXISTE'), []);
});

test('la lista heredada del periodo anterior no se repite como causa de un cambio a mano', () => {
  const p = (id, desde, precioBase) => ({ id, desde, productos: [producto({ precioBase, origen: 'Lista 61' })] });
  const periodos = [p('1', '2026-01-22', 4000), p('2', '2026-02-22', 4100)];
  assert.deepEqual(historialDeProducto({ periodos }, periodos[1], 'A').map((c) => c.lista), [null, 'Lista 61']);
});

test('las ventas por producto suman lo mismo que el periodo, sin las excluidas', () => {
  const vigentes = calculo.lineas.filter((l) => l.estado !== 'excluida');
  const todas = [...ventasPorProducto(calculo.lineas).values()];
  assert.equal(todas.reduce((a, t) => a + t.ventas, 0), vigentes.length);
  assert.equal(todas.reduce((a, t) => a + t.comision, 0), calculo.liquidaciones.reduce((a, l) => a + l.comisiones, 0));
  assert.equal(ventasPorProducto([{ ...vigentes[0], estado: 'excluida' }]).size, 0);
});

test('las ventas de un producto empiezan por las que faltan revisar', () => {
  const t = ventasDeProducto(calculo.lineas, '9100001');
  assert.equal(t.lineas.length, t.ventas);
  assert.ok(t.porRevisar > 0);
  assert.ok(t.lineas.slice(0, t.porRevisar).every((l) => l.estado === 'por-revisar'));
  assert.ok(t.lineas.slice(t.porRevisar).every((l) => l.estado !== 'por-revisar'));
  const precios = t.lineas.filter((l) => l.tipoDoc !== 'NC' && l.precioVenta > 0).map((l) => l.precioVenta);
  assert.deepEqual([t.minimo, t.maximo], [Math.min(...precios), Math.max(...precios)]);
  assert.deepEqual(ventasDeProducto(calculo.lineas, 'NO EXISTE').lineas, []);
});

test('los periodos anteriores no incluyen el que se está viendo', () => {
  assert.deepEqual(ventasAnteriores(datos, actual, '9100001').map((a) => a.periodo.id), [anterior.id]);
  assert.deepEqual(ventasAnteriores(datos, anterior, '9100001'), []);
});

test('buscarVentas encuentra por documento, producto o cliente', () => {
  const v = [
    { id: 1, serie: 'B001', numero: '0001012', codigoProducto: '9100001', descripcion: 'CERÁMICA GRIS', cliente: 'CLIENTE UNO' },
    { id: 2, serie: 'F001', numero: '0001013', codigoProducto: '9100002', descripcion: 'PEGAMENTO', cliente: null },
  ];
  const ids = (t) => buscarVentas(v, t).map((x) => x.id);
  assert.deepEqual([ids(''), ids('b001-0001012'), ids('1013'), ids('ceramica uno'), ids('nada')], [[1, 2], [1], [2], [1], []]);
});
