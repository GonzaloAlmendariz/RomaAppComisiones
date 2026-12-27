import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from '../domain/calculo.js';
import { compraCompleta, porCompra } from '../domain/compras.js';
import { datosDemo } from '../domain/demo.js';
import { comparacionDe, coberturaDe, enRegla, repartoDe } from './dibujosCompra.js';

const datos = datosDemo();
const calculo = calcularPeriodo(datos, datos.periodos.at(-1));
const compras = [...porCompra(calculo.lineas).values()].map((v) => compraCompleta(calculo.lineas, v[0]));
const suma = (partes) => partes.reduce((a, p) => a + p.monto, 0);

test('la comparación suma lo mismo que la compra', () => {
  for (const c of compras) {
    const b = comparacionDe(c);
    if ((!c.aFavor && !c.enContra) || c.ventas.every((l) => l.tipoDoc === 'NC')) { assert.equal(b, null); continue; }
    assert.equal(suma(b.bajo.partes), c.enContra);
    assert.equal(suma(b.sobre.partes), c.aFavor);
    assert.equal(b.sobre.total - b.bajo.total, c.resultado);
  }
});

test('con muchos productos, los menores se juntan sin perder su monto', () => {
  const ventas = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, descripcion: `P${i}`, estado: 'automatica', sobreprecio: -(i + 1) * 100 }));
  const b = comparacionDe({ ventas, aFavor: 0, enContra: 4500, resultado: -4500 });
  assert.equal(b.bajo.partes.length, 5);
  assert.equal(b.bajo.partes.at(-1).nombre, '5 productos más');
  assert.equal(suma(b.bajo.partes), 4500);
});

test('la cobertura suma la diferencia del producto', () => {
  const debajo = compras.flatMap((c) => c.ventas.filter((l) => l.estado !== 'excluida' && l.tipoDoc !== 'NC' && l.sobreprecio < 0).map((l) => [l, c]));
  assert.ok(debajo.length);
  for (const [l, c] of debajo) { const d = coberturaDe(l, c); assert.equal(suma(d.partes) + d.falta, d.total); }
});

test('la regla no exagera una diferencia pequeña y nunca se sale', () => {
  assert.ok(Math.abs(enRegla(10000, 9990).posicion - 50) < 1);
  assert.equal(enRegla(10000, 10000).posicion, 50);
  for (const precio of [0, 5000, 40000]) { const { posicion } = enRegla(10000, precio, [9000, 30000]); assert.ok(posicion > 0 && posicion < 100); }
});

test('el reparto suma la comisión y no se dibuja si no queda pago', () => {
  const cuenta = (recibe) => ({ terminos: [{ nombre: 'Comisión', valor: 1000 }, { nombre: 'Diferencia con el precio real', valor: 300, operador: '−' }, { nombre: 'Retención de 8 %', valor: 56, operador: '−' }], resultado: { valor: recibe } });
  const partes = repartoDe(cuenta(644));
  assert.deepEqual(partes.map((p) => p.valor), [644, 56, 300]);
  assert.equal(repartoDe(cuenta(-10)), null);
  assert.equal(repartoDe(null), null);
});
