import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirCopia, avisoDeCopia, COPIAS_CONSERVADAS, nombreAutomatica, nombresPorQuitar, ordenarCopias } from '../domain/copia.js';
import { datosDemo } from '../domain/demo.js';
import { crearCopias } from './copias.js';

const datos = { ...datosDemo(), demo: false };

// archivos: { nombre: contenido }. carpetas: { nombre: carpetaFalsa }, que comparten las fallas de la primera.
function carpetaFalsa(archivos = {}, name = 'Comisiones', raiz = null) {
  const c = {
    name, archivos, carpetas: {},
    getDirectoryHandle: async (n) => (c.carpetas[n] ??= carpetaFalsa({}, n, raiz ?? c)),
    get copias() { return c.carpetas['Copias de seguridad']?.archivos ?? {}; }, permiso: 'granted', falla: false,
    queryPermission: async () => c.permiso,
    requestPermission: async () => { c.permiso = 'granted'; return 'granted'; },
    async* keys() { yield* Object.keys(archivos); yield* Object.keys(c.carpetas); },
    removeEntry: async (n) => { delete archivos[n]; },
    getFileHandle: async (n) => ({
      getFile: async () => new Blob([archivos[n]]),
      createWritable: async () => {
        const trozos = [];
        return { write: async (t) => { if ((raiz ?? c).falla) throw new Error('disco lleno'); trozos.push(t); }, close: async () => { const b = new Blob(trozos); archivos[n] = (raiz ?? c).recorta ? b.slice(0, -5) : b; }, abort: async () => {} };
      },
    }),
  };
  return c;
}

function montar(carpeta, { memoriaInicial, dia = '2026-10-05T10:00:00' } = {}) {
  const m = { valor: memoriaInicial, reloj: new Date(dia), actuales: { datos, revision: 1 } };
  m.copias = crearCopias({
    memoria: { leer: async () => m.valor, guardar: async (v) => { m.valor = v; } },
    leerDatos: () => m.actuales, elegirCarpeta: async () => carpeta, ahora: () => m.reloj, espera: 5,
  });
  return m;
}
/** Espera a que se cumpla, hasta 2 s: en un equipo lento la copia tarda más. */
const hasta = async (cumple) => { for (let i = 0; i < 400 && !cumple(); i += 1) await new Promise((ok) => { setTimeout(ok, 5); }); };

test('al elegir la carpeta se escribe una copia que se puede restaurar', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  assert.equal(m.copias.estado().estado, 'sin-carpeta');
  assert.equal(await m.copias.elegir(), true);
  assert.equal(m.copias.estado().estado, 'al-dia');
  assert.deepEqual((await abrirCopia(c.copias['Copia de comisiones 2026-10-05.json.gz'])).datos, JSON.parse(JSON.stringify(datos)));
});

test('cada cambio se copia solo, un archivo por día', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  m.actuales = { datos, revision: 2 };
  m.copias.avisarCambio();
  assert.equal(m.copias.estado().estado, 'pendiente');
  await hasta(() => m.copias.estado().estado === 'al-dia');
  assert.equal(m.copias.estado().estado, 'al-dia');
  assert.equal(Object.keys(c.copias).length, 1);
  m.reloj = new Date('2026-10-06T10:00:00');
  m.actuales = { datos, revision: 3 };
  await m.copias.copiarAhora();
  assert.equal(Object.keys(c.copias).length, 2);
});

test('al abrir se copia lo que quedó pendiente al cerrar', async () => {
  const c = carpetaFalsa();
  const m = montar(c, { memoriaInicial: { carpeta: c, ultima: { fecha: '2026-10-04T10:00:00Z', revision: 0, medio: 'carpeta' } } });
  await m.copias.iniciar();
  assert.equal(Object.keys(c.copias).length, 1);
});

test('sin permiso no dice que está al día, y al permitir copia', async () => {
  const c = carpetaFalsa();
  c.permiso = 'prompt';
  const m = montar(c, { memoriaInicial: { carpeta: c } });
  await m.copias.iniciar();
  assert.equal(m.copias.estado().estado, 'sin-permiso');
  await m.copias.permitir();
  assert.equal(m.copias.estado().estado, 'al-dia');
});

test('una falla al escribir se dice y conserva la copia anterior', async (t) => {
  t.mock.method(console, 'error', () => {});
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  const antes = { ...c.copias };
  c.falla = true;
  m.actuales = { datos, revision: 2 };
  await m.copias.copiarAhora();
  assert.equal(m.copias.estado().estado, 'error');
  assert.deepEqual(c.copias, antes);
});

test('una copia que queda incompleta en la carpeta no se da por buena', async (t) => {
  t.mock.method(console, 'error', () => {});
  const c = carpetaFalsa();
  c.recorta = true;
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  assert.equal(m.copias.estado().estado, 'error');
  assert.equal(m.copias.estado().ultima, null);
});

test('la copia de hoy que ya estaba en la carpeta se conserva al empezar de nuevo', async () => {
  const c = carpetaFalsa({ 'Copia de comisiones 2026-10-05.json.gz': 'la de antes' });
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  assert.equal(await c.copias['Copia anterior 2026-10-05 10-00-00.json.gz'].text(), 'la de antes');
  assert.deepEqual((await m.copias.listar()).map((x) => x.tipo), [null, 'anterior']);
  // La segunda copia del día ya es propia: se reemplaza sin apartar otra.
  m.actuales = { datos, revision: 2 };
  await m.copias.copiarAhora();
  assert.equal(Object.keys(c.copias).length, 2);
});

test('una ventana no borra la carpeta que se eligió en otra', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  m.valor = { carpeta: c }; // la elige otra ventana
  await m.copias.anotarDescarga();
  assert.equal(m.valor.carpeta, c);
});

test('los datos de demostración no se copian', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  m.actuales = null;
  await m.copias.iniciar();
  await m.copias.elegir();
  assert.deepEqual(c.copias, {});
});

test('cerrar el selector no cambia nada', async () => {
  const copias = crearCopias({ memoria: { leer: async () => null, guardar: async () => {} }, leerDatos: () => null, elegirCarpeta: async () => { throw Object.assign(new Error(), { name: 'AbortError' }); } });
  await copias.iniciar();
  assert.equal(await copias.elegir(), false);
  assert.equal(copias.estado().estado, 'sin-carpeta');
});

test('antes de restaurar se conserva lo actual en otro archivo', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  assert.equal(await m.copias.conservarActuales(), 'Copia antes de restaurar 2026-10-05 10-00-00.json.gz');
  assert.deepEqual((await m.copias.listar()).map((x) => x.hora), [null, '10-00-00']);
});

test('solo se quitan copias automáticas, desde la más antigua', () => {
  const dias = Array.from({ length: COPIAS_CONSERVADAS + 2 }, (_, i) => nombreAutomatica(`2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`));
  assert.deepEqual(nombresPorQuitar(['Planilla.xlsx', 'Copia antes de restaurar 2020-01-01 10-00-00.json', ...dias]).sort(), dias.slice(0, 2));
  assert.deepEqual(ordenarCopias(['Planilla.xlsx']), []);
});

test('las copias anteriores, sin comprimir, siguen en la lista', () => {
  const r = ordenarCopias(['Copia de comisiones 2026-10-04.json', 'Copia de comisiones 2026-10-05.json', 'Copia de comisiones 2026-10-05.json.gz']);
  assert.deepEqual(r.map((x) => [x.dia, x.tipo]), [['2026-10-05', null], ['2026-10-05', 'sin comprimir'], ['2026-10-04', null]]);
});

test('el recordatorio sale solo cuando hay algo que perder', () => {
  const ahora = new Date('2026-10-20T10:00:00');
  const ver = (copia, revision = 5, d = datos) => avisoDeCopia({ datos: d, copia, revision, ahora });
  assert.equal(ver({ estado: 'sin-carpeta', ultima: null }), 'nunca');
  assert.equal(ver({ estado: 'sin-carpeta', ultima: null }, 5, { ...datos, demo: true }), null);
  assert.equal(ver({ estado: 'sin-carpeta', ultima: null }, 5, { ...datos, periodos: [] }), null);
  const ultima = { fecha: '2026-10-05T10:00:00', revision: 4 };
  assert.equal(ver({ estado: 'sin-carpeta', ultima }), 'atrasada');
  assert.equal(ver({ estado: 'sin-carpeta', ultima }, 4), null);
  assert.equal(ver({ estado: 'sin-carpeta', ultima: { ...ultima, fecha: '2026-10-18T10:00:00' } }), null);
  assert.equal(ver({ estado: 'al-dia', ultima }), null);
  assert.equal(ver({ estado: 'sin-permiso', ultima }), 'permiso');
});

test('las copias sueltas de versiones anteriores pasan a su carpeta y se pueden abrir', async () => {
  const c = carpetaFalsa({ 'Copia de comisiones 2026-10-03.json': 'tres', 'Copia antes de restaurar 2026-10-04 09-00-00.json.gz': 'cuatro', 'Planilla.xlsx': 'ajena' });
  const m = montar(c, { memoriaInicial: { carpeta: c, ultima: { fecha: '2026-10-04T10:00:00Z', revision: 1, medio: 'carpeta' } } });
  await m.copias.iniciar();
  assert.deepEqual(Object.keys(c.archivos), ['Planilla.xlsx']);
  assert.deepEqual((await m.copias.listar()).map((x) => x.dia), ['2026-10-05', '2026-10-04', '2026-10-03']);
  assert.equal(await (await m.copias.abrir('Copia de comisiones 2026-10-03.json')).text(), 'tres');
});

test('una copia suelta que no se pudo mover sigue en la lista y se abre', async (t) => {
  t.mock.method(console, 'error', () => {});
  const c = carpetaFalsa({ 'Copia de comisiones 2026-10-03.json': 'tres' });
  c.falla = true;
  const m = montar(c, { memoriaInicial: { carpeta: c } });
  await m.copias.iniciar();
  assert.deepEqual((await m.copias.listar()).map((x) => x.dia), ['2026-10-03']);
  assert.equal(await (await m.copias.abrir('Copia de comisiones 2026-10-03.json')).text(), 'tres');
});

test('dos copias con el mismo nombre se conservan al ordenar', async () => {
  const c = carpetaFalsa({ 'Copia de comisiones 2026-10-03.json': 'suelta' });
  (await c.getDirectoryHandle('Copias de seguridad')).archivos['Copia de comisiones 2026-10-03.json'] = 'ordenada';
  const leer = c.getFileHandle;
  c.getFileHandle = async (n) => ({ ...await leer(n), getFile: async () => Object.assign(new Blob([c.archivos[n]]), { lastModified: new Date('2026-10-03T08:00:00').getTime() }) });
  const m = montar(c, { memoriaInicial: { carpeta: c } });
  await m.copias.iniciar();
  assert.equal(c.copias['Copia de comisiones 2026-10-03.json'], 'ordenada');
  assert.equal(await c.copias['Copia anterior 2026-10-03 08-00-00.json.gz'].text(), 'suelta');
});

test('quien elige la carpeta de copias no recibe otra dentro', async () => {
  const c = carpetaFalsa({}, 'Copias de seguridad');
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  assert.deepEqual(Object.keys(c.archivos), ['Copia de comisiones 2026-10-05.json.gz']);
});

test('un borrador nuevo se copia aunque los datos no cambien', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  const clave = JSON.stringify(['propio', 'pregunta', '2026-09', 'v1']);
  const borradores = { [clave]: { valor: { pregunta: '¿Precio?' }, fecha: '2026-10-05T10:00:00.000Z' } };
  m.actuales = { datos, revision: 1, extras: { borradores, perfil: { nombre: 'Marta', cargo: 'responsable' } } };
  await m.copias.copiarAhora();
  const copia = await abrirCopia(c.copias['Copia de comisiones 2026-10-05.json.gz']);
  assert.deepEqual(copia.borradores, borradores);
  assert.equal(copia.perfil.nombre, 'Marta');
});

test('un archivo queda en la carpeta de su periodo, sin reemplazar otro ni repetirse', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  assert.equal(await m.copias.pedirPermiso(), false);
  await m.copias.elegir();
  assert.equal(await m.copias.pedirPermiso(), true);
  const ruta = ['2026-09', 'Reportes'];
  assert.equal((await m.copias.guardarArchivo(ruta, 'Liquidación.pdf', new Blob(['a']))).nombre, 'Liquidación.pdf');
  assert.equal((await m.copias.guardarArchivo(ruta, 'Liquidación.pdf', new Blob(['b']))).nombre, 'Liquidación (2).pdf');
  const cargado = (dia, texto) => m.copias.guardarArchivo(['2026-09', 'Archivos cargados'], `${dia} ventas.xlsx`, new Blob([texto]), { unico: 'ventas.xlsx' });
  await cargado('2026-10-05', 'x');
  assert.equal((await cargado('2026-10-06', 'x')).nombre, '2026-10-05 ventas.xlsx');
  assert.equal((await cargado('2026-10-06', 'y')).nombre, '2026-10-06 ventas.xlsx');
  assert.deepEqual(Object.keys(c.carpetas['2026-09'].carpetas), ['Reportes', 'Archivos cargados']);
});

test('un archivo que no se pudo escribir no queda a medias', async () => {
  const c = carpetaFalsa();
  const m = montar(c);
  await m.copias.iniciar();
  await m.copias.elegir();
  c.recorta = true;
  await assert.rejects(m.copias.guardarArchivo(['p'], 'a.pdf', new Blob(['0123456789'])));
  assert.deepEqual(Object.keys(c.carpetas.p.archivos), []);
});

test('de los meses anteriores queda la última copia de cada uno', () => {
  const dias = Array.from({ length: 100 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
  const nombres = dias.map(nombreAutomatica);
  const quitar = new Set(nombresPorQuitar(nombres));
  const quedan = nombres.filter((n) => !quitar.has(n));
  assert.equal(quedan.length, COPIAS_CONSERVADAS + 2);
  assert.deepEqual(quedan.slice(0, 2), ['2026-01-31', '2026-02-28'].map(nombreAutomatica));
});
