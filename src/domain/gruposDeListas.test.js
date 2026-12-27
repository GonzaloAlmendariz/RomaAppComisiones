import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirPeriodo, aplicarLista, guardarListaDePrecios, quitarListaDelPeriodo, todos } from '../store/mutators.js';
import { enOtraLista, grupoDelTitulo, idNuevo, listaQueActualiza, listaQueRige, listasDePrecios, nombreNuevo, porGrupo, salenDeLista, usaEseNombre, versionEnFecha } from './gruposDeListas.js';
import { aplicarListaPrecios, datosDelComunicado, paquetesConLista } from './listasPrecios.js';
import { periodoPorId } from './periodo.js';
import { configPredeterminada } from './reglas.js';

const periodo = (id, productos = []) => ({ ...periodoPorId(id), estado: 'en-carga', config: configPredeterminada(), montos: {}, lineas: [], productos });
const item = (codigo, p3) => ({ codigo, descripcion: `DEMO ${codigo}`, p1: p3 - 200, p2: null, p3, comision1: null, comision2: null, traeComisiones: false, comisionVacia: false });
const SET = '2026-09';
const OCT = '2026-10';
const de = (d, id = SET) => d.periodos.find((p) => p.id === id);

/** Aplica una versión como lo hace la pantalla. lista: { id, nombre, grupo }, o null si no se dice a cuál pertenece. */
function aplicar(d, precios, version, desde, lista = null, { id = SET, siguientes = false, sinAplicar = [], rige } = {}) {
  const p = de(d, id);
  const items = Object.entries(precios).map(([c, p3]) => item(c, p3));
  const r = aplicarListaPrecios(p.productos, { items, paquetes: [] }, { origen: version, desde, inicioPeriodo: p.desde, sinAplicar: new Set(sinAplicar) });
  return todos(
    aplicarLista(id, { productos: r.productos, paquetes: paquetesConLista(p.paquetes, r, { origen: version, desde }) }, { lista: version, desde, archivo: 'x.xlsx', codigos: Object.keys(precios), rige }, { siguientes, ahora: '2026-09-01T00:00:00Z' }),
    ...(lista ? [guardarListaDePrecios({ ...lista, versiones: [version] })] : []),
  )(d);
}
const A1 = { id: 'lista-1', nombre: 'Liquidación 1', grupo: 'Liquidación' };
const A2 = { id: 'lista-2', nombre: 'Liquidación 2', grupo: 'Liquidación' };
const C = { id: 'lista-3', nombre: 'General 1', grupo: 'General' };
const base = () => {
  let d = { version: 4, vendedores: [], historial: [], periodos: [periodo(SET)] };
  d = aplicar(d, { A: 2000, B: 3000 }, 'Lista 10', '2026-08-22', A1);
  d = aplicar(d, { X: 500, Y: 600 }, 'Lista 11', '2026-08-22', A2);
  return aplicar(d, { G: 900, H: 950 }, 'Lista 12', '2026-08-22', C);
};
const rige = (d, codigo, fecha, id = SET) => {
  const r = listaQueRige(d, de(d, id), fecha).get(codigo);
  return [r.version, r.lista?.nombre ?? null, r.desde, r.salio];
};

test('dos listas de un grupo se actualizan por separado y las demás no cambian', () => {
  const d = aplicar(base(), { A: 2100, N: 700 }, 'Lista 20', '2026-09-05', A1);
  assert.deepEqual(porGrupo(listasDePrecios(d)).map((g) => [g.grupo, g.listas.map((l) => [l.nombre, l.versiones.map((v) => [v.nombre, v.desde, v.hasta])])]), [
    ['Liquidación', [['Liquidación 1', [['Lista 10', '2026-08-22', '2026-09-04'], ['Lista 20', '2026-09-05', null]]], ['Liquidación 2', [['Lista 11', '2026-08-22', null]]]]],
    ['General', [['General 1', [['Lista 12', '2026-08-22', null]]]]],
  ]);
  const nueva = listasDePrecios(d)[0].versiones[1];
  assert.deepEqual([nueva.entran, nueva.salen], [['N'], ['B']]);
  assert.deepEqual(rige(d, 'A', '2026-09-04'), ['Lista 10', 'Liquidación 1', '2026-08-22', false]);
  assert.deepEqual(rige(d, 'A', '2026-09-05'), ['Lista 20', 'Liquidación 1', '2026-09-05', false]);
  assert.deepEqual(rige(d, 'X'), ['Lista 11', 'Liquidación 2', '2026-08-22', false]);
  // B salió de su lista: conserva el precio de la versión anterior y se dice.
  assert.deepEqual(rige(d, 'B'), ['Lista 10', 'Liquidación 1', '2026-08-22', true]);
  assert.equal(de(d).productos.find((p) => p.codigo === 'B').precioBase, 3000);
});

test('el periodo siguiente conserva la lista y la fecha de cada producto', () => {
  let d = aplicar(base(), { A: 2100, B: 3000 }, 'Lista 20', '2026-09-05', A1);
  d = abrirPeriodo(OCT)(d);
  assert.deepEqual(rige(d, 'A', undefined, OCT), ['Lista 20', 'Liquidación 1', '2026-09-05', false]);
  assert.equal(listasDePrecios(d)[0].versiones.length, 2);
  d = aplicar(d, { A: 2100, B: 3000 }, 'Lista 30', '2026-09-22', A1, { id: OCT });
  assert.deepEqual(rige(d, 'A', undefined, OCT), ['Lista 30', 'Liquidación 1', '2026-09-22', false]);
  assert.equal(versionEnFecha(listasDePrecios(d)[0], '2026-09-21').nombre, 'Lista 20');
});

test('una versión llevada a los periodos abiertos que siguen se cuenta una vez', () => {
  let d = abrirPeriodo(OCT)(base());
  d = aplicar(d, { A: 2100, B: 3100 }, 'Lista 20', '2026-09-05', A1, { siguientes: true });
  assert.deepEqual(listasDePrecios(d)[0].versiones.map((v) => [v.nombre, v.desde]), [['Lista 10', '2026-08-22'], ['Lista 20', '2026-09-05']]);
  assert.deepEqual(rige(d, 'A', undefined, OCT), ['Lista 20', 'Liquidación 1', '2026-09-05', false]);
});

test('una versión con los mismos precios también se anota y quitarla devuelve la anterior', () => {
  const d = aplicar(base(), { A: 2000, B: 3000 }, 'Lista 20', '2026-08-22', A1, { rige: '2026-08-10' });
  assert.deepEqual(rige(d, 'A'), ['Lista 20', 'Liquidación 1', '2026-08-10', false]);
  const sin = quitarListaDelPeriodo(SET, { id: '2026-08-22|Lista 20', lista: 'Lista 20' })(d);
  assert.deepEqual(rige(sin, 'A'), ['Lista 10', 'Liquidación 1', '2026-08-22', false]);
  assert.deepEqual(listasDePrecios(sin)[0].versiones.map((v) => v.nombre), ['Lista 10']);
});

test('lo aplicado sin decir a qué lista pertenece se ve como una lista sin grupo y se puede anotar después', () => {
  const d = aplicar(base(), { Z: 100 }, 'Lista 40', '2026-09-01');
  const suelta = listasDePrecios(d).at(-1);
  assert.deepEqual([suelta.nombre, suelta.grupo, suelta.suelta], ['Lista 40', '', true]);
  const con = guardarListaDePrecios({ id: idNuevo(d), nombre: 'Importados 1', grupo: 'Importados', versiones: ['Lista 40'] })(d);
  assert.deepEqual(listasDePrecios(con).map((l) => l.nombre), ['Liquidación 1', 'Liquidación 2', 'Importados 1', 'General 1']);
  // Pasarla a otra lista la retira de la primera.
  const pasada = guardarListaDePrecios({ ...C, versiones: ['Lista 40'] })(con);
  assert.deepEqual(listasDePrecios(pasada).map((l) => [l.nombre, l.versiones.length]), [['Liquidación 1', 1], ['Liquidación 2', 1], ['General 1', 2]]);
});

test('un precio escrito a mano desde una fecha no sale de ninguna lista', () => {
  const d = base();
  d.periodos[0].productos = d.periodos[0].productos.map((p) => (p.codigo === 'A' ? { ...p, vigencias: [{ desde: '2026-09-10', lista: '', precioBase: 1 }] } : p));
  assert.deepEqual(rige(d, 'A'), [null, null, '2026-09-10', false]);
});

test('se propone la lista que el archivo reemplaza, la del mismo nombre o la que tiene sus productos', () => {
  const listas = listasDePrecios(base());
  const que = (x) => { const r = listaQueActualiza(listas, { codigos: [], nombre: '', reemplaza: null, ...x }); return r && [r.lista.nombre, r.motivo]; };
  assert.deepEqual(que({ codigos: ['Z'], reemplaza: '11' }), ['Liquidación 2', 'reemplaza']);
  assert.deepEqual(que({ codigos: ['Z'], nombre: 'LISTA 12' }), ['General 1', 'nombre']);
  assert.deepEqual(que({ codigos: ['A', 'B', 'N'], nombre: 'Lista 50' }), ['Liquidación 1', 'productos']);
  assert.equal(que({ codigos: ['A', 'N', 'M'], nombre: 'Lista 50' }), null);
  // Una lista larga que incluye los productos de una corta no la actualiza.
  assert.equal(que({ codigos: ['A', 'B', ...'CDEFGHIJ'], nombre: 'Lista 50' }), null);
  assert.equal(usaEseNombre(listas, 'lista 11', 'lista-1').nombre, 'Liquidación 2');
  assert.equal(usaEseNombre(listas, 'Lista 11', 'lista-2'), null);
});

test('grupo y nombre propuestos para una lista nueva', () => {
  assert.deepEqual(['LISTA DE PRECIOS LIQUIDACIÓN', 'Productos importados', 'LISTA EXCLUSIVA', 'Lista general', 'Comunicado 8'].map(grupoDelTitulo), ['Liquidación', 'Importados', 'Exclusivos', 'General', '']);
  assert.deepEqual([nombreNuevo(listasDePrecios(base()), 'Liquidación'), nombreNuevo([], 'Importados'), nombreNuevo([], '')], ['Liquidación 3', 'Importados 1', '']);
});

test('se dice qué productos ya están en otra lista y cuáles salen de la suya', () => {
  const d = base();
  const listas = listasDePrecios(d);
  const rigen = listaQueRige(d, de(d), '2026-09-05', listas);
  assert.deepEqual(enOtraLista(rigen, ['A', 'X', 'N'], 'lista-1').map((g) => [g.lista.nombre, g.version, g.codigos]), [['Liquidación 2', 'Lista 11', ['X']]]);
  assert.deepEqual(salenDeLista(listas[0], rigen, ['A', 'X', 'N'], '2026-09-05'), ['B']);
  // B salió de Liquidación 1: si después lo trae otra lista, no hay nada que elegir.
  const sinB = aplicar(d, { A: 2100 }, 'Lista 20', '2026-09-05', A1);
  assert.deepEqual(enOtraLista(listaQueRige(sinB, de(sinB)), ['B'], 'lista-3'), []);
  // Si en otra lista se eligió conservar el precio, sigue rigiendo la primera.
  const conserva = aplicar(d, { X: 9, G: 900 }, 'Lista 21', '2026-09-05', C, { sinAplicar: ['X'] });
  assert.deepEqual(rige(conserva, 'X'), ['Lista 11', 'Liquidación 2', '2026-08-22', false]);
});

test('el número de la lista que se reemplaza no se toma como el de la nueva', () => {
  const { numero, reemplaza } = datosDelComunicado(['Lista que reemplaza al comunicado N° 201'], 'comunicado 203.xlsx');
  assert.deepEqual([numero, reemplaza], ['203', '201']);
});

test('si dos versiones rigen desde el mismo día, vale la última que se aplicó', () => {
  let d = aplicar({ version: 4, vendedores: [], historial: [], periodos: [periodo(SET)] }, { A: 2000, B: 3000 }, 'Lista 9', '2026-08-22', A1);
  d = aplicar(d, { A: 2100 }, 'Lista 10', '2026-08-22', A1);
  assert.equal(versionEnFecha(listasDePrecios(d)[0], '2026-09-01').nombre, 'Lista 10');
  assert.deepEqual([rige(d, 'A')[0], rige(d, 'B')[3]], ['Lista 10', true]);
});
