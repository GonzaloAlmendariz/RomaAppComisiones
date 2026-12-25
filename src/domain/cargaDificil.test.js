// Archivos difíciles: columnas movidas o renombradas, copias, códigos sin ceros, formatos distintos y archivos equivocados.
// Todos los datos son inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { aplicarCarga, compararCarga, conVersiones, esExcelDeComisiones, leerHojasSieerp, reconocerCodigos, ultimaDescarga, ventasQueCambian } from './carga.js';
import { compararDeshacer, deshacerCarga } from './deshacerCarga.js';
import { contarVersiones, elegirVersion, excluirLinea, marcarRevisada } from '../store/mutators.js';
import { configPredeterminada } from './reglas.js';
import { periodoPorId } from './periodo.js';

const COLUMNAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'Total', 'cdVend', 'NOMBRE_VENDEDOR', 'Est', 'FPago', 'Observacion'];
const venta = (x = {}) => {
  const v = { Emp: '003', Tdoc: 'BV', Serie: 'B001', NroDoc: '0000001', Fecha: '2026-09-01', Codigo: '0091', Cantidad: 2, Precio: 10, cdVend: '02', NOMBRE_VENDEDOR: 'ANA DEMO', Est: 'ok', FPago: '00 CONTADO', ...x };
  return { Total: typeof v.Cantidad === 'number' && typeof v.Precio === 'number' ? v.Cantidad * v.Precio : null, ...v };
};
const hoja = (ventas, columnas = COLUMNAS, nombres = columnas) => [{ data: [nombres, ...ventas.map((v) => columnas.map((c) => v[c] ?? null))] }];
const leer = (...ventas) => {
  const r = leerHojasSieerp(hoja(ventas.map(venta)));
  assert.deepEqual(r.errores, []);
  return r.lineas;
};
const periodo = (id, lineas = [], extra = {}) => ({ ...periodoPorId(id), estado: 'en-carga', config: configPredeterminada(), montos: {}, productos: [], lineas, ...extra });
const datosCon = (...periodos) => ({
  vendedores: [{ codigo: '02', nombre: 'Ana Demo', estado: 'activo' }], periodos: periodos.length ? periodos : [periodo('2026-09')], historial: [],
});
const elDe = (d, id = '2026-09') => d.periodos.find((p) => p.id === id);
const comparar = (d, lineas, id) => compararCarga(d, elDe(d, id), lineas);
const cargar = (d, lineas, opciones, fecha = '2026-09-10T10:00:00Z') => aplicarCarga('2026-09', comparar(d, lineas), opciones, fecha)(d);
const conLineas = (d, f) => ({ ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.map(f) })) });
const mensajes = (hojas) => leerHojasSieerp(hojas).errores.map((e) => e.mensaje).join('\n');

test('las columnas pueden venir en otro orden y con mayúsculas, tildes, espacios o puntos distintos', () => {
  const nombres = { NroDoc: 'NRO. DOC', Codigo: 'Código', cdVend: 'Cd Vend', FPago: 'F.Pago', Tdoc: 'TDOC' };
  const orden = [...COLUMNAS].reverse();
  const r = leerHojasSieerp(hoja([venta()], orden, orden.map((c) => nombres[c] ?? c)));
  assert.deepEqual(r.errores, []);
  const d = cargar(datosCon(), leer({}));
  assert.equal(comparar(d, r.lineas).iguales, 1);
});

test('una columna con otro nombre se dice cuál falta y cuál no se reconoce', () => {
  const texto = mensajes(hoja([venta()], COLUMNAS, COLUMNAS.map((c) => (c === 'cdVend' ? 'Asesor' : c))));
  assert.match(texto, /Falta la columna "cdVend" \(código de vendedor\)/);
  assert.match(texto, /Asesor/);
});

test('sin forma de pago, estado o total no se carga: el pago saldría mal', () => {
  for (const c of ['FPago', 'Est', 'Total']) assert.match(mensajes(hoja([venta()], COLUMNAS.filter((x) => x !== c))), new RegExp(`Falta la columna "${c}"`));
});

test('dos descargas unidas: las copias se separan aunque la segunda traiga otro orden de columnas', () => {
  const orden = [...COLUMNAS].reverse();
  const una = [venta(), venta({ NroDoc: '0000002' })];
  const otra = [venta(), venta({ NroDoc: '0000002' }), venta({ NroDoc: '0000003' })];
  const r = leerHojasSieerp([{ data: [COLUMNAS, ...una.map((v) => COLUMNAS.map((c) => v[c])), orden, ...otra.map((v) => orden.map((c) => v[c]))] }]);
  assert.deepEqual(r.errores, []);
  assert.equal(r.lineas.length, 5);
  assert.deepEqual(r.repetidas.map((l) => l.numero), ['0000001', '0000002']);
});

test('el mismo producto anotado dos veces seguidas en un documento no es una copia', () => {
  const r = leerHojasSieerp(hoja([venta(), venta(), venta({ NroDoc: '0000002' }), venta(), venta()]));
  assert.equal(r.seguidas, 1);
  assert.deepEqual(r.repetidas.map((l) => l.filaOrigen), [5, 6]);
});

test('una venta que reaparece con otros datos se avisa', () => {
  const r = leerHojasSieerp(hoja([venta(), venta({ NroDoc: '0000002' }), venta({ Precio: 12 })]));
  assert.equal(r.repetidas.length, 0);
  assert.equal(r.distintas.length, 1);
  assert.deepEqual(r.distintas[0].versiones.map((v) => v.map((l) => l.precioVenta)), [[1000], [1200]]);
});

test('un archivo que perdió los ceros a la izquierda no suma las ventas otra vez', () => {
  const d = conLineas(cargar(datosCon(), leer({}, { NroDoc: '0000002' })), (l) => ({ ...l, revisada: true }));
  const sinCeros = { Emp: 3, NroDoc: 1, Codigo: 91, cdVend: 2 };
  const c = comparar(d, leer(sinCeros, { ...sinCeros, NroDoc: 2, Precio: 12 }, { ...sinCeros, NroDoc: 3 }));
  assert.deepEqual([c.iguales, c.cambiadas.length, c.nuevas.length, c.ausentes.length], [1, 1, 1, 0]);
  assert.deepEqual(c.cambiadas[0].campos, ['precioVenta', 'total']);
  assert.equal(c.cambiadas[0].despues.numero, '0000002');
  assert.equal(c.nuevas[0].codigoVendedor, '02');
  assert.equal(c.vendedoresNuevos.length, 0);
});

test('dos códigos que solo difieren en los ceros no se confunden', () => {
  const d = datosCon(periodo('2026-09', [], { productos: [{ codigo: '091' }, { codigo: '0091' }] }));
  assert.equal(reconocerCodigos(d, elDe(d), leer({ Codigo: '91' }))[0].codigoProducto, '91');
  const cargado = cargar(d, leer({ Codigo: '091' }, { Codigo: '0091', Precio: 30 }));
  const c = comparar(cargado, leer({ Codigo: '0091', Precio: 30 }, { Codigo: '091' }));
  assert.equal(c.iguales, 2);
});

test('números como texto: el último signo separa los decimales y lo dudoso se resuelve con el total', () => {
  const una = (x) => leerHojasSieerp(hoja([venta(x)]));
  assert.equal(una({ Precio: '1,250.50', Total: '2,501.00' }).lineas[0].precioVenta, 125050);
  assert.equal(una({ Precio: '1.250,50', Total: '2.501,00' }).lineas[0].precioVenta, 125050);
  assert.equal(una({ Precio: '1,250', Total: 2500 }).lineas[0].precioVenta, 125000);
  assert.equal(una({ Cantidad: '8,640', Precio: 10, Total: 86.4 }).lineas[0].cantidad, 8.64);
  assert.match(una({ Precio: '1,250' }).errores[0].mensaje, /miles o decimales/);
  assert.equal(una({ Tdoc: 'NC', Cantidad: '(2)', Precio: 'S/ 10.00', Total: '20.00-' }).lineas[0].total, -2000);
});

test('fechas con hora, con guiones o con año corto; las imposibles se rechazan', () => {
  for (const Fecha of ['01/09/2026 18:30:00', '1-9-2026', '01/09/26', '2026/09/01', new Date('2026-09-01T03:00:00Z'), 46266.9]) {
    assert.equal(leer({ Fecha })[0].fecha, '2026-09-01', String(Fecha));
  }
  for (const Fecha of ['09/22/2026', '31/02/2026', '2026-13-01']) assert.match(mensajes(hoja([venta({ Fecha })])), /Fecha no reconocida/, Fecha);
});

test('día y mes cambiados por un Excel en inglés: no se carga', () => {
  const archivo = [venta({ Fecha: new Date('2026-05-09T00:00:00Z') }), venta({ NroDoc: '0000002', Fecha: '22/09/2026' })];
  assert.match(mensajes(hoja(archivo)), /día y el mes cambiados/);
  const normal = [venta({ Fecha: new Date('2026-09-25T00:00:00Z') }), venta({ NroDoc: '0000002', Fecha: '22/09/2026' })];
  assert.equal(mensajes(hoja(normal)), '');
});

test('una fila con documento y producto nunca se salta en silencio', () => {
  assert.match(mensajes(hoja([venta(), venta({ NroDoc: '0000002', Tdoc: null })])), /Falta el tipo de documento/);
  assert.match(mensajes(hoja([venta({ Emp: null })])), /Falta el dato: empresa/);
  assert.match(mensajes(hoja([venta({ Codigo: '#N/A' })])), /error de Excel/);
  assert.match(mensajes(hoja([venta({ Tdoc: 'NC' })])), /debe ser negativa/);
  assert.equal(leerHojasSieerp(hoja([venta(), { Tdoc: 'TOTAL', Total: 20 }])).lineas.length, 1);
});

test('un archivo equivocado dice qué es y dónde va', () => {
  assert.match(mensajes([{ data: [['Código', 'Producto', 'P1', 'P2', 'P3']] }]), /lista de precios.*Catálogo de productos/);
  assert.match(mensajes([{ data: [] }]), /vacío/);
});

test('un cambio de forma de pago que cambia el recargo vuelve a revisión', () => {
  const d = conLineas(cargar(datosCon(), leer({})), (l) => ({ ...l, revisada: true }));
  const c = comparar(d, leer({ FPago: 'T TARJETA' }));
  assert.deepEqual(c.cambiadas[0].campos, ['formaPago']);
  const [l] = calcularPeriodo(d, elDe(aplicarCarga('2026-09', c)(d))).lineas;
  assert.ok(l.observaciones.includes('CAMBIO_EN_SIEERP'));
});

test('un dato vacío en el archivo no borra el que ya estaba', () => {
  const d = cargar(datosCon(), leer({ Observacion: 'entregar en obra' }));
  const c = comparar(d, leer({}));
  assert.deepEqual([c.iguales, c.informativas.length], [1, 0]);
});

test('dos cambios seguidos sin confirmar muestran el dato que se había revisado', () => {
  let d = conLineas(cargar(datosCon(), leer({})), (l) => ({ ...l, revisada: true }));
  d = cargar(d, leer({ Precio: 12 }), {}, '2026-09-11T10:00:00Z');
  d = cargar(d, leer({ Precio: 15 }), {}, '2026-09-12T10:00:00Z');
  const { cambio } = elDe(d).lineas[0];
  assert.deepEqual(cambio.campos[0], { campo: 'precioVenta', antes: 1000, despues: 1500 });
  assert.equal(cambio.porConfirmar, true);
  d = cargar(d, leer({}), {}, '2026-09-13T10:00:00Z');
  assert.equal(elDe(d).lineas[0].cambio.porConfirmar, true);
  assert.ok(elDe(d).lineas[0].cambio.campos.length);
});

test('si una venta de otro periodo cambió en SIEERP, se dice en cuál', () => {
  const d = datosCon(periodo('2026-08', leer({ Fecha: '2026-08-10' })), periodo('2026-09'));
  assert.deepEqual(comparar(d, leer({ Fecha: '2026-08-10' })).cambiadasEnOtro, []);
  assert.deepEqual(comparar(d, leer({ Fecha: '2026-08-10', Precio: 12 })).cambiadasEnOtro, [{ id: '2026-08', ventas: 1 }]);
});

test('descargar todo o solo lo nuevo llega al mismo resultado', () => {
  const [a, b, c] = [{}, { NroDoc: '0000002', Fecha: '2026-09-04' }, { NroDoc: '0000003', Fecha: '2026-09-05' }];
  const completa = cargar(cargar(datosCon(), leer(a, b)), leer(a, b, c));
  const parcial = cargar(cargar(datosCon(), leer(a, b)), leer(c));
  assert.deepEqual(elDe(parcial).lineas.map((l) => l.id), elDe(completa).lineas.map((l) => l.id));
  assert.equal(comparar(cargar(datosCon(), leer(a, b)), leer(c)).ausentes.length, 0);
});

test('avisa los días sin ventas entre una descarga y la siguiente, y los vendedores que no vienen', () => {
  const d = cargar(datosCon(), leer({}, { NroDoc: '0000002', cdVend: '05', NOMBRE_VENDEDOR: 'LUIS DEMO' }));
  assert.deepEqual(comparar(d, leer({ NroDoc: '0000009', Fecha: '2026-09-05' })).salto, { desde: '2026-09-02', hasta: '2026-09-04' });
  assert.equal(comparar(d, leer({ NroDoc: '0000009', Fecha: '2026-09-03' })).salto, null);
  const c = comparar(d, leer({}, { NroDoc: '0000003', cdVend: '07' }));
  assert.deepEqual(c.sinVendedor, [{ codigo: '05', nombre: 'LUIS DEMO', ventas: 1 }]);
  assert.equal(ventasQueCambian(c), 1);
});

// Ventas descargadas vendedor por vendedor: archivos sueltos o un libro con una hoja por vendedor.
const ANA = [venta(), venta({ NroDoc: '0000002', Fecha: '2026-09-20' })];
const LUZ = [venta({ NroDoc: '0000003', cdVend: '05', NOMBRE_VENDEDOR: 'LUZ DEMO' }), venta({ NroDoc: '0000004', cdVend: '05', NOMBRE_VENDEDOR: 'LUZ DEMO', Fecha: '2026-09-18' })];
const tabla = (ventas, extra = {}, columnas = COLUMNAS) => ({ ...hoja(ventas, columnas)[0], ...extra });

test('el archivo de un vendedor no marca como ausentes las ventas de los demás', () => {
  const d = cargar(datosCon(), leer(...ANA, ...LUZ));
  const r = comparar(d, leer(...ANA));
  assert.deepEqual([r.ausentes.length, r.deSinVendedor.length, r.iguales, r.salto], [0, 0, 2, null]);
  // La ausencia se mira solo entre las ventas de ese vendedor.
  assert.deepEqual(comparar(d, leer(ANA[0], { ...ANA[1], NroDoc: '0000009' })).ausentes.map((l) => l.numero), ['0000002']);
});

test('los días sin ventas se cuentan desde las últimas de los vendedores del archivo', () => {
  const d = cargar(datosCon(), leer(ANA[0]));
  assert.equal(comparar(d, leer(LUZ[1])).salto, null);
  assert.deepEqual(comparar(d, leer(ANA[1])).salto, { desde: '2026-09-02', hasta: '2026-09-19' });
});

test('varios archivos y varias hojas dan lo mismo que un archivo con todos los vendedores', () => {
  const datos = (r) => r.lineas.map(({ filaOrigen: _, ...l }) => l);
  const juntas = leerHojasSieerp(hoja([...ANA, ...LUZ]));
  const porHoja = leerHojasSieerp([{ sheet: 'Notas', data: [['Pendientes']] }, tabla(ANA, { sheet: 'Ana' }), tabla(LUZ, { sheet: 'Luz' }, [...COLUMNAS].reverse())]);
  const porArchivo = leerHojasSieerp([tabla(ANA, { archivo: 'ana.xlsx', sheet: 'Hoja1' }), tabla(LUZ, { archivo: 'luz.xlsx', sheet: 'Hoja1' })]);
  assert.deepEqual(datos(porHoja), datos(juntas));
  assert.deepEqual(datos(porArchivo), datos(juntas));
  assert.deepEqual(porHoja.tablas.map((t) => [t.hoja, t.ventas]), [['Ana', 2], ['Luz', 2]]);
});

test('una hoja con todas las ventas y otra por vendedor no las cuenta dos veces', () => {
  const r = leerHojasSieerp([tabla([...ANA, ...LUZ], { sheet: 'Todas' }), tabla(ANA, { sheet: 'Ana' }), tabla(LUZ, { sheet: 'Luz' })]);
  assert.equal(r.repetidas.length, 4);
  assert.equal(new Set(r.lineas.map((l) => l.id)).size, 8);
  // También si la hoja siguiente empieza con el documento en que terminó la anterior.
  assert.equal(leerHojasSieerp([tabla([ANA[0]], { sheet: '1' }), tabla([ANA[0]], { sheet: '2' })]).repetidas.length, 1);
});

test('un error en varios archivos dice en cuál está, y un archivo equivocado se señala sin detener a los demás', () => {
  const malo = leerHojasSieerp([tabla(ANA, { archivo: 'ana.xlsx' }), tabla([{ ...LUZ[0], Cantidad: 'dos' }], { archivo: 'luz.xlsx' })]).errores[0];
  assert.deepEqual([malo.lugar, malo.celda], ['luz.xlsx', 'G2']);
  const otro = leerHojasSieerp([tabla(ANA, { archivo: 'ana.xlsx' }), { archivo: 'notas.xlsx', data: [['Notas']] }]);
  assert.equal(otro.lineas.length, ANA.length);
  assert.deepEqual([otro.errores, otro.fallas.map((f) => f.archivo)], [[], ['notas.xlsx']]);
  const ninguno = leerHojasSieerp(['notas.xlsx', 'otras.xlsx'].map((archivo) => ({ archivo, data: [['Notas']] })));
  assert.match(ninguno.errores[0].mensaje, /^notas\.xlsx: /);
});

test('las columnas propias se ignoran y se nombran, y las hojas incompletas y filas ocultas se señalan', () => {
  const propias = [...COLUMNAS.slice(0, 5), 'Mi comisión', ...COLUMNAS.slice(5), 'Pagado'];
  const conPropias = ANA.map((v) => ({ ...v, 'Mi comisión': 5, Pagado: 'sí' }));
  const sinPrecio = COLUMNAS.filter((c) => c !== 'Precio' && c !== 'Total');
  const r = leerHojasSieerp([tabla(conPropias, { sheet: 'Ana', filasOcultas: new Set([3]) }, propias), tabla(LUZ, { sheet: 'Resumen' }, sinPrecio)]);
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.sobran, ['Mi comisión', 'Pagado']);
  assert.deepEqual(r.ocultas.map((l) => l.numero), ['0000002']);
  assert.deepEqual(r.lineas.map((l) => l.numero), ['0000001', '0000002']);
  assert.equal(r.sinLeer[0].hoja, 'Resumen');
  assert.match(r.sinLeer[0].motivo, /Precio/);
  assert.equal(leerHojasSieerp([tabla(ANA, { oculta: true })]).ocultas.length, 2);
});

test('una fila ilegible no hace pasar por ausente la venta que ya estaba, y propone el tipo de documento', () => {
  const d = cargar(datosCon(), leer(...ANA));
  const r = leerHojasSieerp(hoja([ANA[0], { ...ANA[1], Tdoc: 'º' }]));
  assert.match(r.errores[0].mensaje, /Por su serie parece BV \(boleta\)/);
  assert.equal(r.lineas.length, 1);
  assert.equal(comparar(d, r.lineas).ausentes.length, 0, 'su fecha queda fuera de las del archivo');
  const conFecha = leerHojasSieerp(hoja([ANA[0], { ...ANA[1], Tdoc: null }, venta({ NroDoc: '0000008', Fecha: '2026-09-21' })]));
  assert.equal(comparar(d, conFecha.lineas).ausentes.length, 1);
  assert.equal(compararCarga(d, elDe(d), conFecha.lineas, { sinCargar: conFecha.errores.map((e) => e.venta) }).ausentes.length, 0);
});

test('reconoce el Excel de comisiones por sus columnas', () => {
  const con = (propias) => leerHojasSieerp([tabla(ANA, {}, [...COLUMNAS, ...propias])]);
  assert.equal(esExcelDeComisiones(con(['PV', 'C1', 'C2', 'COM', 'SP', 'OBS', '.'])), true);
  assert.equal(esExcelDeComisiones(con(['Familia', 'OBS'])), false);
});

/* ───────── Dos versiones de una misma venta ───────── */

const conDosVersiones = (oculta = true) => {
  const r = leerHojasSieerp([{ sheet: 'Vieja', oculta, ...hoja([venta({ NroDoc: '0000009' }), venta()])[0] }, { sheet: 'Nueva', ...hoja([venta({ Precio: 12 })])[0] }]);
  return conVersiones(r.lineas, r.distintas, r.lugares);
};
const calculadas = (d) => calcularPeriodo(d, elDe(d)).lineas.filter((l) => l.numero === '0000001');
const enDuda = (d) => calculadas(d).filter((l) => l.observaciones.includes('VERSIONES')).map((l) => [l.precioVenta, l.estado]);
const suma = (d) => calculadas(d).filter((l) => !l.excluida).map((l) => l.precioVenta);

test('dos versiones de una venta se cuentan y pasan a Por revisar, con el lugar de cada una', () => {
  const d = cargar(datosCon(), conDosVersiones());
  assert.deepEqual(enDuda(d), [[1000, 'por-revisar'], [1200, 'por-revisar']]);
  assert.deepEqual(calculadas(d).map((l) => l.version.lugar), ['hoja Vieja, fila 3, oculta', 'hoja Nueva, fila 2']);
  assert.equal(elDe(d).lineas.find((l) => l.numero === '0000009').version, undefined);
  // Marcarla como revisada no decide qué versión vale.
  assert.equal(enDuda(marcarRevisada('2026-09', calculadas(d)[0].id)(d)).length, 2);
});

test('una fila oculta junto a la que la reemplazó también es otra versión, y dos filas a la vista no', () => {
  const [h] = hoja([venta(), venta({ Precio: 12 })]);
  assert.equal(leerHojasSieerp([{ ...h, filasOcultas: new Set([2]) }]).distintas.length, 1);
  assert.equal(leerHojasSieerp([h]).distintas.length, 0);
});

test('un producto anotado dos veces solo pone en duda la fila que cambió', () => {
  const r = leerHojasSieerp([hoja([venta(), venta({ Precio: 12 })])[0], hoja([venta(), venta({ Precio: 13 })])[0]]);
  assert.deepEqual(r.distintas[0].versiones.map((v) => v.map((l) => l.precioVenta)), [[1200], [1300]]);
});

test('al elegir una versión se excluyen las demás, y cargar otra vez el archivo respeta la decisión', () => {
  const d = cargar(datosCon(), conDosVersiones());
  const [vieja, nueva] = calculadas(d);
  const elegida = elegirVersion('2026-09', nueva.id)(d);
  assert.deepEqual([suma(elegida), enDuda(elegida)], [[1200], []]);
  // Las demás observaciones de la venta siguen por decidir.
  assert.equal(calculadas(elegida)[1].estado, 'por-revisar');
  assert.ok(calculadas(elegida)[1].observaciones.includes('PRODUCTO_DESCONOCIDO'));
  assert.equal(ventasQueCambian(comparar(elegida, conDosVersiones())), 0);
  // Excluir una a mano deja lo mismo, e incluirla otra vez devuelve la duda.
  const excluida = excluirLinea('2026-09', vieja.id)(d);
  assert.deepEqual([suma(excluida), enDuda(excluida)], [[1200], []]);
  assert.equal(enDuda(excluirLinea('2026-09', vieja.id, false)(excluida)).length, 2);
  const ambas = contarVersiones('2026-09', vieja.id)(d);
  assert.deepEqual([suma(ambas), enDuda(ambas)], [[1000, 1200], []]);
  assert.equal(ventasQueCambian(comparar(ambas, conDosVersiones())), 0);
});

test('una descarga posterior cambia la versión elegida, y si solo trae la descartada, esta vuelve a contar', () => {
  const d = cargar(datosCon(), conDosVersiones());
  const elegida = elegirVersion('2026-09', calculadas(d)[1].id)(d);
  const c = comparar(elegida, leer({ Precio: 14 }, { NroDoc: '0000009' }));
  assert.deepEqual([c.cambiadas.map((x) => [x.antes.precioVenta, x.despues.precioVenta]), c.ausentes.length], [[[1200, 1400]], 0]);
  const otra = comparar(elegida, leer({}, { NroDoc: '0000009' }));
  assert.deepEqual([otra.cambiadas.map((x) => x.regresa), otra.ausentes.length], [[true], 1]);
  const vuelta = cargar(elegida, leer({}, { NroDoc: '0000009' }), { ausentes: 'revisar' });
  assert.deepEqual(calculadas(vuelta).map((l) => l.estado), ['por-revisar', 'por-revisar']);
});

test('otra versión de una venta ya revisada la devuelve a Por revisar, y deshacer la carga la deja como estaba', () => {
  const base = conLineas(cargar(datosCon(), leer({}, { NroDoc: '0000009' }), {}, '2026-09-09T10:00:00Z'), (l) => ({ ...l, revisada: true }));
  const c = comparar(base, conDosVersiones());
  assert.deepEqual([c.nuevas.length, c.soloVersion.length, c.iguales], [1, 1, 2]);
  const d = cargar(base, conDosVersiones());
  assert.equal(enDuda(d).length, 2);
  const id = elDe(d).cargas.at(-1).id;
  assert.equal(compararDeshacer(d, '2026-09', id).versiones, 1);
  assert.deepEqual(elDe(deshacerCarga('2026-09', id)(d)).lineas, elDe(base).lineas);
  // La que se descartó por la versión que sale vuelve a contar.
  const elegida = elegirVersion('2026-09', calculadas(d)[1].id)(d);
  assert.deepEqual(suma(deshacerCarga('2026-09', id)(elegida)), [1000]);
});

/* ───────── Archivos anteriores ───────── */

test('se recuerdan todos los archivos del periodo, aunque salgan del historial', () => {
  let d = datosCon();
  const semana = [1, 2, 3, 4, 5, 6, 7];
  for (const n of semana) d = cargar(d, leer({ cdVend: `0${n}`, NroDoc: `000000${n}` }), { archivo: `v${n}.xlsx`, modificado: `2026-09-1${n}T08:00:00Z` }, `2026-09-1${n}T10:00:00.000Z`);
  assert.equal(elDe(d).cargas.length, 5);
  assert.equal(ultimaDescarga(elDe(d), ['01']).archivo, 'v1.xlsx');
  assert.equal(ultimaDescarga(elDe(d), ['99']), null);
  const deshecha = deshacerCarga('2026-09', '2026-09-17T10:00:00.000Z')(d);
  assert.equal(ultimaDescarga(elDe(deshecha), ['07']), null);
  // Lo cargado antes de guardar esta lista se lee del historial.
  const { descargas: _, ...antiguo } = elDe(d);
  assert.equal(ultimaDescarga(antiguo, ['06']).archivo, 'v6.xlsx');
});

test('una venta que vuelve a un dato ya reemplazado se señala, aunque el archivo sea de hoy', () => {
  let d = cargar(datosCon(), leer({}), {}, '2026-09-10T10:00:00Z');
  assert.equal(comparar(d, leer({ Precio: 12 })).cambiadas[0].vuelve, false);
  d = cargar(d, leer({ Precio: 12 }), {}, '2026-09-11T10:00:00Z');
  d = cargar(d, leer({ Precio: 13 }), {}, '2026-09-12T10:00:00Z');
  assert.deepEqual([10, 12, 14].map((Precio) => comparar(d, leer({ Precio })).cambiadas[0].vuelve), [true, true, false]);
  // Después de deshacer una carga, cargar otra vez su archivo no es volver atrás.
  const deshecha = deshacerCarga('2026-09', '2026-09-12T10:00:00Z')(d);
  assert.equal(comparar(deshecha, leer({ Precio: 13 })).cambiadas[0].vuelve, false);
});
