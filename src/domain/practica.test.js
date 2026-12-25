import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo, ESTADO_LINEA } from './calculo.js';
import { situacionDelCierre } from './cierre.js';
import { leerHistorial } from './historial.js';
import { datosPractica, MOMENTO } from './practica.js';

const abrir = (momento) => {
  const datos = datosPractica(momento);
  const periodo = datos.periodos.at(-1);
  return { datos, periodo, calculo: calcularPeriodo(datos, periodo) };
};

test('el mes de práctica tiene pocas ventas por revisar, con motivos distintos', () => {
  const { datos, calculo } = abrir();
  const pendientes = calculo.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR);
  assert.ok(datos.practica && datos.demo);
  assert.equal(pendientes.length, 10);
  assert.equal(new Set(pendientes.map((l) => l.observaciones[0])).size, 9);
  assert.ok(calculo.lineas.length > 200);
});

test('hay liquidaciones con pago y un vendedor que quedó cerca del nivel 1', () => {
  const { periodo, calculo } = abrir();
  assert.ok(calculo.liquidaciones.filter((l) => l.totalAPagar > 50000).length >= 4);
  const { ventas } = calculo.liquidaciones.find((l) => l.codigoVendedor === '14');
  const [nivel1] = periodo.config.cuotas['14'];
  assert.ok(ventas < nivel1 && ventas > nivel1 * 0.9);
});

test('el mes adelantado está listo para el visto bueno y para el cierre', () => {
  const revisado = abrir(MOMENTO.REVISADO);
  const respondido = abrir(MOMENTO.RESPONDIDO);
  assert.equal(situacionDelCierre(revisado.periodo, revisado.calculo).revisado, true);
  assert.equal(situacionDelCierre(respondido.periodo, respondido.calculo).listo, true);
});

test('el historial empieza con cambios que se entienden', () => {
  const filas = leerHistorial(datosPractica());
  assert.equal(filas.length, 2);
  assert.equal(filas[0].cambios[0].ahora, 20);
});
