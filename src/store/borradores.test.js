import test from 'node:test';
import assert from 'node:assert/strict';
import { cambiosDe, claveBorrador, crearBorradores } from './borradores.js';

const memoriaDePrueba = () => {
  const m = new Map();
  return { falla: false, getItem: (k) => m.get(k) ?? null, setItem(k, v) { if (this.falla) throw new Error('sin espacio'); m.set(k, v); }, poner: (k, v) => m.set(k, v) };
};
const clave = (id, tipo = 'pregunta', demo = false) => claveBorrador({ demo, tipo, periodo: '2026-09', id });

test('un borrador sigue ahí al abrir otra vez la app', () => {
  const memoria = memoriaDePrueba();
  crearBorradores(memoria).guardar(clave('a'), { pregunta: 'Hola' });
  assert.deepEqual(crearBorradores(memoria).leer(clave('a')).valor, { pregunta: 'Hola' });
});

test('dos ventanas no se borran los borradores entre sí', () => {
  const memoria = memoriaDePrueba();
  const [una, otra] = [crearBorradores(memoria), crearBorradores(memoria)];
  una.guardar(clave('a'), { pregunta: 'Una' });
  otra.guardar(clave('b'), { pregunta: 'Otra' });
  una.quitar(clave('a'));
  const nueva = crearBorradores(memoria);
  assert.equal(nueva.leer(clave('a')), undefined);
  assert.equal(nueva.leer(clave('b')).valor.pregunta, 'Otra');
});

test('si el equipo no permite guardar, el borrador dura mientras la app está abierta y se sabe', () => {
  const memoria = memoriaDePrueba();
  const b = crearBorradores(memoria);
  b.guardar(clave('a'), { pregunta: 'Antes' });
  memoria.falla = true;
  b.guardar(clave('a'), { pregunta: 'Después' });
  b.guardar(clave('b'), { pregunta: 'Otra' });
  assert.equal(b.persiste(), false);
  assert.equal(b.leer(clave('a')).valor.pregunta, 'Después');
  assert.equal(b.leer(clave('b')).valor.pregunta, 'Otra');
  const sinMemoria = crearBorradores(null);
  sinMemoria.guardar(clave('a'), { pregunta: 'Hola' });
  assert.equal(sinMemoria.leer(clave('a')).valor.pregunta, 'Hola');
});

test('un contenido dañado no impide abrir', () => {
  const memoria = memoriaDePrueba();
  memoria.poner('romaapp:borradores', '{roto');
  assert.deepEqual(crearBorradores(memoria).todos(), {});
});

test('separa por periodo, por tipo y los de demostración', () => {
  const b = crearBorradores(memoriaDePrueba());
  b.guardar(clave('B001|1'), { pregunta: 'x' });
  b.guardar(clave('B001|1', 'correccion'), { motivo: 'y' });
  b.guardar(clave('B001|2', 'pregunta', true), { pregunta: 'demo' });
  b.guardar(claveBorrador({ tipo: 'pregunta', periodo: '2026-08', id: 'z' }), { pregunta: 'otro periodo' });
  b.guardar(clave('05', 'cuota'), { dias: '20' });
  const r = b.porVenta({ demo: false, periodo: '2026-09', tipos: ['pregunta', 'correccion'] });
  assert.deepEqual([...r.keys()], ['B001|1']);
  assert.deepEqual(Object.keys(r.get('B001|1')).sort(), ['correccion', 'pregunta']);
});

test('solo conserva los campos que se escribieron', () => {
  assert.deepEqual(cambiosDe({ precio: '12', motivo: '' }, { precio: '10', motivo: '' }), { precio: '12' });
  assert.equal(cambiosDe({ precio: '10', otro: 1 }, { precio: '10' }), null);
});

test('los de una copia se agregan y, en un mismo lugar, queda el más reciente', () => {
  const b = crearBorradores(null, () => new Date('2026-10-05T10:00:00Z'));
  const [k1, k2, k3] = ['v1', 'v2', 'v3'].map((id) => claveBorrador({ demo: false, tipo: 'pregunta', periodo: '2026-09', id }));
  const demo = claveBorrador({ demo: true, tipo: 'pregunta', periodo: '2026-09', id: 'v1' });
  b.guardar(k1, { pregunta: 'actual' });
  b.guardar(k3, { pregunta: 'por reemplazar' });
  b.guardar(demo, { pregunta: 'ejemplo' });
  b.reponer({ [k1]: { valor: { pregunta: 'vieja' }, fecha: '2026-10-01T10:00:00.000Z' }, [k2]: { valor: { pregunta: 'de la copia' }, fecha: '2026-10-01T10:00:00.000Z' }, [k3]: { valor: { pregunta: 'nueva' }, fecha: '2026-10-06T10:00:00.000Z' } });
  assert.deepEqual(Object.values(b.propios()).map((e) => e.valor.pregunta).sort(), ['actual', 'de la copia', 'nueva']);
  b.reponer(undefined);
});
