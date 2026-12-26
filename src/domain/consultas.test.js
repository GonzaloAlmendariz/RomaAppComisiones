import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularLinea } from './calculo.js';
import { consultaSugerida, DESTINATARIOS, textoConsultas } from './consultas.js';
import { contextoDeVenta, ventaDevuelta } from './contexto.js';
import { LISTA_OBS } from './observaciones.js';
import { configPredeterminada } from './reglas.js';
import { consultarLinea, corregirLinea, excluirLinea, marcarRevisada, quitarConsulta, responderConsulta } from '../store/mutators.js';

const base = { id: 'a', tipoDoc: 'BV', serie: 'B1', numero: '1', fecha: '2026-09-01', codigoProducto: 'P1', codigoVendedor: '02', nombreVendedor: 'ANA', cantidad: 2, precioVenta: 1000, estadoSieerp: 'ok', formaPago: '' };
const ctx = {
  periodo: null, config: configPredeterminada(), vendedores: new Map([['02', { codigo: '02' }]]),
  productos: new Map([['P1', { codigo: 'P1', precioBase: 1000, comision1: 100, comision2: 200 }]]),
};
const con = (linea) => ({ periodos: [{ id: 'p', lineas: [linea] }] });
const de = (datos) => datos.periodos[0].lineas[0];
const pregunta = { a: 'Gerencia', pregunta: '¿Se aprobó?', persona: 'Marta', fecha: '2026-09-02' };

test('una consulta deja la venta por revisar sin cambiar su comisión, aunque ya estuviera resuelta', () => {
  for (const extra of [{}, { revisada: true }, { correccion: { comision2: 300 } }]) {
    const antes = calcularLinea({ ...base, ...extra }, ctx);
    const l = calcularLinea(de(consultarLinea('p', 'a', pregunta)(con({ ...base, ...extra }))), ctx);
    assert.equal(l.estado, 'por-revisar');
    assert.ok(l.observaciones.includes('EN_CONSULTA'));
    assert.equal(l.comision, antes.comision);
  }
});

test('decidir cierra la consulta y conserva la pregunta y la respuesta', () => {
  const abierta = responderConsulta('p', 'a', 'Sí, por correo')(consultarLinea('p', 'a', pregunta)(con(base)));
  const estados = [
    [marcarRevisada('p', 'a'), 'calculada'], [corregirLinea('p', 'a', { precioReal: 900 }), 'corregida'], [excluirLinea('p', 'a'), 'excluida'],
  ];
  for (const [decision, estado] of estados) {
    const l = de(decision(abierta));
    assert.equal(calcularLinea(l, ctx).estado, estado);
    assert.deepEqual(l.consulta, { ...pregunta, respuesta: 'Sí, por correo', cerrada: true });
  }
  assert.equal(calcularLinea(de(quitarConsulta('p', 'a')(abierta)), ctx).estado, 'calculada');
});

test('cada motivo propone a quién preguntar y qué', () => {
  for (const o of LISTA_OBS.filter((x) => x !== 'EN_CONSULTA')) {
    const s = consultaSugerida([o]);
    assert.ok(DESTINATARIOS.includes(s.a) && s.pregunta, o);
  }
  assert.deepEqual(consultaSugerida([]), { a: 'Vendedor', pregunta: '' });
});

test('el texto de las consultas agrupa por destinatario y omite las respondidas', () => {
  const l = (id, a, extra = {}) => ({ ...base, id, consulta: { a, pregunta: `¿${id}?`, ...extra } });
  const texto = textoConsultas([l('1', 'Gerencia'), l('2', 'Vendedor'), l('3', 'Gerencia'), l('4', 'Gerencia', { respuesta: 'ya' }), l('5', 'Gerencia', { cerrada: true })], (x) => [`venta ${x.id}`]);
  assert.equal(texto, 'Gerencia\n\nventa 1\n¿1?\n\nventa 3\n¿3?\n\n\nANA\n\nventa 2\n¿2?');
});

test('contextoDeVenta reúne el documento, el producto y el sobreprecio del vendedor', () => {
  const lineas = [
    { ...base, sobreprecio: -300, estado: 'por-revisar' },
    { ...base, id: 'b', codigoProducto: 'P2', sobreprecio: 500, estado: 'calculada' },
    { ...base, id: 'c', numero: '2', fecha: '2026-09-09', precioVenta: 1200, sobreprecio: -400, estado: 'calculada' },
    { ...base, id: 'd', numero: '3', fecha: '2026-09-02', precioVenta: 900, codigoVendedor: '05', sobreprecio: null, estado: 'calculada' },
    { ...base, id: 'e', numero: '4', precioVenta: 0, sobreprecio: 0, estado: 'calculada' },
  ];
  const c = contextoDeVenta(lineas, lineas[0]);
  assert.deepEqual(c.documento.ventas.map((l) => l.id), ['b']);
  assert.equal(c.documento.sobreprecio, 200);
  assert.deepEqual(c.producto.ventas.map((l) => l.id), ['d', 'c']);
  assert.deepEqual([c.producto.minimo, c.producto.maximo], [900, 1200]);
  assert.deepEqual([c.compra.aFavor, c.compra.enContra, c.compra.resultado], [500, 300, 200]);
  assert.equal(contextoDeVenta([lineas[0]], lineas[0]).producto.minimo, null);
});

test('ventaDevuelta encuentra la venta de origen en cualquier periodo', () => {
  const nc = { ...base, id: 'n', tipoDoc: 'NC', refTipoDoc: 'BV', refSerie: 'B1', refNumero: '0001' };
  const periodos = [{ id: '2026-08', lineas: [base] }, { id: '2026-09', lineas: [nc] }];
  assert.equal(ventaDevuelta(periodos, nc).venta.id, 'a');
  assert.equal(ventaDevuelta(periodos, { ...nc, codigoProducto: 'X' }).venta, null);
  assert.equal(ventaDevuelta(periodos, { ...nc, refNumero: '99' }).periodo, null);
  assert.equal(ventaDevuelta(periodos, { ...nc, refNumero: '' }).documento, null);
  assert.equal(ventaDevuelta(periodos, base), null);
});
