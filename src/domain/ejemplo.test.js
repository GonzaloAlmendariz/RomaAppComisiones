import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUSENTES, compararCarga, esExcelDeComisiones, leerHojasSieerp, tratoSugerido } from './carga.js';
import { desplazarPeriodo, periodoDeFecha } from './periodo.js';
import { datosPractica } from './practica.js';
import { hojasDeEjemplo } from './ejemplo.js';

test('el archivo de ejemplo se lee como uno de SIEERP y trae ventas nuevas, una con cambios y otras ya cargadas', () => {
  const datos = datosPractica();
  const periodo = datos.periodos.at(-1);
  const { lineas, errores } = leerHojasSieerp(hojasDeEjemplo(periodo));
  assert.deepEqual(errores, []);
  const c = compararCarga(datos, periodo, lineas);
  assert.equal(c.nuevas.length, 4);
  assert.deepEqual(c.cambiadas.map((x) => x.campos), [['precioVenta', 'total']]);
  assert.ok(c.iguales > 0);
  assert.equal(c.ausentes.length, 0);
  assert.equal(c.vendedoresNuevos.length, 0);
});

test('el segundo archivo de ejemplo trae ventas del periodo siguiente y le falta una ya cargada', () => {
  const datos = datosPractica();
  const periodo = datos.periodos.at(-1);
  const { lineas, errores } = leerHojasSieerp(hojasDeEjemplo(periodo, '2'));
  assert.deepEqual(errores, []);
  const c = compararCarga(datos, periodo, lineas);
  assert.equal(c.nuevas.length, 2);
  assert.equal(c.ausentes.length, 1);
  assert.equal(tratoSugerido(c), AUSENTES.REVISAR);
  assert.deepEqual([...new Set(c.otrasFechas.map((l) => periodoDeFecha(l.fecha).id))], [desplazarPeriodo(periodo.id, 1)]);
});

test('el Excel de comisiones de ejemplo trae dos ventas nuevas con la marca PR', () => {
  const datos = datosPractica();
  const periodo = datos.periodos.at(-1);
  const leido = leerHojasSieerp(hojasDeEjemplo(periodo, '3'));
  assert.deepEqual(leido.errores, []);
  assert.equal(esExcelDeComisiones(leido), true);
  assert.equal(compararCarga(datos, periodo, leido.lineas).conMarca.length, 2);
});

test('un periodo sin ventas no tiene archivo de ejemplo', () => {
  assert.equal(hojasDeEjemplo({ lineas: [] }), null);
});
