import test from 'node:test';
import assert from 'node:assert/strict';
import { armar, ConflictoDeDatos, diferencia, separar, unir } from './almacen.js';
import { crearGuardado } from './guardado.js';

/** Almacén de prueba en memoria, con la misma interfaz que el del navegador. */
function almacenDePrueba() {
  const a = {
    revision: 0, datos: null, escrituras: [], falla: false, espera: null,
    async leer() { return a.datos && { datos: a.datos, revision: a.revision, guardado: 'antes' }; },
    async guardar(datos, { anterior, revision }) {
      if (a.espera) await a.espera;
      if (a.falla) throw new Error('disco lleno');
      if (revision !== a.revision) throw new ConflictoDeDatos();
      a.escrituras.push({ datos, anterior });
      a.datos = datos;
      a.revision += 1;
      return { revision: a.revision, guardado: `r${a.revision}` };
    },
  };
  return a;
}
const d = (n) => ({ n, periodos: [] });

test('dice Guardado solo después de escribir', async () => {
  const a = almacenDePrueba();
  const estados = [];
  const g = crearGuardado(a, {}, (e) => estados.push(e.estado));
  const fin = g.guardar(d(1));
  assert.equal(g.estado().estado, 'guardando');
  assert.equal(g.hayPendientes(), true);
  await fin;
  assert.deepEqual(estados, ['guardando', 'guardado']);
  assert.equal(g.estado().guardado, 'r1');
  assert.equal(g.hayPendientes(), false);
});

test('varios cambios durante una escritura terminan en uno solo, el último', async () => {
  const a = almacenDePrueba();
  let soltar;
  a.espera = new Promise((r) => { soltar = r; });
  const g = crearGuardado(a);
  const fin = g.guardar(d(1));
  g.guardar(d(2));
  g.guardar(d(3));
  soltar();
  await fin;
  assert.deepEqual(a.escrituras.map((e) => e.datos.n), [1, 3]);
  assert.equal(a.escrituras[1].anterior.n, 1);
});

test('si falla conserva el cambio y reintenta', async () => {
  const a = almacenDePrueba();
  const g = crearGuardado(a);
  a.falla = true;
  await g.guardar(d(1));
  assert.equal(g.estado().estado, 'error');
  assert.equal(g.hayPendientes(), true);
  a.falla = false;
  await g.reintentar();
  assert.equal(g.estado().estado, 'guardado');
  assert.equal(a.datos.n, 1);
});

test('si otra ventana guardó antes, no la reemplaza', async () => {
  const a = almacenDePrueba();
  const una = crearGuardado(a);
  const otra = crearGuardado(a);
  await una.guardar(d(1));
  await otra.guardar(d(2));
  assert.equal(otra.estado().estado, 'conflicto');
  await otra.guardar(d(3));
  assert.equal(a.datos.n, 1);
  assert.equal((await otra.recargar()).n, 1);
  await otra.guardar(d(4));
  assert.equal(a.datos.n, 4);
});

test('unos datos guardados que no se pueden usar no se toman por vacíos', () => {
  const p = { id: '2026-09', lineas: [] };
  const general = { datos: { version: 3, vendedores: [] }, revision: 4, guardado: 'antes' };
  assert.equal(armar(undefined, []), null);
  assert.equal(armar(general, [p]).revision, 4);
  assert.throws(() => armar(undefined, [p]), { motivo: 'danado' });
  assert.throws(() => armar(general, []), { motivo: 'danado' });
  assert.throws(() => armar({ ...general, datos: { ...general.datos, version: 99 } }, [p]), { motivo: 'version' });
});

test('sin almacén avisa que no guarda', async () => {
  const g = crearGuardado(null);
  await g.guardar(d(1));
  assert.equal(g.estado().estado, 'sin-guardado');
});

test('separar y unir conservan los datos, y diferencia solo escribe lo que cambió', () => {
  const p = (id) => ({ id, lineas: [] });
  const antes = { version: 2, periodos: [p('2026-08'), p('2026-09')] };
  const { general, periodos } = separar(antes);
  assert.deepEqual(unir(general, periodos.values()), antes);
  const cambiado = { ...p('2026-09'), estado: 'cerrado' };
  const dif = diferencia({ version: 2, periodos: [antes.periodos[0], cambiado, p('2026-10')] }, antes);
  assert.deepEqual(dif.escribir.map((x) => x.id), ['2026-09', '2026-10']);
  assert.deepEqual(diferencia({ periodos: [] }, antes).borrar, ['2026-08', '2026-09']);
});
