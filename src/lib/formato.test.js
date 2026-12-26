import test from 'node:test';
import assert from 'node:assert/strict';
import { textoCuota, nombrePropio, solesCompacto, cantidad, fecha, numero, plural, porcentajeTexto, soles } from './formato.js';

test('soles usa espacio de miles, coma decimal y signo menos real', () => {
  assert.equal(soles(123456), 'S/ 1 234,56');
  assert.equal(soles(-12000), '−S/ 120,00');
  assert.equal(soles(0), 'S/ 0,00');
});

test('numero no muestra «−0»', () => {
  assert.equal(numero(-0.001), '0,00');
});

test('cantidad, porcentaje, fecha y plural', () => {
  assert.equal(cantidad(8.64, 'MTK'), '8,64 m²');
  assert.equal(cantidad(10, 'UND'), '10 und.');
  assert.equal(porcentajeTexto(0.784), '78 %');
  assert.equal(porcentajeTexto(0.9968), '99,7\u00a0%', 'sin llegar a la cuota no se lee 100 %');
  assert.equal(porcentajeTexto(0.99999), '99,9\u00a0%');
  assert.equal(porcentajeTexto(1), '100\u00a0%');
  assert.equal(fecha('2026-08-22', 2026), '22 de agosto');
  assert.equal(fecha('2025-12-22', 2026), '22 de diciembre de 2025');
  assert.equal(plural(1, 'línea', 'líneas'), '1 línea');
  assert.equal(plural(3, 'línea', 'líneas'), '3 líneas');
});

test('solesCompacto para ejes', () => {
  assert.equal(solesCompacto(2500000), 'S/\u00a025 mil');
  assert.equal(solesCompacto(123456789), 'S/\u00a01,2 mill.');
  assert.equal(solesCompacto(-50000), '\u2212S/\u00a0500');
});

test('nombrePropio', () => {
  assert.equal(nombrePropio('ROSA MEDINA DE LA PAZ'), 'Rosa Medina de la Paz');
  assert.equal(nombrePropio('TIENDA DEMO S.A.C.'), 'Tienda Demo S.A.C.');
  assert.equal(nombrePropio('OBRAS DEMO E.I.R.L'), 'Obras Demo E.I.R.L');
  assert.equal(nombrePropio('OBRAS DEMO EIRL'), 'Obras Demo EIRL');
  assert.equal(nombrePropio('  vendedor   no registrado '), 'Vendedor No Registrado');
});

test('textoCuota en versión completa y corta', () => {
  assert.equal(textoCuota({ nivel: 0, faltaPara: 1, falta: 2300000 }), 'Le faltan S/\u00a023 mil para el nivel 1');
  assert.equal(textoCuota({ nivel: 0, faltaPara: 1, falta: 2300000 }, { corto: true }), 'faltan S/\u00a023 mil para el nivel 1');
  assert.equal(textoCuota({ nivel: 2, faltaPara: null, falta: null }, { corto: true }), 'superó el nivel 2');
});

test('textoCuota con nivel concedido', () => {
  assert.equal(textoCuota({ nivel: 1, concedido: 2, faltaba: 50000 }, { corto: true }), 'nivel 2 concedido');
  assert.match(textoCuota({ nivel: 1, concedido: 2, faltaba: 1200000 }), /^Nivel 2 concedido por consideración\. Le faltaban S\/ 12 mil$/);
});
