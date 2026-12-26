// Lo que la app propone al revisar: clientes excluidos antes, decisiones anteriores, posibles Provis y ventas que se
// resuelven juntas. En todos los casos propone y la persona decide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { casosParecidos, DECISION } from './antecedentes.js';
import { calcularPeriodo, ESTADO_LINEA } from './calculo.js';
import { clientesPorConfirmar } from './clientes.js';
import { devolucionesQueCoinciden, grupoBajoPrecio, vendedoresBajoPrecio } from './gruposRevision.js';
import { OBS } from './observaciones.js';
import { periodoPorId } from './periodo.js';
import { posiblesProvis } from './posiblesProvis.js';
import { configPredeterminada } from './reglas.js';
import { anotarMotivo, confirmarCliente, descartarProvis, excluirLinea, marcarProvis, marcarRevisada } from '../store/mutators.js';

const PRODUCTOS = [
  { codigo: '9000001', descripcion: 'PRODUCTO A', precioBase: 1000, comision1: 100, comision2: 200 },
  { codigo: '9000002', descripcion: 'PRODUCTO B', precioBase: 2000, comision1: 100, comision2: 200 },
];
let n = 0;
const venta = (x = {}) => {
  n += 1;
  return {
    id: x.id ?? `v${n}`, tipoDoc: 'BV', serie: 'B001', numero: String(n), fecha: '2026-09-01', codigoProducto: '9000001', descripcion: 'PRODUCTO A', codigoVendedor: '01',
    codigoCliente: `7000${n}`, cliente: `CLIENTE ${n}`, cantidad: 1, precioVenta: 1000, total: 1000, formaPago: 'CONTADO', estadoSieerp: 'ok', ...x,
  };
};
const periodo = (id, lineas) => ({ ...periodoPorId(id), estado: 'en-revision', config: configPredeterminada(), montos: {}, productos: PRODUCTOS, lineas });
const datosCon = (anteriores, actuales) => ({
  vendedores: [{ codigo: '01', nombre: 'Ana Demo', estado: 'activo' }, { codigo: '02', nombre: 'Luz Demo', estado: 'activo' }],
  periodos: [periodo('2026-08', anteriores), periodo('2026-09', actuales)], historial: [],
});
const agosto = (x) => venta({ fecha: '2026-08-01', ...x });
const ver = (datos) => { const p = datos.periodos.at(-1); return { p, ...calcularPeriodo(datos, p) }; };
const linea = (datos, id) => ver(datos).lineas.find((l) => l.id === id);

const trabajador = { codigoCliente: '40000001', cliente: 'TRABAJADOR DEMO' };
const excluida = (motivo, x = {}) => agosto({ ...trabajador, ...x, excluida: true, ...(motivo ? { motivoDecision: { motivo } } : {}) });

test('un cliente excluido por ser trabajador se pregunta en su venta siguiente, sin excluirla', () => {
  const datos = datosCon([excluida('Compra de trabajador')], [venta({ id: 'a', ...trabajador }), venta({ id: 'b' })]);
  const a = linea(datos, 'a');
  assert.deepEqual([a.estado, a.observaciones, a.clienteExcluido.cantidad], [ESTADO_LINEA.POR_REVISAR, [OBS.CLIENTE_EXCLUIDO], 1]);
  assert.ok(a.comision > 0);
  assert.equal(linea(datos, 'b').estado, ESTADO_LINEA.CALCULADA);
});

test('sin motivo escrito hacen falta dos exclusiones, y un documento equivocado no dice nada del cliente', () => {
  const cuantos = (...ls) => { const d = datosCon(ls, []); return clientesPorConfirmar(d, d.periodos[1]).size; };
  assert.equal(cuantos(excluida()), 0);
  assert.equal(cuantos(excluida(), excluida()), 1);
  assert.equal(cuantos(excluida('Documento equivocado'), excluida('Documento equivocado')), 0);
  assert.equal(cuantos(excluida('', { ausente: true }), excluida('', { ausente: true })), 0);
  // Descartar una versión repetida de la venta no es excluir al cliente.
  const repetida = () => excluida('', { version: { grupo: 'g', n: 1, descartada: true } });
  assert.equal(cuantos(repetida(), repetida()), 0);
  // El código que reúne a compradores sin identificar no es un cliente.
  assert.equal(cuantos(excluida('Transferencia', { codigoCliente: '00000000' }), excluida('Transferencia', { codigoCliente: '99', cliente: 'CLIENTES VARIOS' })), 0);
});

test('"Sí cuenta" deja de preguntar por el cliente, y quitar la revisión vuelve a preguntar', () => {
  const antes = datosCon([excluida('Transferencia')], [venta({ id: 'a', ...trabajador }), venta({ id: 'b', ...trabajador })]);
  const datos = confirmarCliente('2026-09', 'a')(antes);
  assert.deepEqual(['a', 'b'].map((id) => linea(datos, id).observaciones), [[], []]);
  assert.equal(linea(marcarRevisada('2026-09', 'a', false)(datos), 'a').estado, ESTADO_LINEA.POR_REVISAR);
});

test('excluir después otra venta del mismo cliente no reabre una ya revisada', () => {
  const conPrecio = datosCon([], [venta({ id: 'a', ...trabajador, precioVenta: 900 }), venta({ id: 'b', ...trabajador })]);
  let datos = marcarRevisada('2026-09', 'a')(conPrecio);
  assert.equal(linea(datos, 'a').estado, ESTADO_LINEA.CALCULADA);
  datos = anotarMotivo('2026-09', 'b', { motivo: 'Compra de trabajador' })(excluirLinea('2026-09', 'b')(datos));
  assert.equal(linea(datos, 'a').estado, ESTADO_LINEA.CALCULADA);
  assert.ok(!linea(datos, 'a').observaciones.includes(OBS.CAMBIO_TRAS_REVISION));
});

test('los casos parecidos son del mismo producto y motivo, y dicen cuándo siempre se decidió igual', () => {
  const aCero = { precioVenta: 0, total: 0 };
  const provis = () => agosto({ ...aCero, provis: true, revisada: true });
  const nueva = venta({ id: 'a', ...aCero });
  const casos = (...ls) => { const d = datosCon(ls, [nueva]); return casosParecidos(d, d.periodos[1], linea(d, 'a')); };
  const iguales = casos(provis(), provis(), provis());
  assert.deepEqual([iguales.motivo, iguales.casos.length, iguales.siempre], [OBS.PRECIO_CERO, 3, DECISION.PROVIS]);
  const distintos = casos(provis(), provis(), agosto({ ...aCero, correccion: { precioReal: 0 } }));
  assert.equal(distintos.siempre, null);
  assert.deepEqual(distintos.conteo.map((c) => [c.decision, c.cantidad]), [[DECISION.PROVIS, 2], [DECISION.OBSEQUIO, 1]]);
  assert.equal(casos(agosto({ ...aCero, codigoProducto: '9000002', provis: true })), null);
  assert.equal(casos(agosto({ precioVenta: 900, revisada: true })), null);
  assert.equal(casos(agosto(aCero)), null);
});

test('una posible Provis se propone por lo que se marcó antes y nunca queda marcada', () => {
  const provis = (k) => Array.from({ length: k }, () => agosto({ provis: true, revisada: true }));
  const normales = (k) => Array.from({ length: k }, () => agosto());
  const proponer = (anteriores, actuales = [venta({ id: 'a' })]) => { const d = datosCon(anteriores, actuales); const { p, lineas } = ver(d); return posiblesProvis(d, p, lineas); };
  const [una] = proponer(provis(5));
  assert.deepEqual([una.ventas, una.provis, una.marcada, una.linea.provis], [5, 5, true, false]);
  assert.equal(proponer([...provis(2), ...normales(2)])[0].marcada, false);
  assert.equal(proponer([...provis(1), ...normales(3)]).length, 0);
  assert.equal(proponer(provis(4))[0].marcada, false);
  // En el mismo periodo, por las del mismo vendedor.
  const suya = { provis: true, revisada: true };
  assert.deepEqual(proponer([], [venta(suya), venta({ id: 'a' }), venta({ id: 'b', codigoVendedor: '02' })]).map((x) => x.linea.id), ['a']);
  // Una devolución, una excluida, una corregida o una ya descartada no se proponen.
  assert.equal(proponer(provis(5), [venta({ tipoDoc: 'NC', cantidad: -1 }), venta({ excluida: true }), venta({ correccion: { comision1: 5 } }), venta({ noProvis: true })]).length, 0);
});

test('descartar una posible Provis no la vuelve a proponer, y marcarla quita el descarte', () => {
  const inicial = datosCon([agosto({ provis: true, revisada: true })], [venta({ id: 'a' })]);
  const cuantas = (d) => { const { p, lineas } = ver(d); return posiblesProvis(d, p, lineas).length; };
  assert.equal(cuantas(inicial), 1);
  const descartada = descartarProvis('2026-09', ['a'])(inicial);
  assert.equal(cuantas(descartada), 0);
  assert.equal(linea(descartada, 'a').estado, ESTADO_LINEA.CALCULADA);
  const marcada = marcarProvis('2026-09', ['a'])(descartada).periodos[1].lineas[0];
  assert.deepEqual([marcada.provis, marcada.noProvis], [true, undefined]);
});

test('las ventas bajo el precio real de un vendedor se aceptan juntas, salvo las de diferencia alta', () => {
  const datos = datosCon([], [
    venta({ id: 'a', precioVenta: 950, codigoCliente: '20000001' }), venta({ id: 'b', precioVenta: 900, codigoCliente: '20000001' }), venta({ id: 'alta', precioVenta: 500 }), venta({ precioVenta: 1100, codigoCliente: '20000001' }),
    venta({ id: 'otro', codigoVendedor: '02', precioVenta: 950 }), venta({ id: 'consulta', precioVenta: 950, consulta: { a: 'Vendedor', pregunta: '¿?' } }),
  ]);
  const { lineas } = ver(datos);
  assert.deepEqual([...vendedoresBajoPrecio(lineas).keys()], ['01']);
  const g = grupoBajoPrecio(lineas, '01');
  assert.deepEqual([g.ventas.map((l) => l.id), g.diferencia, g.altas, g.compensado], [['a', 'b'], -150, 1, 100]);
  assert.equal(grupoBajoPrecio(lineas, '02'), null);
});

test('una devolución coincide si tiene su venta, el mismo precio y no devuelve de más', () => {
  const original = venta({ id: 'v', numero: '500', cantidad: 2, total: 2000 });
  const nota = (x = {}) => venta({ tipoDoc: 'NC', serie: 'N001', cantidad: -1, total: -1000, refTipoDoc: 'BV', refSerie: 'B001', refNumero: '500', ...x });
  const coinciden = (...notas) => { const d = datosCon([], [original, ...notas]); return devolucionesQueCoinciden(d, ver(d).lineas).map((l) => l.id); };
  assert.deepEqual(coinciden(nota({ id: 'n1' })), ['n1']);
  assert.deepEqual(coinciden(nota({ id: 'n1' }), nota({ id: 'n2' })), ['n1', 'n2']);
  assert.deepEqual(coinciden(nota({ id: 'n1' }), nota({ id: 'n2' }), nota({ id: 'n3' })), []);
  assert.deepEqual(coinciden(nota({ precioVenta: 900 })), []);
  assert.deepEqual(coinciden(nota({ codigoVendedor: '02' })), []);
  assert.deepEqual(coinciden(nota({ refNumero: '501' })), []);
});

test('el motivo se va con la decisión', () => {
  const datos = anotarMotivo('2026-09', 'a', { motivo: 'Autorizado por gerencia', persona: 'Demo' })(marcarRevisada('2026-09', 'a')(datosCon([], [venta({ id: 'a', precioVenta: 900 })])));
  assert.equal(linea(datos, 'a').motivoDecision.motivo, 'Autorizado por gerencia');
  assert.equal(linea(marcarRevisada('2026-09', 'a', false)(datos), 'a').motivoDecision, undefined);
});
