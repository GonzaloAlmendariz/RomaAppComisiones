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
    p1: 2000, p2: 2050, p3: 2100, comision1: 100, comision2: null, traeComisiones: true, comisionVacia: false,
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
  assert.deepEqual(l.errores.map((e) => e.fila), [3, 4, 10]);
  assert.deepEqual(l.repetidos.map((g) => g.map((i) => i.fila)), [[5, 6]]);
});

test('una lista sin P3, con ventas de SIEERP o con precios en dos hojas dice qué hacer', () => {
  assert.match(leerListaPrecios([['Código', 'Producto', 'P1', 'P2'], ['1', 'UNO', 10, 11]]).errores[0].mensaje, /Falta la columna "P3" \(precio público\)/);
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

test('cambiarPrecio distingue un precio mal registrado de uno que cambió desde una fecha', async () => {
  const { cambiarPrecio, precioRigeHasta, preciosEnFecha } = await import('./listasPrecios.js');
  const p = { codigo: '9000001', precioBase: 2000, precioTienda: 1900, precioMinimo: 1800, comision1: 100, comision2: 200, sinComision: false };
  const montos = (x, f) => { const { precioBase, precioTienda, precioMinimo, comision1, comision2, sinComision } = preciosEnFecha(x, f); return { precioBase, precioTienda, precioMinimo, comision1, comision2, sinComision }; };

  // Mal desde el inicio: cambia para todo el periodo y no se crea ningún precio con fecha.
  const corregido = cambiarPrecio(p, { ...montos(p, null), precioBase: 2100 });
  assert.equal(corregido.vigencias, undefined);
  assert.equal(preciosEnFecha(corregido, '2026-08-22').precioBase, 2100);

  // Cambió desde una fecha: el día anterior conserva el precio y solo se guarda el monto distinto.
  const nuevo = cambiarPrecio(p, { ...montos(p, null), precioBase: 2300 }, { desde: '2026-09-10', nuevo: true, lista: 'Comunicado 99' });
  assert.deepEqual(nuevo.vigencias, [{ desde: '2026-09-10', lista: 'Comunicado 99', precioBase: 2300 }]);
  assert.equal(preciosEnFecha(nuevo, '2026-09-09').precioBase, 2000);
  assert.equal(preciosEnFecha(nuevo, '2026-09-10').precioBase, 2300);
  assert.equal(precioRigeHasta(nuevo, null), '2026-09-09');
  assert.equal(precioRigeHasta(nuevo, '2026-09-10'), null);

  // Un segundo cambio anterior queda en orden, y corregirlo no toca los demás precios.
  const dos = cambiarPrecio(nuevo, { ...montos(nuevo, '2026-09-01'), precioBase: 2050 }, { desde: '2026-09-01', nuevo: true });
  assert.deepEqual(dos.vigencias.map((v) => v.desde), ['2026-09-01', '2026-09-10']);
  const arreglado = cambiarPrecio(dos, { ...montos(dos, '2026-09-01'), precioBase: 2060 }, { desde: '2026-09-01' });
  assert.deepEqual(['2026-08-31', '2026-09-05', '2026-09-15'].map((f) => preciosEnFecha(arreglado, f).precioBase), [2000, 2060, 2300]);

  // Lo que el cambio siguiente no menciona toma el valor corregido.
  const comision = cambiarPrecio(nuevo, { ...montos(nuevo, null), comision1: 120 });
  assert.equal(preciosEnFecha(comision, '2026-09-15').comision1, 120);

  // Dejar de pagar comisión desde una fecha.
  const sin = cambiarPrecio(p, { ...montos(p, null), comision1: null, comision2: null, sinComision: true }, { desde: '2026-09-10', nuevo: true });
  assert.deepEqual([preciosEnFecha(sin, '2026-09-09').comision1, preciosEnFecha(sin, '2026-09-10').comision1, preciosEnFecha(sin, '2026-09-10').sinComision], [100, null, true]);
});

// La forma de un comunicado con promociones: cada una con su encabezado, y la lista al final. Datos inventados.
const CON_PROMOCIONES = [
  [null, 'COMUNICADO N° 97 - 2026'], [null], [null, 'LISTA DE PRECIOS DEMO'], [null, 'REEMPLAZA COMUNICADO 96/ VIGENTE DESDE EL 14 DICIEMBRE DEL 2026'], [null],
  [null, 'PROMOCIÓN 1'],
  [null, 'DESCRIPCIÓN', null, null, 'P1', 'P2', 'P3'],
  [null, 'COMBO DEMO: JUEGO + LAVATORIO', null, null, 200, 210, 220],
  [null, 'CÓDIGO', 'SAP', 'DESCRIPCION POR FACTURAR'],
  [null, '0900001', 110000001, 'JUEGO DEMO'], [null, 9000002, null, 'LAVATORIO DEMO'],
  [null, '*INCLUYE 1 ASIENTO GRATIS (CÓD. 9000009)'],
  [null, 'PROMOCIÓN 2'],
  [null, 'CÓDIGO', 'SAP', 'DESCRIPCIÓN', 'P1', 'P2', 'P3'],
  [null, '0900001', 110000001, 'JUEGO DEMO', 100, 110, 120], [null, 9000007, null, 'SOLO EN PROMOCIÓN', 50, 55, 60],
  [null, '*SE VENDE TODO EL PAQUETE, NO POR SEPARADO.', null, null, 150, 165, 180],
  [null],
  [null, 'CÓDIGO', 'SAP', 'DESCRIPCIÓN', 'P1', 'P2', 'P3', 'COMI '],
  [null, '0900001', 110000001, 'JUEGO DEMO', 150, 160, 170.5, null],
  [null, 9000002, 'AB-1234', 'LAVATORIO DEMO', 80, 85, 90, 3],
  [null, '0900003', 'PROVEEDOR DEMO', 'GRIFO DEMO', 20, 21, 22, null],
  [null, '0900004', 'MARCADEMO', 'DUCHA DEMO', 30, 31, 32, null], [null, 900004, null, 'DUCHA DEMO', 30, 31, 35, null],
  [null, 'P1: MÁS DE 6 JUEGOS, RECOJO EN ALMACÉN Y PAGO AL CONTADO'], [null, 'P3: PRECIO PÚBLICO'],
];

test('un comunicado con promociones aplica solo la lista y muestra aparte las promociones', () => {
  const l = leerListaPrecios(CON_PROMOCIONES);
  assert.equal(l.titulo, 'COMUNICADO N° 97 - 2026');
  assert.deepEqual(l.comunicado, { numero: '97', anio: 2026, reemplaza: '96', vigente: { dia: 14, mes: 12, anio: 2026 } });
  assert.deepEqual(l.items.map((i) => [i.codigo, i.p1, i.p2, i.p3]), [['0900001', 15000, 16000, 17050], ['9000002', 8000, 8500, 9000], ['0900003', 2000, 2100, 2200]]);
  // Una marca o un nombre en la columna SAP no es un código.
  assert.deepEqual(l.items.map((i) => i.sap), ['110000001', 'AB-1234', null]);
  assert.deepEqual(l.promociones.map((p) => [p.titulo, p.filas.map((f) => f.p3)]), [['PROMOCIÓN 1', [22000]], ['PROMOCIÓN 2', [12000, 6000, 18000]]]);
  // Un producto repetido con precios distintos no se aplica, aunque una vez le falten los ceros.
  assert.equal(l.errores.length, 0);
  assert.deepEqual(l.repetidos.map((g) => g.map((i) => i.p3)), [[3200, 3500]]);
});

test('un producto con la comisión vacía en la lista no la paga, y se dice cuáles dejan de pagarla', () => {
  const productos = [
    { codigo: '0900001', descripcion: 'JUEGO', precioBase: 100, comision1: 500, comision2: 700, sinComision: false },
    { codigo: '9000002', descripcion: 'LAVATORIO', precioBase: 100, comision1: 100, comision2: null, sinComision: false },
    { codigo: '0900003', descripcion: 'GRIFO', precioBase: 100, comision1: null, comision2: null, sinComision: true },
  ];
  for (const opciones of [{}, { desde: '2026-12-25', inicioPeriodo: '2026-12-22' }]) {
    const r = aplicarListaPrecios(productos, leerListaPrecios(CON_PROMOCIONES), opciones);
    const [juego, lavatorio, grifo] = nuevoPeriodoDesde({ config: {}, productos: r.productos }, '2027-01').productos;
    // Los montos quedan guardados, por si se vuelve a activar su comisión.
    assert.deepEqual([juego.precioBase, juego.sinComision, juego.comision1, juego.comision2], [17050, true, 500, 700]);
    assert.equal(lavatorio.comision1, 300);
    assert.deepEqual([grifo.precioBase, grifo.sinComision], [2200, true]);
    assert.deepEqual(r.comisionConservada, []);
    assert.deepEqual(r.sinComisionNueva, [{ codigo: '0900001', descripcion: 'JUEGO', comision1: 500, comision2: 700 }]);
    const conserva = aplicarListaPrecios(productos, leerListaPrecios(CON_PROMOCIONES), { ...opciones, vaciaNoPaga: false });
    assert.deepEqual([conserva.sinComisionNueva, conserva.comisionConservada], [[], ['0900001', '0900003']]);
    assert.equal(conserva.productos[0].sinComision, false);
    assert.equal(r.nuevos.length, 0, 'lo que figura solo en una promoción no se agrega');
    assert.deepEqual(r.comisionParcial, []);
  }
});

test('una lista con una sola comisión conserva la otra y dice cuál', async () => {
  const { preciosEnFecha } = await import('./listasPrecios.js');
  const productos = [{ codigo: '9000002', descripcion: 'LAVATORIO', precioBase: 100, comision1: 100, comision2: 400, sinComision: false }];
  for (const opciones of [{}, { desde: '2026-12-25', inicioPeriodo: '2026-12-22' }]) {
    const r = aplicarListaPrecios(productos, leerListaPrecios(CON_PROMOCIONES), opciones);
    const p = preciosEnFecha(r.productos[0], '2026-12-31');
    assert.deepEqual([p.comision1, p.comision2], [300, 400]);
    assert.deepEqual(r.comisionParcial, [{ codigo: '9000002', descripcion: 'LAVATORIO', conservada: 'comision2', monto: 400 }]);
  }
});

test('una segunda lista del mismo día no quita la comisión que puso la primera', () => {
  const cuando = { desde: '2026-09-10', inicioPeriodo: '2026-08-22' };
  const item = (x) => ({ items: [{ codigo: 'A', p1: 100, p2: 110, p3: 120, ...x }] });
  const una = aplicarListaPrecios([{ codigo: 'A', precioBase: 100, comision1: 50 }], item({ traeComisiones: true, comision1: 80, comision2: null }), cuando);
  const dos = aplicarListaPrecios(una.productos, item({ p3: 130, traeComisiones: false }), cuando);
  assert.deepEqual([dos.productos[0].vigencias.length, dos.productos[0].vigencias[0].precioBase, dos.productos[0].vigencias[0].comision1], [1, 130, 80]);
});

const DE_PAQUETE = [['Código', 'Producto', 'P1', 'P2', 'P3', 'COMI'],
  ['1', 'UNO', 10, 11, 12, 2], ['2', 'DOS', 10, 11, 12, null], ['3', 'TRES', 10, 11, 12, null], ['4', 'CUATRO', 50, 51, 52, 9], ['1', 'UNO', 5, 5, 5, null]];

test('las filas que comparten una celda de comisión son un paquete, y las ocultas se señalan', async () => {
  const { nuevoPeriodoDesde, paquetesConLista, paquetesEnFecha } = await import('./listasPrecios.js');
  const l = leerHojasDePrecios([{ data: DE_PAQUETE, combinadas: ['F5:F6', 'A1:B1'], filasOcultas: new Set([4]) }]);
  assert.deepEqual(l.paquetes.map((p) => [p.comision1, p.filas.map((i) => [i.codigo, i.p3])]), [[900, [['4', 5200], ['1', 500]]]]);
  // El producto que figura también solo usa ese precio; el que está solo en el paquete no recibe la comisión del paquete.
  assert.deepEqual(l.items.map((i) => [i.codigo, i.p3, i.comision1, i.comisionVacia]), [['1', 1200, 200, false], ['2', 1200, null, true], ['3', 1200, null, true], ['4', 5200, null, false]]);
  assert.deepEqual([l.repetidos, l.errores], [[], []]);
  assert.deepEqual(l.ocultas.map((i) => i.codigo), ['3']);

  const productos = [{ codigo: '4', descripcion: 'CUATRO', precioBase: 5000, comision1: 300, comision2: null, sinComision: false }];
  const r = aplicarListaPrecios(productos, l, { desde: '2026-09-10', inicioPeriodo: '2026-08-22' });
  assert.deepEqual([r.comisionConservada, r.sinComisionNueva], [['4'], []]);
  const uno = paquetesConLista([], r, { origen: 'Lista 1', desde: '2026-09-10' });
  assert.deepEqual(uno, [{ id: '2026-09-10|1+4', lista: 'Lista 1', desde: '2026-09-10', comision1: 900, comision2: null,
    productos: [{ codigo: '4', precioBase: 5200, precioTienda: 5100, precioMinimo: 5000 }, { codigo: '1', precioBase: 500, precioTienda: 500, precioMinimo: 500 }] }]);
  // Otra lista con uno de sus productos lo termina; una de otra marca, no.
  const nada = { nuevos: [], paquetes: [] };
  const dos = paquetesConLista(uno, { ...nada, actualizados: ['1'] }, { desde: '2026-09-15' });
  assert.deepEqual([paquetesEnFecha({ paquetes: dos }, '2026-09-14').length, paquetesEnFecha({ paquetes: dos }, '2026-09-15').length], [1, 0]);
  assert.deepEqual(paquetesConLista(uno, { ...nada, actualizados: ['9'] }, { desde: '2026-09-15' }), uno);
  assert.equal(nuevoPeriodoDesde({ config: {}, productos: [], paquetes: uno }, '2026-10').paquetes[0].desde, '2026-09-22');
  assert.equal('paquetes' in nuevoPeriodoDesde({ config: {}, productos: [], paquetes: dos }, '2026-10'), false);
});

test('un código SAP que abarca varias filas no se asigna a sus productos', () => {
  const data = [['Código', 'SAP', 'Producto', 'P1', 'P2', 'P3'], ['1', 110000001, 'UNO', 10, 11, 12], ['2', 110000002, 'DOS', 10, 11, 12], ['3', null, 'TRES', 10, 11, 12]];
  const l = leerHojasDePrecios([{ data, combinadas: ['B3:B4'] }]);
  assert.deepEqual(l.items.map((i) => i.sap), ['110000001', null, null]);
});

test('un paquete con una fila ilegible no se aplica', () => {
  const data = DE_PAQUETE.map((f, i) => (i === 5 ? ['1', 'UNO', 'consultar', 5, 5, null] : f));
  const l = leerHojasDePrecios([{ data: [...data, ['7', 'SIETE', 1, 1, 1, null]], combinadas: ['F5:F7'] }]);
  assert.equal(l.paquetes.length, 0);
  assert.ok(l.errores.some((e) => /El paquete de las filas 5 a 7 no se aplica/.test(e.mensaje)));
});

test('un archivo solo con promociones lo dice', () => {
  const l = leerListaPrecios(CON_PROMOCIONES.slice(0, 17));
  assert.equal(l.items.length, 0);
  assert.match(l.errores[0].mensaje, /solo tiene promociones/);
});

test('la fecha de vigencia se reconoce como se escriba, y si no está clara queda sin fecha', async () => {
  const { datosDelComunicado } = await import('./listasPrecios.js');
  const once = (anio) => ({ dia: 11, mes: 9, anio });
  const casos = {
    'VIGENTE DESDE EL 11 SETIEMBRE': once(null), 'A partir del 11 de setiembre': once(null), 'Precios vigentes a partir del día 11 de septiembre del 2026': once(2026),
    'Rige desde el 11/09/2026': once(2026), 'VIGENCIA: 11 de setiembre': once(null), 'Vigencia: 11-09-26': once(2026), 'Desde 2026-09-11': once(2026),
    'Válido desde el viernes 11 de set. de 2026': once(2026), 'Vigente del 11 al 30 de setiembre': once(null), 'vigencia 11-set-26': once(2026),
    'A partir del 1° de octubre': { dia: 1, mes: 10, anio: null }, 'Rige desde el 1ro de octubre': { dia: 1, mes: 10, anio: null }, 'Vigente desde el primero de octubre': { dia: 1, mes: 10, anio: null },
    // No dicen desde cuándo rige, o dicen algo imposible.
    'Vigente hasta el 30 de setiembre': null, 'Vigencia: hasta 30/09/2026': null, 'Lista del 11/09/2026': null, 'Vigente desde el 31/02/2026': null,
    'Vigente desde el 09/25/2026': null, 'Descuento desde 10 cajas': null, 'Vigente desde la próxima semana': null,
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.deepEqual(datosDelComunicado([texto]).vigente, esperado, texto);
  assert.equal(datosDelComunicado(['Vigente desde el 11 de setiembre', 'Las promociones rigen desde el 15 de setiembre']).vigente, null, 'dos fechas');
  assert.deepEqual(datosDelComunicado(['Vigente desde el 11 de setiembre'], 'lista vigente 11-09-2026.xlsx').vigente, once(2026), 'la misma dos veces');
});

test('dos columnas con montos distintos para un dato no se eligen solas', () => {
  const con = (enc, ...filas) => leerListaPrecios([['Código', 'Producto', ...enc], ...filas.map((f, i) => [`${i + 1}`, 'DEMO', ...f])]);
  const nuevos = con(['P1', 'P2', 'P3', 'P1 NUEVO', 'P2 NUEVO', 'P3 NUEVO'], [10, 11, 12, 20, 21, 22]);
  assert.equal(nuevos.items.length, 0);
  assert.match(nuevos.errores[0].mensaje, /"P3" \(columna E\) y "P3 NUEVO" \(columna H\)/);
  for (const enc of [['P1', 'P2', 'P3', 'P3'], ['P1', 'P2', 'P3', 'PRECIO PÚBLICO'], ['P1', 'P2', 'P3', 'Nuevo P3']]) assert.match(con(enc, [10, 11, 12, 13]).errores[0]?.mensaje ?? '', /Hay más de una columna con montos para "P3"/, enc.join());
  assert.match(con(['P1', 'P2', 'P3', 'COMI', 'COMI NUEVA'], [10, 11, 12, 1, 2]).errores[0].mensaje, /"COMI" \(columna F\) y "COMI NUEVA"/);
  // Con los mismos montos, o sin ninguno, da igual cuál se lea.
  assert.equal(con(['P1', 'P2', 'P3', 'P3 NUEVO'], [10, 11, 12, 12]).items.length, 1);
  assert.equal(con(['P1', 'P2', 'P3', 'P3 NUEVO'], [10, 11, 12, null]).items.length, 1);
  // El precio anterior y las diferencias no compiten con el vigente: se dice que no se usan.
  const otros = con(['P1', 'P2', 'P3', 'P3 ANTERIOR', 'VAR % P3', 'PRECIO OFERTA', 'PIEZAS'], [10, 11, 12, 9, 5, 8, 4]);
  assert.deepEqual([otros.items.length, otros.sinUsar], [1, ['P3 ANTERIOR', 'VAR % P3', 'PRECIO OFERTA']]);
});

test('COMI 1 y COMI 2 son las dos comisiones, y COMI con C2 no pierde la segunda', () => {
  for (const enc of [['COMI 1', 'COMI 2'], ['COMI', 'C2']]) {
    const [it] = leerListaPrecios([['Código', 'Producto', 'P1', 'P2', 'P3', ...enc], ['1', 'DEMO', 10, 11, 12, 1, 2]]).items;
    assert.deepEqual([it.comision1, it.comision2], [100, 200], enc.join());
  }
});

test('una lista sin P2 conserva el registrado si queda entre los precios nuevos, y si no, lo dice', () => {
  const productos = [{ codigo: '1', descripcion: 'UNO', precioBase: 1200, precioTienda: 1100, precioMinimo: 1000, comision1: 200 }];
  const lista = (p1, p3) => leerListaPrecios([['Código', 'Producto', 'P1', 'P3'], ['1', 'UNO', p1, p3]]);
  const opciones = { origen: 'L', desde: '2026-09-10', inicioPeriodo: '2026-08-22' };
  for (const o of [{}, opciones]) {
    const r = aplicarListaPrecios(productos, lista(10.5, 12.5), o);
    assert.equal((r.productos[0].vigencias?.[0] ?? r.productos[0]).precioTienda, 1100);
    assert.deepEqual([r.tiendaConservada, r.tiendaRetirada], [[{ codigo: '1', descripcion: 'UNO', monto: 1100 }], []]);
    // Un P2 por debajo del nuevo mínimo daría sobreprecio donde no lo hay.
    const lejos = aplicarListaPrecios(productos, lista(20, 22), o);
    assert.equal((lejos.productos[0].vigencias?.[0] ?? lejos.productos[0]).precioTienda, null);
    assert.equal(lejos.tiendaRetirada.length, 1);
  }
});
