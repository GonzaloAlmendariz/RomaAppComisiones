import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirCopia, bytesDeCopia, crearCopia, leerCopia, resumenDatos } from './copia.js';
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
