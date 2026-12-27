import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../store/mutators.js';
import { calcularPeriodo } from './calculo.js';
import { datosDemo } from './demo.js';
import { buscarCambios, cambiosDeLaCompra, completarRegistros, GRUPOS, leerHistorial } from './historial.js';
import { compararEfecto, efectoEnPagos } from './registro.js';

const datos = datosDemo();
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);
// Una venta Provis bajo la cuota mueve el depósito en la tarjeta, no el total: se elige una que no lo sea.
const venta = calculo.lineas.find((l) => l.estado === 'calculada' && l.comision > 0 && !l.provis);

/** Lo mismo que hace mutate al guardar. */
function guardar(antes, fn, vendedor) {
  const p = antes.periodos.find((x) => x.id === periodo.id);
  const calculado = calcularPeriodo(antes, p);
  const nuevos = fn(antes);
  const cambio = compararEfecto(antes, p.id, calculado, () => nuevos);
  return completarRegistros(antes, nuevos, {
    persona: 'Marta', idPeriodo: p.id, efecto: efectoEnPagos(cambio, { vendedor, nombreTotal: 'Total a pagar' }), vendedor: vendedor?.codigo,
    lineasAntes: new Map(calculado.lineas.map((l) => [l.id, l])), lineasAhora: cambio.lineas, vendedores: cambio.vendedores,
  });
}
const valores = (fila) => fila.cambios.map((c) => [c.nombre, c.antes, c.ahora]);

test('una corrección guarda el valor anterior, el nuevo, la persona y el efecto en el pago', () => {
  const d = guardar(datos, m.todos(m.corregirLinea(periodo.id, venta.id, { precioReal: venta.precioReal + 100, comision1: venta.comision1, comision2: venta.comision2 }),
    m.registrar({ accion: 'corregir-linea', linea: venta.id, correccion: {}, motivo: 'Precio autorizado' }, '2026-09-20T10:00:00Z')), { codigo: venta.codigoVendedor, nombre: 'Ana' });
  const [fila] = leerHistorial(d);
  assert.deepEqual(valores(fila), [['Precio real', venta.precioReal, venta.precioReal + 100]]);
  assert.equal(fila.persona, 'Marta');
  assert.equal(fila.periodo, periodo.id);
  assert.deepEqual(fila.notas, ['Motivo: Precio autorizado']);
  assert.deepEqual(fila.destino, { modulo: 'vendedores', codigo: venta.codigoVendedor, periodo: periodo.id, vista: 'lineas', linea: venta.id });
  if (fila.efecto) assert.notEqual(fila.efecto.antes, fila.efecto.despues);
});

test('si el mismo documento figura en dos periodos, el cambio queda en el que se trabajaba', () => {
  const conCopia = { ...datos, periodos: [{ ...datos.periodos[0], lineas: [...datos.periodos[0].lineas, periodo.lineas.find((l) => l.id === venta.id)] }, ...datos.periodos.slice(1)] };
  const d = guardar(conCopia, m.todos(m.excluirLinea(periodo.id, venta.id), m.registrar({ accion: 'excluir-linea', linea: venta.id })));
  assert.equal(d.historial.at(-1).periodo, periodo.id);
  assert.equal(cambiosDeLaCompra(d, { ventas: [venta] }, periodo.id).length, 1);
  assert.equal(cambiosDeLaCompra(d, { ventas: [venta] }, datos.periodos[0].id).length, 0);
});

test('excluir una venta dice cuánto movió el total del vendedor', () => {
  const d = guardar(datos, m.todos(m.excluirLinea(periodo.id, venta.id), m.registrar({ accion: 'excluir-linea', linea: venta.id })), { codigo: venta.codigoVendedor, nombre: 'Ana' });
  const { efecto, cambios, titulo } = leerHistorial(d)[0];
  assert.equal(titulo, 'Venta excluida');
  assert.equal(efecto.de, null);
  assert.ok(efecto.despues !== efecto.antes);
  assert.deepEqual(cambios, []);
});

test('producto, vendedor, descuentos y reglas guardan solo lo que cambió', () => {
  const p = periodo.productos.find((x) => !x.vigencias && x.precioBase);
  let d = guardar(datos, m.todos(m.guardarProducto(periodo.id, { ...p, precioBase: p.precioBase + 50 }, p.codigo), m.registrar({ accion: 'editar-producto', producto: p.codigo })));
  assert.deepEqual(valores(leerHistorial(d)[0]), [['Precio público', p.precioBase, p.precioBase + 50]]);
  // Con el código cambiado se compara con el producto que reemplaza.
  d = guardar(datos, m.todos(m.guardarProducto(periodo.id, { ...p, codigo: 'NUEVO' }, p.codigo), m.registrar({ accion: 'editar-producto', producto: 'NUEVO' })));
  assert.deepEqual(valores(leerHistorial(d)[0]), [['Código', p.codigo, 'NUEVO']]);
  const v = datos.vendedores[0];
  d = guardar(datos, m.todos(m.guardarVendedor({ ...v, estado: 'retirado' }, v.codigo), m.fijarCuotas(periodo.id, v.codigo, [100, 200]), m.registrar({ accion: 'editar-vendedor', vendedor: v.codigo })));
  assert.deepEqual(leerHistorial(d)[0].cambios.map((c) => c.dato), ['estado', 'cuota1', 'cuota2']);
  d = guardar(datos, m.todos(m.fijarMonto(periodo.id, '02', 'CELULAR', 4200), m.registrar({ accion: 'editar-descuentos', vendedor: '02', montos: { ...periodo.montos['02'], CELULAR: 4200, PRESTAMO: 0 } })));
  assert.deepEqual(valores(leerHistorial(d)[0]), [['Descuento por celular', 0, 4200]]);
  d = guardar(datos, m.todos(m.guardarReglas(periodo.id, { recargos: periodo.config.recargos.map((r) => (r.formaPago === 'T' ? { ...r, porcentaje: 6 } : r)), retencion: 40 }), m.registrar({ accion: 'editar-reglas', periodo: periodo.id })));
  assert.deepEqual(valores(leerHistorial(d)[0]), [['Retención', 50, 40], ['Recargo con tarjeta', 5, 6]]);
  assert.equal(leerHistorial(d)[0].efecto.de, 'periodo');
});

test('un cambio de varios vendedores se lee en una fila por vendedor, con su propio total', () => {
  const cambios = [{ vendedor: '02', dato: 'CELULAR', antes: 0, ahora: 100 }, { vendedor: '05', dato: 'cuota1', antes: 8500000, ahora: 8600000 }, { vendedor: '02', dato: 'PRESTAMO', antes: null, ahora: 500 }];
  const d = guardar(datos, m.todos(m.fijarMonto(periodo.id, '02', 'CELULAR', 100), m.fijarMonto(periodo.id, '02', 'PRESTAMO', 500), m.registrar({ accion: 'editar-montos', periodo: periodo.id, cambios })));
  const filas = leerHistorial(d);
  assert.deepEqual(filas.map((f) => [f.vendedor, f.cambios.length]), [['02', 2], ['05', 1]]);
  assert.equal(filas[0].efecto.despues - filas[0].efecto.antes, -600);
  assert.equal(filas[1].efecto, null);
  assert.equal(new Set(filas.map((f) => f.id)).size, 2);
});

test('la respuesta de un vendedor y el cierre dicen el total y llevan a Reportes', () => {
  const d = guardar(datos, m.todos(m.registrarVistoBueno(periodo.id, '02', { estado: 'consulta', nota: 'Falta una venta.', total: 500 }), m.registrar({ accion: 'registrar-visto-bueno', periodo: periodo.id, vendedor: '02', respuesta: 'consulta', total: 500 })));
  const [fila] = leerHistorial(d);
  assert.deepEqual(fila.notas, ['Tiene una consulta.', 'Falta una venta.']);
  assert.deepEqual(valores(fila), [['Total a pagar', null, 500]]);
  assert.equal(fila.vendedor, '02');
  const [cierre] = leerHistorial({ ...datos, historial: [{ fecha: '1', accion: 'cerrar-periodo', periodo: periodo.id, total: 900 }] });
  assert.deepEqual([cierre.titulo, cierre.destino.modulo, cierre.cambios[0].ahora], ['Periodo cerrado', 'reportes', 900]);
});

test('la consulta guarda la pregunta', () => {
  const d = guardar(datos, m.todos(m.consultarLinea(periodo.id, venta.id, { a: 'Vendedor', pregunta: '¿Por qué ese precio?' }), m.registrar({ accion: 'consultar-linea', linea: venta.id })));
  assert.deepEqual(leerHistorial(d)[0].notas, ['Pregunta: ¿Por qué ese precio?']);
});

test('los registros ya guardados no se modifican y una acción sin registro no agrega nada', () => {
  const viejo = { fecha: '2026-09-01T00:00:00Z', accion: 'excluir-linea', linea: venta.id };
  const antes = { ...datos, historial: [viejo] };
  const d = guardar(antes, m.registrar({ accion: 'confirmar-reglas', periodo: periodo.id }));
  assert.equal(d.historial[0], viejo);
  assert.equal(d.historial[1].persona, 'Marta');
  assert.equal(completarRegistros(antes, antes, { persona: 'Marta' }), antes);
});

test('los registros con menos datos se leen con lo que tienen', () => {
  const filas = leerHistorial({ ...datos, historial: [
    { fecha: '2026-09-01T00:00:00Z', accion: 'corregir-linea', linea: venta.id, correccion: { precioReal: 4000, comision1: null } },
    { fecha: '2026-09-02T00:00:00Z', accion: 'excluir-linea', linea: 'no-existe' },
    { fecha: '2026-09-03T00:00:00Z', accion: 'editar-producto', producto: 'no-existe' },
    { fecha: '2026-09-04T00:00:00Z', accion: 'otra-cosa' },
    { fecha: '2026-09-04T00:00:00Z', accion: 'marcar-revisadas', lineas: [venta.id, 'x'] },
    { accion: 'actualizar-reglas', origen: 'cuestionario' },
  ] });
  assert.deepEqual(filas.map((f) => f.titulo), ['Ventas marcadas como revisadas', 'Otro cambio', 'Producto editado', 'Venta excluida', 'Venta corregida', 'Reglas actualizadas con el cuestionario']);
  assert.deepEqual(valores(filas[4]), [['Precio real', null, 4000]]);
  assert.equal(filas[4].periodo, periodo.id);
  assert.equal(filas[3].sobre.nombre, 'Venta que ya no está en los datos');
  assert.equal(filas[2].destino.producto, undefined);
  assert.ok(filas.every((f) => GRUPOS.some((g) => g.id === f.grupo) && f.destino.modulo));
});

test('cada acción que registra la app tiene nombre propio', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const raiz = new URL('..', import.meta.url);
  const texto = readdirSync(raiz, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/\.test\.js$/.test(f)).map((f) => readFileSync(new URL(f.replaceAll('\\', '/'), raiz), 'utf8')).join('\n');
  const acciones = [...texto.matchAll(/(?:accion: |anotar\()([^,})]+)/g)].flatMap(([, x]) => [...x.matchAll(/'([a-z]+(?:-[a-z]+)+)'/g)].map(([, a]) => a));
  assert.ok(acciones.length > 20);
  for (const accion of new Set(acciones)) assert.notEqual(leerHistorial({ ...datos, historial: [{ accion, fecha: '' }] })[0]?.titulo ?? '', 'Otro cambio', accion);
});

test('la búsqueda encuentra por documento, dato cambiado y motivo', () => {
  const filas = leerHistorial({ ...datos, historial: [{ fecha: '1', accion: 'corregir-linea', linea: venta.id, correccion: { precioReal: 1 }, motivo: 'Obsequio' }, { fecha: '2', accion: 'abrir-periodo', periodo: periodo.id }] });
  for (const texto of [venta.numero, 'precio real', 'obsequio', 'corregida']) assert.equal(buscarCambios(filas, texto).length, 1, texto);
  assert.equal(buscarCambios(filas, '').length, 2);
});

test('un precio corregido y uno nuevo desde una fecha quedan con el valor anterior, el nuevo y la fecha', async () => {
  const { cambiarPrecio } = await import('./listasPrecios.js');
  const { sumarDias } = await import('./periodo.js');
  const p = periodo.productos.find((x) => !x.vigencias && x.precioBase && calculo.lineas.some((l) => l.codigoProducto === x.codigo));
  const desde = sumarDias(periodo.desde, 10);
  const conCambio = cambiarPrecio(p, { ...p, precioBase: p.precioBase + 300 }, { desde, nuevo: true, lista: 'Comunicado 99' });
  let d = guardar(datos, m.todos(m.guardarProducto(periodo.id, conCambio, p.codigo), m.registrar({ accion: 'cambiar-precio', producto: p.codigo, desde, lista: 'Comunicado 99' })));
  let fila = leerHistorial(d)[0];
  assert.equal(fila.titulo, 'Precio nuevo desde una fecha');
  assert.equal(fila.sobre.desde, desde);
  assert.deepEqual(valores(fila), [['Precio público', p.precioBase, p.precioBase + 300]]);
  // Las ventas anteriores a la fecha no cambian de precio.
  const antes = new Map(calculo.lineas.map((l) => [l.id, l]));
  const despues = calcularPeriodo(d, d.periodos.find((x) => x.id === periodo.id)).lineas.filter((l) => l.codigoProducto === p.codigo);
  despues.filter((l) => l.fecha < desde).forEach((l) => assert.equal(l.comision, antes.get(l.id).comision));

  const guardado = d.periodos.find((x) => x.id === periodo.id).productos.find((x) => x.codigo === p.codigo);
  const corregido = cambiarPrecio(guardado, { ...guardado, precioBase: p.precioBase + 250 }, { desde });
  d = guardar(d, m.todos(m.guardarProducto(periodo.id, corregido, p.codigo), m.registrar({ accion: 'corregir-precio', producto: p.codigo, desde })));
  fila = leerHistorial(d)[0];
  assert.equal(fila.titulo, 'Precio corregido');
  assert.deepEqual(valores(fila), [['Precio público', p.precioBase + 300, p.precioBase + 250]]);
});

test('el motivo se puede anotar después: queda quién y cuándo, y el anterior se conserva', () => {
  const historial = [{ fecha: '2026-09-02T10:00:00Z', accion: 'separar-compra', linea: 'x' }, { fecha: '2026-09-02T11:00:00Z', accion: 'unir-compras', linea: 'x', motivo: 'Movilidad' }, { fecha: '2026-09-02T12:00:00Z', accion: 'marcar-revisada', linea: 'x' }];
  const datos = { ...datosDemo('2026-09'), historial };
  const [revisada, unir, separar] = leerHistorial(datos);
  assert.deepEqual([separar.ajuste, separar.conMotivo, unir.conMotivo, revisada.ajuste], [true, false, true, false]);
  assert.deepEqual(separar.ventas, ['x']);
  const anotar = (d, texto) => m.anotarMotivoDelCambio(0, { texto, persona: 'Ana', fecha: '2026-09-03T10:00:00Z' })(d);
  const dos = anotar(anotar(datos, 'Era otro cliente'), 'El cliente pidió otra boleta');
  const leida = leerHistorial(dos).at(-1);
  assert.equal(leida.motivo.texto, 'El cliente pidió otra boleta');
  assert.deepEqual(leida.motivo.anteriores.map((a) => a.texto), ['Era otro cliente']);
  assert.equal(leida.conMotivo, true);
  assert.equal(dos.historial[0].accion, 'separar-compra');
  assert.equal(buscarCambios(leerHistorial(dos), 'otra boleta').length, 1);
});
