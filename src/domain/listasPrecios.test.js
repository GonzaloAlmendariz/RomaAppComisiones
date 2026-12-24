import test from 'node:test';
import assert from 'node:assert/strict';
import { resumenCambios, aplicarListaPrecios, compararListas, leerHojasDePrecios, leerListaPrecios, migrarDatos, nuevoPeriodoDesde, productosDelPeriodo, VERSION_DATOS } from './listasPrecios.js';

// Filas ficticias con la misma forma que los comunicados de logística.
const COMUNICADO_A = [
  ['COMUNICADO N°99  - 2026', null, null, null, null, null, null, null, null, null],
  [null],
  ['LISTA DE PRECIO DEMO', null],
  ['REEMPLAZA AL COMUNICADO 98 / VIGENTE DESDE EL 11 SETIEMBRE', null],
  ['Códigos', 'Sap', 'Producto', 'Formato', 'Estado', 'P1', 'P2', 'P3', 'C1', 'C2'],
  ['9000001', 110000001, 'PISO DEMO UNO', '20X60', 'MATE', 20, 20.5, 21, 1, null],
  [0, 110000002, 'PISO DEMO DOS', '30X60', 'BRILLANTE', 18.5, 19, 19.5, null, 2],
  [null, null, 'PISO DEMO TRES SIN CODIGO', '30X30', 'MATE', 15, 15.5, 16, null, null],
  ['9000004', null, 'PISO DEMO CUATRO', '60X60', 'MATE', 'consultar', null, null, null, null],
  [null],
  ['OBSERVACIÓN:', null],
  ['P1: PRECIO POR PALETA AL CONTADO Y RECOJO EN ALMACÉN.', null],
];

const COMUNICADO_B = [
  ['COMUNICADO N°100 - 2026'],
  ['Formato', 'Código', 'SAP', 'Descripción Artículo', 'P1', 'P2', 'P3', 'COMI'],
  ['20X60', '9000005', '110000005', 'TABLON DEMO', 16, 17, 18, 1],
];

test('leerListaPrecios encuentra el encabezado, el título y las filas de productos', () => {
  const l = leerListaPrecios(COMUNICADO_A);
  assert.equal(l.titulo, 'COMUNICADO N°99 - 2026');
  assert.deepEqual(l.detalle, ['LISTA DE PRECIO DEMO', 'REEMPLAZA AL COMUNICADO 98 / VIGENTE DESDE EL 11 SETIEMBRE']);
  assert.equal(l.items.length, 3);
  assert.deepEqual(l.items[0], {
    fila: 6, codigo: '9000001', sap: '110000001', descripcion: 'PISO DEMO UNO', formato: '20X60',
    p1: 2000, p2: 2050, p3: 2100, comision1: 100, comision2: null, traeComisiones: true,
  });
  assert.equal(l.items[1].codigo, null, 'el código 0 significa sin código');
  assert.deepEqual(l.errores.map((e) => e.fila), [9]);
});

test('leerListaPrecios entiende la columna COMI de otras marcas', () => {
  const l = leerListaPrecios(COMUNICADO_B);
  assert.equal(l.items[0].comision1, 100);
  assert.equal(l.items[0].comision2, null);
  assert.equal(l.items[0].sap, '110000005');
});

test('leerListaPrecios avisa si no hay columna P1', () => {
  assert.equal(leerListaPrecios([['Hola'], ['Código', 'Precio']]).errores.length, 1);
});

test('aplicarListaPrecios empareja por código y por SAP, agrega nuevos y reporta los que no puede emparejar', () => {
  const productos = [
    { codigo: '9000001', descripcion: 'PISO UNO', precioBase: 1900, comision1: 50, comision2: null },
    { codigo: 'INT-2', sap: '110000002', descripcion: 'PISO DOS', precioBase: 1800, comision1: null, comision2: 150 },
    { codigo: 'OTRO', descripcion: 'NO ESTA EN LA LISTA', precioBase: 500 },
  ];
  const r = aplicarListaPrecios(productos, leerListaPrecios(COMUNICADO_A), { origen: 'Comunicado 99' });
  const m = new Map(r.productos.map((p) => [p.codigo, p]));
  assert.deepEqual(r.actualizados, ['9000001', 'INT-2']);
  assert.equal(m.get('9000001').precioBase, 2100, 'P3, precio público');
  assert.equal(m.get('9000001').precioTienda, 2050, 'P2, precio de tienda');
  assert.equal(m.get('9000001').precioMinimo, 2000, 'P1 es el precio mínimo');
  assert.equal(m.get('9000001').comision1, 100);
  assert.equal(m.get('INT-2').precioBase, 1950);
  assert.equal(m.get('INT-2').comision2, 200);
  assert.equal(m.get('OTRO').precioBase, 500, 'lo que no viene en el archivo no cambia');
  assert.deepEqual(r.sinEmparejar.map((i) => i.descripcion), ['PISO DEMO TRES SIN CODIGO']);
  const nuevos = aplicarListaPrecios(productos, leerListaPrecios(COMUNICADO_B));
  assert.deepEqual(nuevos.nuevos, ['9000005']);
});

test('compararListas', () => {
  const antes = [{ codigo: 'A', precioBase: 100 }, { codigo: 'B', precioBase: 200 }, { codigo: 'C', precioBase: 300 }];
  const ahora = [{ codigo: 'A', precioBase: 110 }, { codigo: 'B', precioBase: 200 }, { codigo: 'D', precioBase: 50 }];
  const d = compararListas(antes, ahora);
  assert.deepEqual(d.cambios, [{ codigo: 'A', descripcion: undefined, campos: [{ campo: 'precioBase', antes: 100, despues: 110 }] }]);
  assert.deepEqual(d.nuevos.map((p) => p.codigo), ['D']);
  assert.deepEqual(d.retirados.map((p) => p.codigo), ['C']);
  assert.equal(d.sinCambio, 1);
});

test('migrarDatos copia la lista única a cada periodo y es idempotente', () => {
  const v1 = { productos: [{ codigo: 'A', precioBase: 100 }], periodos: [{ id: 'p1' }, { id: 'p2' }] };
  const v2 = migrarDatos(v1);
  assert.equal(v2.version, VERSION_DATOS);
  assert.equal('productos' in v2, false);
  assert.deepEqual(v2.periodos.map((p) => p.productos[0].precioBase), [100, 100]);
  assert.notEqual(v2.periodos[0].productos[0], v2.periodos[1].productos[0], 'cada periodo tiene su copia');
  assert.equal(migrarDatos(v2), v2);
  assert.equal(productosDelPeriodo(v2, v2.periodos[0])[0].codigo, 'A');
});

test('nuevoPeriodoDesde parte de la lista y las reglas del anterior sin compartirlas', () => {
  const anterior = { id: '2026-09', config: { factorPrecioReal: 1.05, cuotas: { '01': [1, 2] } }, productos: [{ codigo: 'A', precioBase: 100 }] };
  const nuevo = nuevoPeriodoDesde(anterior, '2026-10');
  assert.equal(nuevo.desde, '2026-09-22');
  assert.equal(nuevo.estado, 'en-carga');
  assert.deepEqual(nuevo.productos, anterior.productos);
  nuevo.productos[0].precioBase = 999;
  nuevo.config.cuotas['01'][0] = 9;
  assert.equal(anterior.productos[0].precioBase, 100);
  assert.equal(anterior.config.cuotas['01'][0], 1);
});

test('resumenCambios', () => {
  assert.equal(resumenCambios({ cambios: 3, nuevos: 2 }), '3 productos cambiaron y 2 son nuevos');
  assert.equal(resumenCambios({ cambios: 0, nuevos: 1 }), '1 es nuevo');
  assert.equal(resumenCambios({ cambios: 1, nuevos: 0 }), '1 producto cambió');
  assert.equal(resumenCambios({ cambios: 0, nuevos: 0 }), 'no hubo cambios');
});

test('lista con fecha dentro del periodo: las ventas usan el precio de su fecha', async () => {
  const { aplicarListaPrecios, preciosEnFecha, alCierre, cambiosDentroDelPeriodo, sinVigencia, nuevoPeriodoDesde } = await import('./listasPrecios.js');
  const productos = [
    { codigo: 'A', descripcion: 'A', precioBase: 1000, comision1: 100, comision2: null },
    { codigo: 'B', descripcion: 'B', precioBase: 2000, comision1: 50, comision2: null },
  ];
  const l53 = { items: [{ codigo: 'A', p1: 1100, traeComisiones: false }] };
  const l54 = { items: [{ codigo: 'A', p1: 1200, comision1: 120, comision2: null, traeComisiones: true }] };
  const demo = { items: [{ codigo: 'B', p1: 2100, traeComisiones: false }] };
  let r = aplicarListaPrecios(productos, l53, { origen: 'Lista 53', desde: '2026-08-29', inicioPeriodo: '2026-08-22' }).productos;
  r = aplicarListaPrecios(r, l54, { origen: 'Lista 54', desde: '2026-09-10', inicioPeriodo: '2026-08-22' }).productos;
  r = aplicarListaPrecios(r, demo, { origen: 'Demo 12', desde: '2026-09-03', inicioPeriodo: '2026-08-22' }).productos;
  const a = r.find((p) => p.codigo === 'A');
  assert.equal(a.precioBase, 1000, 'el precio del inicio no cambia');
  assert.equal(preciosEnFecha(a, '2026-08-25').precioBase, 1000);
  assert.equal(preciosEnFecha(a, '2026-08-29').precioBase, 1100);
  assert.equal(preciosEnFecha(a, '2026-08-29').comision1, 100, 'la 53 no trae comisiones: se conservan');
  assert.deepEqual(preciosEnFecha(a, '2026-09-15').vigencia, { lista: 'Lista 54', desde: '2026-09-10' });
  assert.equal(preciosEnFecha(a, '2026-09-15').comision1, 120);
  assert.equal(alCierre(a).precioBase, 1200);
  assert.equal(alCierre(a).vigencias, undefined);
  assert.deepEqual(cambiosDentroDelPeriodo(r).map((c) => [c.lista, c.desde, c.productos]),
    [['Lista 53', '2026-08-29', 1], ['Demo 12', '2026-09-03', 1], ['Lista 54', '2026-09-10', 1]]);
  assert.equal(sinVigencia(a, '2026-08-29').vigencias.length, 1);
  const siguiente = nuevoPeriodoDesde({ config: {}, productos: r }, '2026-10');
  assert.equal(siguiente.productos.find((p) => p.codigo === 'A').precioBase, 1200);
  assert.equal(siguiente.productos.find((p) => p.codigo === 'B').precioBase, 2100);
});

test('una lista que rige desde el inicio del periodo reemplaza los precios', async () => {
  const { aplicarListaPrecios } = await import('./listasPrecios.js');
  const r = aplicarListaPrecios([{ codigo: 'A', precioBase: 1000 }], { items: [{ codigo: 'A', p1: 1100 }] },
    { origen: 'Lista 52', desde: '2026-08-22', inicioPeriodo: '2026-08-22' }).productos;
  assert.equal(r[0].precioBase, 1100);
  assert.equal(r[0].vigencias, undefined);
});

test('datosDelComunicado lee número, lista que reemplaza y vigencia', async () => {
  const { datosDelComunicado, fechaDeVigencia } = await import('./listasPrecios.js');
  const a = leerListaPrecios(COMUNICADO_A).comunicado;
  assert.deepEqual(a, { numero: '99', anio: 2026, reemplaza: '98', vigente: { dia: 11, mes: 9, anio: 2026 } });
  // Como los nombres de archivo reales.
  const b = datosDelComunicado([], 'COMUNICADO 62 - LISTA DE PRECIO DEMO (VIGENTE 11 SETIEMBRE 2026).xlsx');
  assert.equal(b.numero, '62');
  assert.deepEqual(b.vigente, { dia: 11, mes: 9, anio: 2026 });
  assert.equal(datosDelComunicado(['Lista sin datos']).vigente, null);
  // Sin año: se elige el que deja la fecha más cerca del periodo (22 dic 2025 al 21 ene 2026).
  const p = { desde: '2025-12-22', hasta: '2026-01-21' };
  assert.equal(fechaDeVigencia({ dia: 5, mes: 1, anio: null }, p), '2026-01-05');
  assert.equal(fechaDeVigencia({ dia: 28, mes: 12, anio: null }, p), '2025-12-28');
  assert.equal(fechaDeVigencia(null, p), null);
});

test('una lista con filas dudosas las informa y no las aplica', () => {
  const enc = ['Código', 'Producto', 'P1', 'P2', 'P3', 'C1', 'C2'];
  const l = leerListaPrecios([enc,
    ['1', 'UNO', 10, 11, 12, 1, '-'], ['2', 'DOS', 10, 'consultar', 12, 1, null], ['3', 'TRES', 10, 11, null, 1, null],
    ['4', 'CUATRO', 10, 11, 12, 1, null], ['4', 'CUATRO', 10, 11, 15, 1, null], ['5', 'CINCO', 10, 11, 12, 1, null], ['5', 'CINCO', 10, 11, 12, 1, null],
    ['6', 'SEIS', '1,250.00', '1,300', '1,350.50', 1, null], ['7', 'SIETE', null, 11, 12, 1, null], [null, 'P1: precio por paleta']]);
  assert.deepEqual(l.items.map((i) => i.codigo), ['1', '5', '6']);
  assert.equal(l.items[0].comision2, null);
  assert.deepEqual([l.items[2].p1, l.items[2].p2, l.items[2].p3], [125000, 130000, 135050]);
  assert.deepEqual(l.errores.map((e) => e.fila), [3, 4, 6, 10]);
});

test('una lista sin P3, con ventas de SIEERP o con precios en dos hojas dice qué hacer', () => {
  assert.match(leerListaPrecios([['Código', 'Producto', 'P1', 'P2'], ['1', 'UNO', 10, 11]]).errores[0].mensaje, /Falta la columna P3/);
  assert.match(leerListaPrecios([['Tdoc', 'NroDoc']]).errores[0].mensaje, /Carga de ventas/);
  const data = [['Código', 'Producto', 'P1', 'P2', 'P3'], ['1', 'UNO', 10, 11, 12]];
  assert.match(leerHojasDePrecios([{ data }, { data }]).errores[0].mensaje, /2 hojas/);
  assert.equal(leerHojasDePrecios([{ data: [['Notas']] }, { data }]).items.length, 1);
});

test('una lista cuyos códigos perdieron los ceros actualiza el producto y no crea otro', () => {
  const r = aplicarListaPrecios([{ codigo: '0091', descripcion: 'UNO', precioBase: 900 }], { items: [{ codigo: '91', p1: 1000, p3: 1200 }] });
  assert.deepEqual([r.actualizados, r.nuevos], [['0091'], []]);
  assert.equal(r.productos[0].precioBase, 1200);
});
