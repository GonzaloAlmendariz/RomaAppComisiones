import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from '../domain/calculo.js';
import { datosDemo } from '../domain/demo.js';
import { MODULOS } from '../navigation.js';
import { contextoTutorial, GRUPOS_TUTORIAL, pasosDe, tareaSiguiente, TAREAS_TUTORIAL } from './tutorial.js';

const datos = datosDemo();
const contexto = (periodo, extra = {}) => contextoTutorial({ datos: { ...datos, ...extra }, periodo, calculo: calcularPeriodo(datos, periodo) });
const enCurso = contexto(datos.periodos.at(-1));

test('cada tarea tiene grupo, pasos y pantallas que existen', () => {
  const grupos = new Set(GRUPOS_TUTORIAL.map((g) => g.id));
  const modulos = new Set(MODULOS.map((m) => m.id));
  assert.equal(new Set(TAREAS_TUTORIAL.map((t) => t.id)).size, TAREAS_TUTORIAL.length);
  for (const t of TAREAS_TUTORIAL) {
    assert.ok(grupos.has(t.grupo), t.id);
    assert.ok(t.pasos.every((p) => modulos.has(p.modulo) && p.en && p.titulo && p.texto), t.id);
    for (const c of [enCurso, { ...enCurso, demo: false }]) assert.ok(pasosDe(t, c).length > 0, t.id);
  }
});

test('con los datos de demostración se puede ver todas las tareas', () => {
  assert.deepEqual(TAREAS_TUTORIAL.filter((t) => t.requiere?.(enCurso)).map((t) => t.id), []);
});

test('en un periodo cerrado, las tareas que cambian datos dicen por qué no se pueden ver', () => {
  const cerrado = contexto(datos.periodos.find((p) => p.estado === 'cerrado'));
  const motivo = (id) => TAREAS_TUTORIAL.find((t) => t.id === id).requiere(cerrado);
  assert.match(motivo('cargar-ventas'), /cerrado/);
  assert.equal(motivo('exportar-reportes'), null);
});

test('la tarea siguiente sigue el orden, omite las aprendidas y vuelve a las anteriores', () => {
  const ids = TAREAS_TUTORIAL.map((t) => t.id);
  assert.equal(tareaSiguiente([], enCurso).id, ids[0]);
  assert.equal(tareaSiguiente([ids[0], ids[1]], enCurso, ids[0]).id, ids[2]);
  assert.equal(tareaSiguiente([ids.at(-1)], enCurso, ids.at(-1)).id, ids[0]);
  assert.equal(tareaSiguiente(ids, enCurso), null);
});
