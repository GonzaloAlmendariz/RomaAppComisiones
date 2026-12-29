import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from '../domain/calculo.js';
import { compraCompleta, porCompra } from '../domain/compras.js';
import { datosDemo } from '../domain/demo.js';
import { ajustarDescuento, consultarLinea, corregirLinea, excluirLinea, marcarProvis } from '../store/mutators.js';
import { preguntarPorCompra, preguntasDeLaCompra } from './preguntasCompra.js';
import { montoEscrito } from './supuestosCompra.js';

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
explícame esta compra|porque
resumen|porque
cómo quedó la compra|porque
está bien esta compra|estado
puedo aprobarla|estado
está correcta|estado
hay algún problema|estado
hay algo raro|estado
¿por qué se descuenta?|compensa
por qué le descuentan al vendedor|compensa
cuánto se le descuenta|compensa
qué producto cubre la diferencia|compensa
cuánto falta por compensar|compensa
la compra se compensa|compensa
quién cubre la diferencia|compensa
un producto compensa al otro|compensa
los demás productos alcanzan para cubrir|compensa
cuánto sobra|sobra
quién se queda con lo que sobra|sobra
el sobrante se le paga al vendedor|sobra
qué pasa con el sobrante|sobra
lo que sobra sirve para otra compra|sobra
qué se vendió por debajo del precio real|bajo
qué se vendió barato|bajo
en qué se perdió|bajo
qué producto está en contra|bajo
se vendió a menos precio|bajo
hay algo por encima|encima
qué se vendió más caro|encima
qué producto deja a favor|encima
cuánto es el sobreprecio|sobreprecio
cómo se calculó el sobreprecio|sobreprecio
cuál es la diferencia de precio|sobreprecio
cuál es el que más baja|mayor
qué producto pierde más|mayor
cuál tiene más sobreprecio|mayor
cuál es el producto más caro|mayor
cuál dejó más comisión|mayor
de dónde sale el precio real|precio-real
falta el precio real|precio-real
cuál es el precio mínimo|precio-real
cuál es el precio de lista|precio-real
cuál es el precio público|precio-real
a cuánto debió venderse|precio-real
a cuánto se debía vender|precio-real
cuál es el p1|precio-real
con qué precio se compara|precio-real
por qué ese precio real|precio-real
qué lista se usó|lista
qué lista rige el precio|lista
de qué lista es|lista
desde cuándo rige ese precio|lista
qué comunicado se aplicó|lista
cambió el precio ese día|lista
el precio subió|lista
está vigente la lista|lista
cuánto descuento se le hizo al cliente|rebaja
qué porcentaje de descuento tuvo|rebaja
le hicieron rebaja|rebaja
cuánto más barato que el precio público|rebaja
a cuánto se vendió en otras ventas|otros-precios
otros vendedores a cuánto lo venden|otros-precios
normalmente a cuánto se vende|otros-precios
cuál es el promedio|otros-precios
siempre se vende a ese precio|otros-precios
ese precio es normal|otros-precios
es la primera vez que se vende tan bajo|otros-precios
a qué precio se vendió|precio-venta
a cuánto se vendió|precio-venta
cuál es el precio de venta|precio-venta
a cuánto lo vendió|precio-venta
cuánto cuesta por unidad|precio-venta
necesita aprobación de gerencia|autorizacion
quién lo autorizó|autorizacion
gerencia lo aprobó|autorizacion
está autorizado|autorizacion
está bajo el mínimo|autorizacion
con permiso de quién|autorizacion
por qué sube con tarjeta|recargo
cuánto es el recargo|recargo
pagó con tarjeta|recargo
tiene recargo|recargo
por qué la comisión es cero|comision
cómo se calculó la comisión|comision
cuánta comisión lleva|comision
qué comisión le toca|comision
por qué no tiene comisión|comision
por qué no comisiona|comision
es comisión 1 o comisión 2|comision
por qué le pagan la c1|comision
cuánto es por unidad de comisión|comision
llegó a la cuota|cuota
cuánto le falta para la cuota|cuota
qué nivel tiene|cuota
cuál es su cuota|cuota
cuánto ha vendido en el mes|cuota
esta venta suma a la cuota|cuota
cuánto recibe el vendedor|pago
cuánto gana|pago
cuánto le toca a luis|pago
cuánto le pagan|pago
cuánto cobra por esta venta|pago
cuánto se lleva|pago
cuánto se le retiene|retencion
qué es la retención|que-es
por qué le quitan la mitad|retencion
cuándo se devuelve la retención|retencion
el descuento es antes o después de la retención|retencion
gana o pierde el vendedor|pago
por qué recibe tan poco|pago
por qué sale negativo el pago|pago
qué falta revisar|pendiente
qué hago con esta venta|pendiente
por qué está en amarillo|pendiente
qué me recomiendas|pendiente
qué falta resolver|pendiente
ya la revisé|pendiente
cuántos productos faltan|pendiente
qué significa por resolver|que-es
tiene observaciones|pendiente
por qué tengo que revisarla|pendiente
se decidió algo parecido antes|decidido
qué hice la vez pasada|decidido
cómo lo resolví antes|decidido
qué cambios se hicieron|cambios
quién lo corrigió|cambios
qué se modificó|cambios
cuál fue el motivo del cambio|cambios
hay ajustes|cambios
cuándo se revisó|cambios
qué comentario dejé|consulta
qué pregunté|consulta
está en consulta|consulta
ya respondieron|consulta
qué pasa si la excluyo|excluir
y si no la cuento|excluir
qué pasa si la quito|excluir
qué pasa si no descuento|si-no-descuento
y si no se le descuenta|si-no-descuento
qué pasa si la empresa lo asume|si-no-descuento
qué pasa si es provis|si-provis
y si la marco provis|si-provis
qué pasa si llega a la cuota|si-cuota
cuánto ganaría si llegara a la cuota|si-cuota
cuánto sería con la comisión 2|si-cuota
qué pasa si el precio real es 100|si-precio
y si el precio real fuera 120,50|si-precio
qué pasa si se vendía al precio real|si-precio-justo
cuánto ganaría si vendía al precio real|si-precio-justo
qué pasa si la uno con otra compra|otras-compras
regalaron algo|obsequio
es provis|obsequio
por qué está en cero|obsequio
fue gratis|obsequio
el regalo se cubre|obsequio
hay algún obsequio|obsequio
es un paquete|paquete
es parte de un combo|paquete
está completo el paquete|paquete
es promoción|promocion
tiene promoción|promocion
estaba en oferta|promocion
cuánto suma cada boleta|boletas
cuántas boletas son|boletas
qué documentos tiene|boletas
qué hay en cada factura|boletas
cuál es el número de la boleta|boletas
por qué hay dos boletas|juntas
por qué están juntas|juntas
por qué se unieron|juntas
están unidas a mano|juntas
hubo devolución|devolucion
devolvió algo|devolucion
qué producto devolvió|devolucion
tiene nota de crédito|devolucion
a qué venta corresponde la nota de crédito|devolucion
está anulada|anulada
el documento está anulado|anulada
por qué está excluida|anulada
por qué no cuenta|anulada
otro vendedor vendió en la misma boleta|otros-vendedores
hay otro vendedor en la boleta|otros-vendedores
la venta es compartida|otros-vendedores
tiene otra compra este cliente|otras-compras
con cuál se puede unir|otras-compras
ha comprado antes|otras-compras
qué más compró este cliente|otras-compras
compró otro día|otras-compras
es cliente frecuente|otras-compras
cuántas veces vino|otras-compras
cuánto ha comprado en total el cliente|otras-compras
quién es el cliente|datos
cuál es el cliente|datos
cómo se llama el cliente|datos
cómo se pagó|datos
fue al contado|datos
quién la vendió|datos
quién es el vendedor|datos
qué día fue|datos
de qué fecha es|datos
cuándo se vendió|datos
en qué tienda fue|datos
de qué local es|datos
cuál es el código|datos
de qué marca es|datos
cuánto compró|total
cuál es el total|total
qué compró|total
qué productos llevó|total
cuántos metros llevó|total
qué cantidad se vendió|total
cuántos productos son|total
cuánto pagó el cliente|total
cuánto gastó el cliente|total
qué es el precio real|que-es
qué es sobreprecio|que-es
qué significa sobreprecio|que-es
qué es provis|que-es
qué es compensar|que-es
qué significa excluir|que-es
qué es un obsequio|que-es
qué quiere decir en consulta|que-es
qué es una nota de crédito|que-es
qué es la comisión 1|que-es
qué es p1|que-es
qué es la cuota|que-es
cuál es el teléfono del cliente|sin-dato
cuál es el dni del cliente|datos
dónde vive|sin-dato
a qué hora fue|sin-dato
cuánto ganó la empresa|sin-dato
cuál es el costo|sin-dato
qué margen deja|sin-dato
hay stock|sin-dato
ya se entregó|sin-dato
xq le descontaron 5 soles|compensa
xq no gana nada luis|pago
cual es su comision|comision
cuanto de comicion es|comision
la retencoin cuanto es|retencion
cuanto le retienen a luis|retencion
le falta mucho para su cuota|cuota
ya llego al nivel 2|cuota
va a llegar a la meta|cuota
quien dio permiso para vender tan bajo|autorizacion
se necesita aprobacion|autorizacion
esto lo aprobo gerencia|autorizacion
el precio esta bien|precio-real
de que comunicado sale el precio|lista
con que lista se calculo|lista
esa lista estaba vigente ese dia|lista
subio el precio despues|lista
de cuanto fue el descuento al cliente|rebaja
le dieron descuento|rebaja
otros lo venden mas caro|otros-precios
a como lo venden los demas|otros-precios
cuanto cobro por el tanque|precio-venta
a cuanto dio la porcelanato|precio-venta
cuanto suma el sobreprecio|sobreprecio
de donde sale el sobreprecio|sobreprecio
cual fue la diferencia de precios|sobreprecio
cual es el sp|sobreprecio
con que se compensa el tanque|compensa
se cubre con la porcelanato|compensa
alcanza para cubrir|compensa
queda algo a favor|encima
para quien es lo que sobro|sobra
me falta algo por ver|pendiente
que tengo que hacer aca|pendiente
esta revisado|pendiente
que significa el color amarillo|pendiente
quien hizo el ultimo cambio|cambios
alguien toco esta venta|cambios
hubo alguna correccion|cambios
que contesto gerencia|consulta
hay alguna consulta pendiente|consulta
si lo saco cuanto pierde|excluir
que pasa si anulo esta venta|excluir
si no le cobro la diferencia que pasa|si-no-descuento
y si la empresa asume la perdida|si-no-descuento
si llegara al nivel 2 cuanto seria|si-cuota
si el precio real fuera de 90 soles|si-precio
que pasaria si el cliente devuelve el tanque|si-devuelve
le regalaron algo al cliente|obsequio
que se llevo gratis|obsequio
por que es cero el precio|obsequio
viene en combo|paquete
es de la promo|promocion
cuantas facturas hizo|boletas
en que boleta esta la porcelanato|boletas
por que salen dos facturas|juntas
por que esta junto con la otra boleta|juntas
el cliente devolvio|devolucion
hay nota de credito|devolucion
por que no suma este producto|anulada
esta venta la hizo otro vendedor tambien|otros-vendedores
el cliente volvio a comprar|otras-compras
hizo otra compra ese mes|otras-compras
la puedo juntar con otra|otras-compras
nombre del cliente|datos
con que pago|datos
pago en efectivo|datos
en que local fue|datos
quien atendio|datos
que se llevo|total
cuanto fue en total|total
cuantas unidades|total
cuanto pago el cliente en total|total
que quiere decir precio minimo|que-es
que es c2|que-es
que significa compensa|que-es
cual es su numero de telefono|sin-dato
cuanto nos costo|sin-dato
ya lo entregaron|sin-dato
cual gano mas comision|mayor
cual es el que mas resta|mayor
esta todo ok|estado
todo esta correcto|estado
hay algun error|estado
explicame|porque
que ha pasado con esta venta|porque
no entiendo esta compra|porque
por que me sale en rojo el porcelanato|bajo
no cuadra el sobreprecio|sobreprecio
cuanto deberia ser el precio del tanque|precio-real
hasta cuanto podia bajar el precio|precio-real
la fragua en cuanto esta en la lista|precio-real
cuanto menos se cobro|bajo
quien paga la diferencia|compensa
con el tanque se tapa la perdida|compensa
le van a descontar a luis|compensa
cuanto le quito de su pago|compensa
de cuanto es su comision por el tanque|comision
por que solo paga comision 1|comision
le corresponde comision|comision
cuanto le doy al vendedor|pago
cual es el pago final|pago
cuanto va vendiendo este mes|cuota
esta cerca de la cuota|cuota
que precio tenia antes|lista
es el precio nuevo o el antiguo|lista
hay otro cliente que lo compro mas barato|otros-precios
esto es una devolucion|devolucion
la boleta esta anulada|anulada
que documento es|boletas
dame los datos de la compra|datos
cuando fue la compra|datos
es factura o boleta|boletas
cuantas cajas llevo|total
ya acepte esta compra|pendiente
la dejo asi|pendiente
esta venta tiene comentarios|consulta
quien puso ese precio real|cambios
se puede perdonar el descuento|si-no-descuento
si vendia el porcelanato a 90 que pasaba|si-precio
y si no fuera provis|si-provis
el pegamento fue regalo|obsequio
que hay de raro aqui|estado
que producto me hace perder|mayor
el mas vendido|mayor
quiero ver el detalle|porque
en resumen que hago|pendiente`.split('\n').map((l) => l.split('|'));

for (const [texto, tema] of PREGUNTAS) test(`pregunta de una compra: ${texto}`, () => assert.equal(preguntar(texto).tema, tema));

test('ninguna pregunta sugerida queda sin respuesta, en ninguna compra', () => {
  for (const c of compras) {
    for (const t of preguntasDeLaCompra(contexto(c.primera))) {
      const r = preguntar(t, c.primera);
      assert.equal(r.tipo, 'respuesta', `${t} en ${c.clave}`);
      const x = r.respuesta;
      assert.ok(x.texto || x.filas?.length || x.cifras?.length || x.comparacion?.length || x.compras?.length || x.veredicto || x.pago || x.efecto || x.antecedentes, `sin contenido: ${t}`);
      assert.doesNotMatch(JSON.stringify(x.filas ?? []), /undefined|NaN/);
    }
  }
});

// Situaciones que el mes de ejemplo no trae: cada pregunta se responde también con ellas, sin datos a medias.
const conCambio = (cambio) => { const d = cambio(datos); const p = d.periodos.at(-1); const c = calcularPeriodo(d, p); return { datos: d, periodo: p, calculo: c, linea: c.lineas.find((l) => l.id === linea.id) }; };
const deuda = compras.find((c) => c.falta && c.ventas.length > 1);
const SITUACIONES = {
  excluida: conCambio(excluirLinea(periodo.id, linea.id)),
  corregida: conCambio(corregirLinea(periodo.id, linea.id, { precioReal: 9000 }, { motivo: 'Precio pactado', persona: 'Ana', fecha: '2026-09-20' })),
  consultada: conCambio(consultarLinea(periodo.id, linea.id, { a: 'Gerencia', pregunta: '¿Se aprobó?', respuesta: 'Sí', persona: 'Ana', fecha: '2026-09-20' })),
  provis: conCambio(marcarProvis(periodo.id, linea.id)),
  ajustada: { ...conCambio(ajustarDescuento(periodo.id, deuda.clave, { descontar: 0, faltaba: deuda.sinCubrir, motivo: 'Acuerdo', persona: 'Ana', fecha: '2026-09-20' })) },
  devolucion: contexto(calculo.lineas.find((l) => l.tipoDoc === 'NC')),
  'precio cero': contexto(calculo.lineas.find((l) => l.precioVenta === 0)),
  'sin precio real': contexto(calculo.lineas.find((l) => l.precioReal === null && l.precioVenta > 0)),
};
SITUACIONES.ajustada.linea = SITUACIONES.ajustada.calculo.lineas.find((l) => l.id === deuda.primera.id);
for (const [nombre, c] of Object.entries(SITUACIONES)) {
  test(`ninguna pregunta falla ni muestra datos a medias: compra ${nombre}`, () => {
    assert.ok(c.linea);
    for (const [q] of PREGUNTAS) {
      const r = preguntarPorCompra(q, c);
      const { efecto, antecedentes, compras: _, ...x } = r.respuesta ?? {};
      assert.doesNotMatch(JSON.stringify(x), /undefined|NaN|null \w|\[object|[;…«»·—]/, q);
    }
  });
}

test('"qué pasa si" calcula el efecto con las reglas del periodo y no guarda nada', () => {
  const antes = JSON.stringify(datos);
  const fila = (r, n) => r.respuesta.comparacion.find((f) => f.nombre.startsWith(n));
  assert.equal(fila(preguntar(`y si el precio real fuera ${(linea.precioVenta / 100).toFixed(2)}`), 'Sobreprecio').igual, false);
  const conDeuda = deuda.ventas.find((l) => l.sobreprecio < 0);
  assert.match(fila(preguntar('qué pasa si no se descuenta', conDeuda), 'Sin compensar').despues, /^S\/\s0,00$/);
  assert.match(preguntarPorCompra('qué pasa si no se descuenta', { ...contexto(conDeuda), periodo: { ...periodo, estado: 'cerrado' } }).respuesta.texto, /periodo está cerrado/);
  assert.equal(JSON.stringify(datos), antes);
});

test('"qué pasa si" distingue el precio de venta del precio real y si se marca o se quita Provis', () => {
  const comparacion = (q, l) => preguntar(q, l).respuesta.comparacion;
  assert.deepEqual(comparacion('qué pasa si el precio de venta es 90'), comparacion('qué pasa si se vendió a 90'));
  assert.notDeepEqual(comparacion('qué pasa si el precio real de esta venta es 90'), comparacion('qué pasa si se vendió a 90'));
  const provis = calculo.lineas.find((l) => l.provis);
  assert.match(preguntar('qué pasa si es una venta Provis', provis).respuesta.titulo, /^Ya es/);
  assert.match(preguntar('qué pasa si no es Provis', linea).respuesta.titulo, /^No es/);
  assert.ok(comparacion('qué pasa si no fuera Provis', provis));
  assert.ok(comparacion('qué pasa si es Provis', linea));
});

test('una medida no se toma como monto', () => {
  assert.equal(montoEscrito('si el porcelanato 60x60 se vendía a 85,50'), 8550);
  assert.equal(montoEscrito('porcelanato 60x60'), null);
});

test('las erratas y abreviaturas se entienden', () => {
  for (const [q, tema] of [['xq le descuentan', 'compensa'], ['cuanto es la comicion', 'comision'], ['el SP', 'sobreprecio'], ['tiene debolucion', 'devolucion']]) assert.equal(preguntar(q).tema, tema, q);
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
