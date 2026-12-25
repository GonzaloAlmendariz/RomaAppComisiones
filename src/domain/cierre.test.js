import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { situacionDelCierre, vistosBuenosDe } from './cierre.js';
import { abrirCopia, crearCopia } from './copia.js';
import { datosDemo } from './demo.js';
import * as m from '../store/mutators.js';

const ID = '2026-09';
const base = datosDemo(ID);
const periodoDe = (d, id = ID) => d.periodos.find((p) => p.id === id);
const calculoDe = (d, id = ID) => calcularPeriodo(d, periodoDe(d, id));
const situacion = (d) => situacionDelCierre(periodoDe(d), calculoDe(d));
const respuesta = (d, codigo, estado = 'recibido', extra = {}) => ({
  estado, fecha: '2026-09-23', total: calculoDe(d).liquidaciones.find((l) => l.codigoVendedor === codigo).totalAPagar, ...extra,
});

/** El periodo de ejemplo sin nada por revisar y con las reglas confirmadas. */
const revisado = m.todos(
  ...periodoDe(base).lineas.map((l) => m.marcarRevisada(ID, l.id)), m.confirmarReglas(ID), m.cambiarEstadoPeriodo(ID, 'en-visto-bueno'),
)(base);
const respondido = calculoDe(revisado).liquidaciones.reduce((d, l) => m.registrarVistoBueno(ID, l.codigoVendedor, respuesta(d, l.codigoVendedor))(d), revisado);
const cierre = { fecha: '2026-09-28T15:00:00Z', persona: 'Prueba' };
const cerrado = m.cerrarPeriodo(ID, cierre)(respondido);

test('el periodo se cierra solo con todo revisado, respondido y con las reglas confirmadas', () => {
  assert.equal(situacion(base).revisado, false);
  assert.ok(situacion(revisado).revisado);
  assert.equal(situacion(revisado).faltan, calculoDe(revisado).liquidaciones.length);
  assert.ok(situacion(respondido).listo);
  assert.equal(periodoDe(cerrado).estado, 'cerrado');
  assert.equal(periodoDe(m.cerrarPeriodo(ID, cierre)(revisado)).estado, 'en-visto-bueno');
  const sinReglas = { ...respondido, periodos: respondido.periodos.map((p) => (p.id === ID ? { ...p, config: { ...p.config, porConfirmar: true } } : p)) };
  assert.equal(situacion(sinReglas).listo, false);
  assert.equal(periodoDe(m.cerrarPeriodo(ID, cierre)(sinReglas)).estado, 'en-visto-bueno');
});

test('una consulta impide cerrar y quien no responde no', () => {
  const con = (estado) => m.registrarVistoBueno(ID, '21', respuesta(respondido, '21', estado, { nota: 'Falta una venta.' }))(respondido);
  assert.equal(situacion(con('consulta')).faltan, 1);
  assert.ok(situacion(con('sin-respuesta')).listo);
  assert.equal(situacion(m.registrarVistoBueno(ID, '21', null)(respondido)).faltan, 1);
});

test('si el total cambia después del visto bueno, el vendedor vuelve a quedar pendiente', () => {
  const total = calculoDe(respondido).liquidaciones.find((l) => l.codigoVendedor === '21').totalAPagar;
  const d = m.fijarMonto(ID, '21', 'CELULAR', 12345)(respondido);
  const r = vistosBuenosDe(periodoDe(d), calculoDe(d)).find((x) => x.codigo === '21');
  assert.deepEqual([r.estado, r.totalAntes, r.fecha], ['pendiente', total, null]);
  const consulta = m.registrarVistoBueno(ID, '21', respuesta(respondido, '21', 'consulta', { nota: 'No recibió celular.' }))(respondido);
  const c = m.fijarMonto(ID, '21', 'CELULAR', 12345)(consulta);
  assert.equal(vistosBuenosDe(periodoDe(c), calculoDe(c)).find((x) => x.codigo === '21').estado, 'consulta', 'la consulta sigue abierta');
});

test('un periodo cerrado conserva cada venta y cada liquidación', () => {
  const antes = calculoDe(respondido);
  const despues = calculoDe(cerrado);
  assert.deepEqual(despues.liquidaciones, antes.liquidaciones);
  const completa = (l) => ({ ...l, periodoOrigen: l.periodoOrigen ?? null, copiaDe: l.copiaDe ?? null, cambioDePrecio: l.cambioDePrecio ?? null, paquete: l.paquete ?? null, devolucion: l.devolucion ?? null });
  assert.deepEqual(despues.lineas.map(completa), antes.lineas.map(completa));
});

test('después del cierre nada cambia los montos', () => {
  const antes = calculoDe(cerrado).liquidaciones;
  const l = periodoDe(cerrado).lineas[0];
  const intentos = m.todos(
    m.marcarRevisada(ID, l.id, false), m.excluirLinea(ID, l.id), m.corregirLinea(ID, l.id, { precioReal: 1 }), m.fijarMonto(ID, '21', 'CELULAR', 99999),
    m.fijarCuotas(ID, '21', [1, 2]), m.fijarAjusteCuota(ID, '21', { dias: 1 }), m.guardarReglas(ID, { recargos: [], retencion: 0 }), m.reemplazarProductos(ID, []),
    m.guardarProducto(ID, { codigo: l.codigoProducto, descripcion: 'x', precioBase: 1 }), m.completarProducto(ID, l.codigoProducto, { precioBase: 1 }),
    m.registrarVistoBueno(ID, '21', null), m.cambiarEstadoPeriodo(ID, 'en-carga'),
  )(cerrado);
  assert.equal(periodoDe(intentos), periodoDe(cerrado));
  // La ficha del vendedor sí se puede editar, y aun así no altera lo pagado.
  const d = m.guardarVendedor({ codigo: '21', nombre: 'Otro nombre', estado: 'retirado', fechaSalida: '2026-08-25' })(cerrado);
  assert.deepEqual(calculoDe(d).liquidaciones, antes);
  assert.notDeepEqual(calculoDe({ ...d, periodos: respondido.periodos }).liquidaciones, antes, 'abierto sí cambiaría');
});

test('el periodo cerrado sale igual de una copia de los datos', async () => {
  const { datos, error } = await abrirCopia(new Blob([crearCopia(cerrado, new Date())]));
  assert.equal(error, undefined);
  assert.deepEqual(calculoDe(datos).liquidaciones.map((l) => [l.codigoVendedor, l.totalAPagar]), calculoDe(cerrado).liquidaciones.map((l) => [l.codigoVendedor, l.totalAPagar]));
  // El archivo guarda el cero sin signo.
  const ventas = (d) => calculoDe(d).lineas.map((l) => [l.id, l.comision + 0, l.estado]);
  assert.deepEqual(ventas(datos), ventas(cerrado));
});

test('una devolución en el periodo siguiente usa el nivel con que se pagó, aunque cambie la ficha del vendedor', () => {
  const liq = calculoDe(cerrado).liquidaciones.find((l) => l.codigoVendedor === '21');
  const venta = periodoDe(cerrado).lineas.find((l) => l.codigoVendedor === '21' && l.tipoDoc !== 'NC');
  let d = m.abrirPeriodo('2026-10')(cerrado);
  assert.equal(periodoDe(d, '2026-10').cierre, undefined);
  assert.equal(periodoDe(d, '2026-10').vistosBuenos, undefined);
  const nc = { ...venta, id: 'nc-1', tipoDoc: 'NC', fecha: '2026-09-25', cantidad: -1, refTipoDoc: venta.tipoDoc, refSerie: venta.serie, refNumero: venta.numero };
  d = { ...d, periodos: d.periodos.map((p) => (p.id === '2026-10' ? { ...p, lineas: [nc] } : p)) };
  const nivel = (x) => calculoDe(x, '2026-10').lineas[0].nivelComision;
  assert.equal(nivel(d), liq.nivelCuota);
  assert.equal(nivel({ ...d, vendedores: [] }), liq.nivelCuota);
});

test('al reabrir vuelve a revisión, se borran los vistos buenos y se calcula otra vez', () => {
  const d = m.reabrirPeriodo(ID)(cerrado);
  const p = periodoDe(d);
  assert.deepEqual([p.estado, p.cierre, p.vistosBuenos], ['en-revision', undefined, undefined]);
  assert.deepEqual(calculoDe(d).liquidaciones, calculoDe(respondido).liquidaciones);
  assert.equal(situacion(d).faltan, calculoDe(d).liquidaciones.length);
  assert.equal(m.reabrirPeriodo(ID)(revisado).periodos.at(-1), revisado.periodos.at(-1), 'solo reabre uno cerrado');
});
