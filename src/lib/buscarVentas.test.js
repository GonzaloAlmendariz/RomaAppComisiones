import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from '../domain/calculo.js';
import { compraDe, compraCompleta } from '../domain/compras.js';
import { datosDemo } from '../domain/demo.js';
import { resumenDeVenta } from '../modules/textosCaso.js';
import { preguntarVentas } from './buscarVentas.js';

const datos = datosDemo();
const calculo = calcularPeriodo(datos, datos.periodos.at(-1));
const linea = calculo.lineas.find((l) => l.sobreprecio < 0);
const preguntar = (t, abierta = linea) => preguntarVentas(t, { calculo, linea: abierta });
const halladas = (r) => r.compras.flatMap((c) => c.halladas);

// Preguntas inventadas: "lo que escribe | tipo de respuesta | lo que entiende".
const PREGUNTAS = `compras de ana|ventas|Vendedor: Ana Torres Ruiz
¿por qué se descuenta?|compra|Compra abierta
¿quién vendió por debajo del precio real?|vendedores|Bajo el precio real
a qué precio se vendió el porcelanato|precios|Producto: porcelanato
ventas del 24 de agosto|ventas|Fecha: 24 de agosto
qué vendieron el 24/08|ventas|Fecha: 24 de agosto
productos sin precio real|ventas|Sin precio real
regalos de luis|ventas|A precio cero,Vendedor: Luis Paredes Soto
compras con varias boletas|ventas|En varios documentos
cuánto gana rosa|pago|Vendedor: Rosa Medina Paz
qué me falta revisar de ana|ventas|Por revisar,Vendedor: Ana Torres Ruiz
porcelanatos blancos|ventas|Producto: porcelanatos,Producto: blancos
porcelanto|ventas|Producto: porcelanato
B001-1034|compra|Documento: B001-1034
devoluciones|ventas|Nota de crédito
ana cerámica bajo el precio|ventas|Bajo el precio real,Vendedor: Ana Torres Ruiz,Producto: ceramica
compras de jorge que no se compensan|ventas|Con sobreprecio sin compensar,Vendedor: Jorge Salas Vega
a cuánto se vendió este producto|precios|Producto: ${linea.descripcion}
xilofono|nada|
cómo corrijo un precio|tarea|`.split('\n').map((l) => l.split('|'));

for (const [texto, tipo, criterios] of PREGUNTAS) {
  test(`pregunta: ${texto}`, () => {
    const r = preguntar(texto);
    assert.equal(r.tipo, tipo);
    const [dicho, esperado] = [r.criterios.join(), criterios];
    if (/blancos/.test(texto)) assert.match(dicho, /porcelanatos.*blancos/); else assert.equal(dicho, esperado);
  });
}

test('las ventas halladas cumplen lo que se pidió', () => {
  assert.ok(halladas(preguntar('luis bajo el precio real')).every((l) => l.sobreprecio < 0 && /LUIS/.test(l.nombreVendedor)));
  assert.ok(preguntar('compras que no se compensan').compras.every((c) => c.falta > 0));
  assert.ok(preguntar('otras compras de este vendedor').compras.every((c) => c.clave !== compraDe(linea)));
  const [primera, segunda] = preguntar('bajo el precio real').compras;
  assert.ok(primera.resultado <= segunda.resultado, 'primero la que más falta compensar');
});

test('sin una venta abierta, «por qué» no inventa de cuál se habla', () => {
  assert.notEqual(preguntar('por qué se descuenta', null).tipo, 'compra');
  assert.equal(preguntar('').tipo, 'vacio');
});

test('si nada cumple todo, dice qué condición quitar', () => {
  const r = preguntar('devoluciones de ana a precio cero');
  assert.equal(r.tipo, 'nada');
  assert.ok(r.alternativas.length && r.alternativas.every((a) => a.compras > 0));
});

test('lo que no reconoce se avisa y no impide responder con lo demás', () => {
  const r = preguntar('ana xilofono');
  assert.deepEqual(r.desconocidas, ['xilofono']);
  assert.ok(r.compras.length);
});

test('el resumen de un producto dice qué cubre la diferencia', () => {
  const cubierta = calculo.lineas.find((l) => l.sobreprecio < 0 && l.tipoDoc !== 'NC' && !l.provis && compraCompleta(calculo.lineas, l).compensacion === 'completa');
  const sola = calculo.lineas.find((l) => l.sobreprecio < 0 && l.tipoDoc !== 'NC' && !l.provis && compraCompleta(calculo.lineas, l).compensacion === 'ninguna');
  assert.match(resumenDeVenta(cubierta, compraCompleta(calculo.lineas, cubierta)), /por debajo del precio real.*Lo cubren? /);
  assert.match(resumenDeVenta(sola, compraCompleta(calculo.lineas, sola)), /Ningún otro producto de la compra lo cubre/);
});
