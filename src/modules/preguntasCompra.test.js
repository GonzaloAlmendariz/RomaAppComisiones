import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from '../domain/calculo.js';
import { compraCompleta, porCompra } from '../domain/compras.js';
import { datosDemo } from '../domain/demo.js';
import { preguntarPorCompra, preguntasDeLaCompra } from './preguntasCompra.js';

const datos = datosDemo();
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);
const compras = [...porCompra(calculo.lineas).values()].map((v) => compraCompleta(calculo.lineas, v[0]));
const contexto = (linea) => ({ datos, periodo, calculo, linea });
const varias = compras.find((c) => c.documentos.length > 1 && c.ventas.length > 3 && c.enContra);
const linea = varias.ventas.find((l) => l.sobreprecio < 0);
const preguntar = (t, l = linea) => preguntarPorCompra(t, contexto(l));

// Preguntas inventadas: "lo que escribe | tema con que se responde".
const PREGUNTAS = `por qué queda así|porque
qué pasó aquí|porque
¿por qué se descuenta?|compensa
qué producto cubre la diferencia|compensa
cuánto falta por compensar|compensa
qué se vendió por debajo del precio real|bajo
hay algo por encima|encima
de dónde sale el precio real|precio-real
falta el precio real|precio-real
cuál es el precio mínimo|precio-real
por qué la comisión es cero|comision
llegó a la cuota|comision
cuánto recibe el vendedor|pago
cuánto gana|pago
qué falta revisar|pendiente
qué hago con esta venta|pendiente
por qué está en amarillo|pendiente
cuánto suma cada boleta|boletas
tiene otra compra este cliente|otras-compras
con cuál se puede unir|otras-compras
a cuánto se vendió en otras ventas|otros-precios
regalaron algo|obsequio
es provis|obsequio
cómo se pagó|datos
quién la vendió|datos
qué día fue|datos
cuánto compró|total
se decidió algo parecido antes|decidido
qué pasa si la excluyo|excluir`.split('\n').map((l) => l.split('|'));

for (const [texto, tema] of PREGUNTAS) test(`pregunta de una compra: ${texto}`, () => assert.equal(preguntar(texto).tema, tema));

test('ninguna pregunta sugerida queda sin respuesta, en ninguna compra', () => {
  for (const c of compras) {
    for (const t of preguntasDeLaCompra({ calculo, linea: c.primera })) {
      const r = preguntar(t, c.primera);
      assert.equal(r.tipo, 'respuesta', `${t} en ${c.clave}`);
      const x = r.respuesta;
      assert.ok(x.texto || x.filas?.length || x.cifras?.length || x.compras?.length || x.veredicto || x.pago || x.efecto || x.antecedentes, `sin contenido: ${t}`);
      assert.doesNotMatch(JSON.stringify(x.filas ?? []), /undefined|NaN/);
    }
  }
});

test('la respuesta es solo de los productos de esa compra', () => {
  const suyos = new Set(varias.ventas.map((l) => l.id));
  for (const t of ['de dónde sale el precio real', 'por qué queda así', 'comisión']) assert.ok(preguntar(t).respuesta.filas.every((f) => suyos.has(f.id)), t);
});

test('si se nombra un producto, se responde por ese', () => {
  const otra = varias.ventas.find((l) => l.descripcion !== linea.descripcion);
  assert.deepEqual(preguntar(`precio real de ${otra.descripcion.toLowerCase()}`).respuesta.filas.map((f) => f.id), [otra.id]);
  assert.deepEqual(preguntar('comisión de este producto').respuesta.filas.map((f) => f.id), [linea.id]);
});

test('un producto que no está en la compra se avisa y no se responde por otro', () => {
  const ajeno = calculo.lineas.map((l) => l.descripcion.split(' ')[0]).find((p) => p.length > 5 && !varias.ventas.some((l) => l.descripcion.includes(p)));
  const r = preguntar(`comisión de ${ajeno.toLowerCase()}`);
  assert.deepEqual([r.tipo, r.fuera], ['nada', [ajeno.toLowerCase()]]);
});

test('una palabra de la pregunta no se confunde con el nombre de otro producto', () => {
  const lineas = calculo.lineas.map((l, i) => (i === calculo.lineas.length - 1 ? { ...l, descripcion: 'OBSEQUIO PARA CLIENTE' } : l));
  for (const [q, tema] of [['¿Puede ser un obsequio?', 'obsequio'], ['¿Tiene otras compras el cliente?', 'otras-compras']]) {
    assert.equal(preguntarPorCompra(q, { ...contexto(linea), calculo: { ...calculo, lineas } }).tema, tema);
  }
});

test('lo que no se entiende se dice, y cómo hacer algo lleva a la guía', () => {
  assert.equal(preguntar('xilofono').tipo, 'nada');
  assert.equal(preguntar(' ').tipo, 'vacio');
  assert.ok(preguntar('cómo corrijo un precio').tareas.length);
});
