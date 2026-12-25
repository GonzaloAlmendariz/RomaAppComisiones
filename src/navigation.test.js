import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarModulos, MODULOS, moduloDeRuta, pantallaDe, pestanasDe, rutaDe, SECCIONES } from './navigation.js';

test('cada módulo pertenece a una sección o a un módulo padre, y tiene ruta única', () => {
  const secciones = new Set(SECCIONES.map((s) => s.id));
  const ids = new Set(MODULOS.map((m) => m.id));
  assert.ok(MODULOS.every((m) => (m.seccion ? secciones.has(m.seccion) : ids.has(m.padre))));
  assert.ok(MODULOS.filter((m) => m.padre).every((m) => m.ruta.startsWith(MODULOS.find((x) => x.id === m.padre).ruta)));
  assert.equal(new Set(MODULOS.map((m) => m.ruta)).size, MODULOS.length);
});

test('moduloDeRuta reconoce subrutas y redirecciones', () => {
  assert.equal(moduloDeRuta('/vendedores/01').id, 'vendedores');
  assert.equal(moduloDeRuta('/').id, 'inicio');
  assert.equal(moduloDeRuta('/dashboard').id, 'resumen');
  assert.equal(moduloDeRuta('/alertas').id, 'revisar');
  assert.equal(moduloDeRuta('/nada'), null);
});

test('pantallaDe trata el detalle de los vendedores como una sola pantalla', () => {
  assert.equal(pantallaDe('/vendedores/01'), pantallaDe('/vendedores/02'));
  assert.notEqual(pantallaDe('/vendedores'), pantallaDe('/vendedores/01'));
  assert.equal(pantallaDe('/configuracion/vendedores'), '/configuracion/vendedores');
});

test('rutaDe conserva el periodo y omite parámetros vacíos', () => {
  assert.equal(rutaDe('vendedores', { codigo: '01', periodo: '2026-01' }), '/vendedores/01?periodo=2026-01');
  assert.equal(rutaDe('revisar', { periodo: '2026-01', obs: '' }), '/revisar?periodo=2026-01');
  assert.equal(rutaDe('productos', { codigo: '91', periodo: '2026-01', nuevo: '1' }), '/productos?periodo=2026-01&codigo=91&nuevo=1');
  assert.throws(() => rutaDe('nada'));
});

test('buscarModulos ignora tildes y usa alias', () => {
  assert.deepEqual(buscarModulos('retencion').map((m) => m.id), ['reglas']);
  assert.ok(buscarModulos('excel').some((m) => m.id === 'carga'));
});

test('Configuración agrupa vendedores, locales, reglas, datos y perfil como pestañas', () => {
  assert.deepEqual(pestanasDe('configuracion').map((m) => m.id), ['equipo', 'locales', 'reglas', 'datos', 'perfil']);
  assert.equal(moduloDeRuta('/configuracion/productos').id, 'productos');
  assert.equal(moduloDeRuta('/productos').id, 'productos');
  assert.equal(moduloDeRuta('/configuracion').id, 'equipo');
  assert.equal(rutaDe('productos', { periodo: '2026-09', filtro: 'sin-precio' }), '/productos?periodo=2026-09&filtro=sin-precio');
});
