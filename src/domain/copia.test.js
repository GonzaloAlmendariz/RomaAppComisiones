import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirCopia, bytesDeCopia, crearCopia, leerCopia, resumenDatos } from './copia.js';
import { calcularPeriodo } from './calculo.js';
import { separar, unir } from '../store/almacen.js';
import * as m from '../store/mutators.js';
import { datosDemo } from './demo.js';

test('una copia se vuelve a abrir idéntica', () => {
  const datos = datosDemo();
  const r = leerCopia(crearCopia(datos, '2026-09-10T10:00:00Z'));
  assert.equal(r.creada, '2026-09-10T10:00:00Z');
  assert.deepEqual(r.datos, JSON.parse(JSON.stringify(datos)));
  assert.deepEqual(resumenDatos(r.datos), resumenDatos(datos));
});

test('abre igual una copia comprimida y una anterior sin comprimir', async () => {
  const datos = datosDemo();
  const trozos = [];
  for await (const t of bytesDeCopia(datos)) trozos.push(t);
  const comprimida = new Blob(trozos);
  const texto = crearCopia(datos);
  assert.ok(comprimida.size < texto.length / 4);
  const esperado = JSON.parse(JSON.stringify(datos));
  assert.deepEqual((await abrirCopia(comprimida)).datos, esperado);
  assert.deepEqual((await abrirCopia(new Blob([texto]))).datos, esperado);
  assert.match((await abrirCopia(comprimida.slice(0, -100))).error, /dañada/);
  const bytes = new Uint8Array(await comprimida.arrayBuffer());
  bytes[bytes.length >> 1] ^= 1; // un solo dato alterado
  assert.match((await abrirCopia(new Blob([bytes]))).error, /dañada/);
  assert.match((await abrirCopia(new Blob(['hola']))).error, /no es una copia/);
});

test('rechaza archivos ajenos, dañados o de una versión posterior', () => {
  assert.match(leerCopia('hola').error, /no es una copia/);
  assert.match(leerCopia('{"a":1}').error, /no es una copia/);
  assert.match(leerCopia('null').error, /no es una copia/);
  const c = JSON.parse(crearCopia(datosDemo()));
  assert.match(leerCopia(JSON.stringify({ ...c, version: 99 })).error, /más reciente/);
  c.datos.periodos[0].lineas[0].cantidad = 'x';
  assert.match(leerCopia(JSON.stringify(c)).error, /dañada/);
});

test('rechaza una copia que se puede leer pero no calcular', () => {
  const texto = crearCopia(datosDemo());
  const danos = {
    'vendedor vacío': (d) => { d.vendedores[0] = null; },
    'vendedor sin código': (d) => { delete d.vendedores[0].codigo; },
    'lista de precios': (d) => { d.periodos[1].productos = {}; },
    'producto vacío': (d) => { d.periodos[1].productos[0] = null; },
    'total sin número': (d) => { d.periodos[1].lineas[0].total = 'abc'; },
    'total ausente': (d) => { delete d.periodos[1].lineas[0].total; },
    'concepto vacío': (d) => { d.periodos[1].config.conceptos[0] = null; },
    'monto con texto': (d) => { d.periodos[1].montos['02'].CELULAR = 'x'; },
    'periodo repetido': (d) => { d.periodos[0].id = d.periodos[1].id; },
  };
  for (const [nombre, danar] of Object.entries(danos)) {
    const c = JSON.parse(texto);
    danar(c.datos);
    assert.match(leerCopia(JSON.stringify(c)).error ?? '', /dañada/, nombre);
  }
});

test('la copia trae cada cosa que hace la encargada, también al pasar por el almacén', () => {
  const inicial = { ...datosDemo('2026-09'), demo: false };
  const p = '2026-09';
  const [a, b, c, d] = inicial.periodos.find((x) => x.id === p).lineas;
  const revisado = m.todos(
    m.consultarLinea(p, a.id, { a: 'Logística', pregunta: '¿Qué precio regía?', persona: 'Marta', fecha: '2026-09-10T10:00:00Z' }),
    m.registrar({ accion: 'consultar-linea', linea: a.id, nota: '¿Qué precio regía?' }),
    m.responderConsulta(p, a.id, 'El de la lista 53'),
    m.corregirLinea(p, b.id, { precioReal: 4100, comision1: 120, comision2: null }, { motivo: 'Precio autorizado', autorizadoPor: 'Finanzas' }),
    m.excluirLinea(p, c.id),
    m.marcarRevisada(p, d.id),
    ...inicial.periodos.find((x) => x.id === p).lineas.map((l) => m.marcarRevisada(p, l.id)),
    m.confirmarReglas(p),
    m.fijarCuotas(p, a.codigoVendedor, [100000, 200000]),
    m.fijarMonto(p, a.codigoVendedor, 'CELULAR', 4200),
    m.fijarAjusteCuota(p, a.codigoVendedor, { dias: 20, motivoDias: 'Vacaciones' }),
    m.guardarReglas(p, { recargos: [{ formaPago: 'TARJETA', nombre: 'tarjeta', porcentaje: 5 }], retencion: 8 }),
    m.cambiarEstadoPeriodo(p, 'en-visto-bueno'),
  )(inicial);
  const respuestas = calcularPeriodo(revisado, revisado.periodos.find((x) => x.id === p)).liquidaciones
    .map((l) => m.registrarVistoBueno(p, l.codigoVendedor, { estado: 'sin-respuesta', nota: 'Está de vacaciones', fecha: '2026-09-23', persona: 'Marta', total: l.totalAPagar }));
  const datos = m.todos(...respuestas,
    m.cerrarPeriodo(p, { fecha: '2026-10-25T10:00:00Z', persona: 'Marta' }),
  )(revisado);
  const cerrado = datos.periodos.find((x) => x.id === p);
  assert.equal(cerrado.estado, 'cerrado');
  assert.ok(cerrado.cierre.resultado && cerrado.vistosBuenos[a.codigoVendedor].nota && cerrado.ajustesCuota[a.codigoVendedor].motivoDias);
  assert.equal(cerrado.lineas.find((l) => l.id === a.id).consulta.respuesta, 'El de la lista 53');
  const esperado = JSON.parse(JSON.stringify(datos));
  const { general, periodos } = separar(datos);
  assert.deepEqual(leerCopia(crearCopia(unir(general, periodos.values()))).datos, esperado);
});

test('los borradores y el perfil van en la copia, y uno mal escrito no impide abrirla', () => {
  const datos = datosDemo();
  const clave = JSON.stringify(['propio', 'pregunta', '2026-09', 'v1']);
  const extras = { borradores: { [clave]: { valor: { pregunta: 'x' }, fecha: '2026-09-10' } }, perfil: { nombre: 'Marta', cargo: 'responsable' } };
  const r = leerCopia(crearCopia(datos, '2026-09-10T10:00:00Z', extras));
  assert.deepEqual([r.borradores, r.perfil], [extras.borradores, extras.perfil]);
  const danada = leerCopia(crearCopia(datos, undefined, { borradores: { roto: 1, [clave]: null }, perfil: 'Marta' }));
  assert.ok(danada.datos);
  assert.deepEqual([danada.borradores, danada.perfil], [{}, null]);
  const anterior = leerCopia(crearCopia(datos));
  assert.deepEqual([anterior.borradores, anterior.perfil], [{}, null]);
});

test('al restaurar queda el historial de la copia con la restauración al final', () => {
  const r = leerCopia(crearCopia(datosDemo(), '2026-09-10T10:00:00Z'));
  const { historial } = m.restaurarCopia(r, 'Marta')();
  assert.equal(historial.length, (r.datos.historial ?? []).length + 1);
  assert.deepEqual([historial.at(-1).accion, historial.at(-1).copia, historial.at(-1).persona], ['restaurar-copia', '2026-09-10T10:00:00Z', 'Marta']);
});
