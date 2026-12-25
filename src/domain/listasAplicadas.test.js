import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarLista, abrirPeriodo, guardarListaParaDespues, quitarListaDelPeriodo } from '../store/mutators.js';
import { corregidosQueCambian, idDeLista, listasDelPeriodo, listasEnEspera, listasPorAplicar, llevarALosSiguientes, promocionesDeLaVenta, promocionesDeLista, quitarLista } from './listasAplicadas.js';
import { aplicarListaPrecios, paquetesConLista, preciosEnFecha } from './listasPrecios.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';

const producto = (codigo, precioBase, extra = {}) => ({ codigo, descripcion: `DEMO ${codigo}`, precioBase, precioTienda: null, precioMinimo: precioBase - 200, comision1: 100, comision2: null, sinComision: false, ...extra });
const periodo = (id, productos, extra = {}) => ({ ...periodoPorId(id), estado: 'en-carga', config: configPredeterminada(), montos: {}, lineas: [], productos, ...extra });
const datosCon = (...periodos) => ({ version: 4, vendedores: [], historial: [], periodos });
const item = (codigo, p3, extra = {}) => ({ codigo, descripcion: `DEMO ${codigo}`, p1: p3 - 200, p2: null, p3, comision1: null, comision2: null, traeComisiones: false, comisionVacia: false, ...extra });
const SET = '2026-09';
const INICIO = '2026-08-22';
const de = (datos, id = SET) => datos.periodos.find((p) => p.id === id);

/** Aplica una lista como lo hace la pantalla. */
function aplicar(datos, items, { lista = 'Lista 90', desde = INICIO, siguientes = false, paquetes = [], promociones = [], id = SET } = {}) {
  const p = de(datos, id);
  const r = aplicarListaPrecios(p.productos, { items, paquetes }, { origen: lista, desde, inicioPeriodo: p.desde });
  return aplicarLista(id, { productos: r.productos, paquetes: paquetesConLista(p.paquetes, r, { origen: lista, desde }), promociones }, { lista, desde, archivo: 'lista.xlsx' }, { siguientes, ahora: '2026-09-01T00:00:00Z' })(datos);
}
const quitar = (datos, lista = 'Lista 90', desde = INICIO, opciones) => quitarListaDelPeriodo(SET, { id: idDeLista(desde, lista), lista }, opciones)(datos);

test('quitar una lista del inicio devuelve los precios anteriores y retira los productos que agregó', () => {
  const antes = datosCon(periodo(SET, [producto('A', 2000, { origen: 'Lista 80' }), producto('B', 3000)]));
  const con = aplicar(antes, [item('A', 2500), item('NUEVO', 900)]);
  assert.equal(de(con).productos[0].precioBase, 2500);
  assert.deepEqual(listasDelPeriodo(de(con)).map((l) => [l.lista, l.inicio, l.productos]), [['Lista 90', true, 2]]);
  const { listasAplicadas, paquetes, ...sin } = de(quitar(con));
  assert.deepEqual([sin.productos, listasAplicadas], [de(antes).productos, undefined]);
});

test('quitar una lista con fecha conserva las demás y los precios que cambiaron después', () => {
  let d = datosCon(periodo(SET, [producto('A', 2000), producto('B', 3000)]));
  d = aplicar(d, [item('A', 2500), item('B', 3500), item('NUEVO', 900)], { desde: '2026-09-01' });
  d = aplicar(d, [item('A', 2700)], { lista: 'Lista 91', desde: '2026-09-10' });
  // Un precio de la primera lista se corrige a mano.
  d = { ...d, periodos: d.periodos.map((p) => ({ ...p, productos: p.productos.map((x) => (x.codigo === 'B' ? { ...x, vigencias: [{ ...x.vigencias[0], precioBase: 3400 }] } : x)) })) };
  const r = quitarLista(de(d), idDeLista('2026-09-01', 'Lista 90'));
  assert.deepEqual([r.cambian, r.agregados, r.conservan.map((p) => p.codigo)], [1, 1, ['B']]);
  const en = (codigo, fecha) => preciosEnFecha(r.periodo.productos.find((p) => p.codigo === codigo), fecha).precioBase;
  assert.deepEqual([en('A', '2026-09-05'), en('A', '2026-09-12'), en('B', '2026-09-05')], [2000, 2700, 3400]);
  assert.ok(!r.periodo.productos.some((p) => p.codigo === 'NUEVO'));
  assert.deepEqual(listasDelPeriodo(r.periodo).filter((l) => l.lista === 'Lista 91').length, 1);
});

test('aplicar dos veces la misma lista y quitarla devuelve lo que había antes de la primera', () => {
  const antes = datosCon(periodo(SET, [producto('A', 2000)]));
  for (const desde of [INICIO, '2026-09-01']) {
    const dos = aplicar(aplicar(antes, [item('A', 2500), item('N', 700)], { desde }), [item('A', 2600), item('N', 800)], { desde });
    assert.deepEqual(de(quitar(dos, 'Lista 90', desde)).productos, de(antes).productos);
  }
});

test('una lista aplicada antes de anotar se quita si tiene fecha', () => {
  const p = periodo(SET, [producto('A', 2000, { vigencias: [{ desde: '2026-09-01', lista: 'Lista 53', precioBase: 2200 }] })]);
  const [l] = listasDelPeriodo(p);
  assert.deepEqual([l.lista, l.productos], ['Lista 53', 1]);
  assert.deepEqual(quitarLista(p, l.id).periodo.productos, [producto('A', 2000)]);
});

test('los paquetes y las promociones de una lista salen con ella', () => {
  const antes = datosCon(periodo(SET, [producto('A', 2000), producto('B', 3000)]));
  const paquetes = [{ comision1: 500, comision2: null, filas: [item('A', 1900), item('B', 2900)] }];
  const promociones = promocionesDeLista({ promociones: [{ titulo: 'PROMOCIÓN 1', filas: [{ codigo: 'A', descripcion: 'DEMO A', p1: null, p2: null, p3: 1500 }] }, { titulo: 'Filas', motivo: 'Falta una columna', filas: [] }] }, { lista: 'Lista 90', desde: INICIO });
  const con = de(aplicar(antes, [item('A', 2500)], { paquetes, promociones }));
  assert.deepEqual([con.paquetes.length, con.promociones.length], [1, 1]);
  const sin = de(quitar({ ...antes, periodos: [con] }));
  assert.deepEqual([sin.paquetes, sin.promociones], [undefined, undefined]);
});

test('un comunicado tardío llega al periodo siguiente ya abierto, salvo donde ya hay otro precio', () => {
  let d = abrirPeriodo('2026-10')(datosCon(periodo(SET, [producto('A', 2000), producto('B', 3000)])));
  d = { ...d, periodos: d.periodos.map((p) => (p.id === '2026-10' ? { ...p, productos: p.productos.map((x) => (x.codigo === 'B' ? { ...x, precioBase: 3900 } : x)) } : p)) };
  const items = [item('A', 2500), item('B', 3500), item('N', 700)];
  const precios = (x) => Object.fromEntries(de(x, '2026-10').productos.map((p) => [p.codigo, p.precioBase]));
  assert.deepEqual(precios(aplicar(d, items, { desde: '2026-09-10' })), { A: 2000, B: 3900 });
  const con = aplicar(d, items, { desde: '2026-09-10', siguientes: true });
  assert.deepEqual(precios(con), { A: 2500, B: 3900, N: 700 });
  assert.deepEqual(precios(quitar(con, 'Lista 90', '2026-09-10', { siguientes: true })), { A: 2000, B: 3900 });
  const cerrado = { ...d, periodos: d.periodos.map((p) => (p.id === '2026-10' ? { ...p, estado: 'cerrado' } : p)) };
  assert.deepEqual(llevarALosSiguientes(cerrado, de(cerrado), { ...de(cerrado), productos: [producto('A', 1)] }), []);
});

test('una lista guardada espera a que se abra su periodo', () => {
  const lista = { id: '1', nombre: 'Lista 92', desde: '2026-09-25' };
  const d = guardarListaParaDespues(lista)(datosCon(periodo(SET, [])));
  assert.deepEqual([listasPorAplicar(d, de(d)).length, listasEnEspera(d).length], [0, 1]);
  const abierto = abrirPeriodo('2026-10')(d);
  assert.deepEqual([listasPorAplicar(abierto, de(abierto, '2026-10')).length, listasEnEspera(abierto).length], [1, 0]);
});

test('un precio corregido a mano se pregunta solo si la lista lo reemplaza', () => {
  const p = periodo(SET, [producto('A', 2100), producto('B', 3000)]);
  const historial = [{ accion: 'corregir-precio', periodo: SET, producto: 'A', cambios: [{ dato: 'precioBase', antes: 2000, ahora: 2100 }] }];
  const con = (desde) => aplicarListaPrecios(p.productos, { items: [item('A', 2500), item('B', 3500)] }, { origen: 'L', desde, inicioPeriodo: p.desde }).productos;
  assert.deepEqual(corregidosQueCambian(historial, p, p.productos, con(INICIO), INICIO).map((x) => [x.codigo, x.campos]), [['A', [{ campo: 'precioBase', corregido: 2100, lista: 2500 }]]]);
  assert.deepEqual(corregidosQueCambian(historial, p, p.productos, con('2026-09-10'), '2026-09-10'), []);
  // Completar un dato que faltaba no es corregir, y un precio que ya cambió por otra vía tampoco.
  assert.deepEqual(corregidosQueCambian([{ ...historial[0], cambios: [{ dato: 'precioBase', antes: null, ahora: 2100 }] }], p, p.productos, con(INICIO), INICIO), []);
  assert.deepEqual(corregidosQueCambian([{ ...historial[0], cambios: [{ dato: 'precioBase', antes: 1, ahora: 5 }] }], p, p.productos, con(INICIO), INICIO), []);
});

test('la venta dice con qué promoción coincide su precio, también con recargo de tarjeta', () => {
  const p = { promociones: [{ titulo: 'PROMO', lista: 'Lista 90', desde: '2026-09-01', filas: [{ codigo: '0091', p1: null, p2: null, p3: 2000 }] }] };
  const venta = (extra) => ({ codigoProducto: '91', fecha: '2026-09-05', precioVenta: 2000, ...extra });
  assert.equal(promocionesDeLaVenta(p, venta())[0].titulo, 'PROMO');
  assert.equal(promocionesDeLaVenta(p, venta({ precioVenta: 2100 }), { factor: 1.05 })[0].precio, 2000);
  assert.deepEqual([venta({ precioVenta: 2050 }), venta({ fecha: '2026-08-30' }), venta({ codigoProducto: '92' })].flatMap((l) => promocionesDeLaVenta(p, l)), []);
});
