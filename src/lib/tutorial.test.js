import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datosPractica } from '../domain/practica.js';
import { MODULOS } from '../navigation.js';
import { cerrarPeriodo } from '../store/mutators.js';
import { GRUPOS_TUTORIAL, prepararTarea, tareaSiguiente, TAREAS_TUTORIAL } from './tutorial.js';

const mes = datosPractica();
const actual = mes.periodos.at(-1).id;
const tarea = (id) => TAREAS_TUTORIAL.find((t) => t.id === id);

test('cada tarea tiene grupo, pasos y pantallas que existen', () => {
  const grupos = new Set(GRUPOS_TUTORIAL.map((g) => g.id));
  const modulos = new Set(MODULOS.map((m) => m.id));
  assert.equal(new Set(TAREAS_TUTORIAL.map((t) => t.id)).size, TAREAS_TUTORIAL.length);
  for (const t of TAREAS_TUTORIAL) {
    assert.ok(grupos.has(t.grupo), t.id);
    assert.ok(t.pasos.length && t.pasos.every((p) => modulos.has(p.modulo) && p.en && p.titulo && p.texto), t.id);
  }
});

test('todas las tareas se pueden hacer: si el mes no sirve, el nuevo sí', () => {
  for (const t of TAREAS_TUTORIAL) {
    const { c, nuevos } = prepararTarea(t, mes, actual);
    assert.ok(!t.sirve || t.sirve(c), t.id);
    assert.equal(Boolean(nuevos), ['visto-bueno', 'cerrar-periodo'].includes(t.id), t.id);
  }
});

test('desde un periodo cerrado se usa el que está abierto, sin perder lo practicado', () => {
  const { c, nuevos } = prepararTarea(tarea('revisar-venta'), mes, mes.periodos[0].id);
  assert.equal(c.periodo, actual);
  assert.equal(nuevos, null);
});

test('después de cerrar el mes de práctica, se prepara otro para seguir', () => {
  const cerrado = cerrarPeriodo(actual, { fecha: '2026-09-22T00:00:00Z' })(datosPractica('respondido'));
  assert.equal(cerrado.periodos.at(-1).estado, 'cerrado');
  assert.ok(prepararTarea(tarea('revisar-venta'), cerrado, actual).nuevos);
  assert.equal(prepararTarea(tarea('abrir-periodo'), cerrado, actual).nuevos, null);
});

test('la tarea siguiente sigue el orden, omite las aprendidas y vuelve a las anteriores', () => {
  const ids = TAREAS_TUTORIAL.map((t) => t.id);
  assert.equal(tareaSiguiente([]).id, ids[0]);
  assert.equal(tareaSiguiente([ids[0], ids[1]], ids[0]).id, ids[2]);
  assert.equal(tareaSiguiente([ids.at(-1)], ids.at(-1)).id, ids[0]);
  assert.equal(tareaSiguiente(ids), null);
});
