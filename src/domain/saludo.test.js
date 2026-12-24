import test from 'node:test';
import assert from 'node:assert/strict';
import { bienvenida, fechaLarga, saludoSegunHora } from './saludo.js';

test('saludoSegunHora cambia a las 12 y a las 19', () => {
  assert.equal(saludoSegunHora(new Date(2026, 8, 28, 8)), 'Buen día');
  assert.equal(saludoSegunHora(new Date(2026, 8, 28, 12)), 'Buenas tardes');
  assert.equal(saludoSegunHora(new Date(2026, 8, 28, 19)), 'Buenas noches');
  assert.equal(saludoSegunHora(new Date(2026, 8, 28, 3)), 'Buenas noches');
});

test('bienvenida usa el primer nombre, o ninguno', () => {
  assert.equal(bienvenida('Marta Rojas'), 'Te damos la bienvenida, Marta');
  assert.equal(bienvenida('  '), 'Te damos la bienvenida');
  assert.equal(bienvenida(undefined), 'Te damos la bienvenida');
});

test('fechaLarga', () => {
  assert.equal(fechaLarga(new Date(2026, 8, 28)), 'Lunes 28 de setiembre');
});
