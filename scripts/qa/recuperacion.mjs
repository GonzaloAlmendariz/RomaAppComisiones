// Gate de recuperación: provoca en el navegador lo que podría perder los datos y comprueba que se
// conservan, que se dice y que hay cómo salir. Datos inventados.

import { crearCopia } from '../../src/domain/copia.js';
import { datosDemo } from '../../src/domain/demo.js';
import { BASE, iniciar, terminar } from './comun.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'recuperación', ruta: nombre, detalle: String(detalle) }); };

const datos = { ...datosDemo(), demo: false };
const copia = { name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(crearCopia(datos)) };

/** Abre una ventana con esos datos ya guardados en el navegador. */
async function conDatos(guardados, { sinGeneral = false } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'es-PE' });
  await contexto.addInitScript(() => { sessionStorage.setItem('romaapp:presentacion-vista', '1'); localStorage.setItem('romaapp:bienvenida', 'vista'); });
  const pagina = await contexto.newPage();
  await pagina.route(`${BASE}/vacio`, (r) => r.fulfill({ contentType: 'text/html', body: '<p>vacío</p>' }));
  await pagina.goto(`${BASE}/vacio`);
  await pagina.evaluate(([{ periodos, ...general }, omitir]) => new Promise((ok, no) => {
    const r = indexedDB.open('romaapp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('piezas');
    r.onsuccess = () => {
      const t = r.result.transaction('piezas', 'readwrite');
      const piezas = t.objectStore('piezas');
      if (!omitir) piezas.put({ datos: general, revision: 5, guardado: '2026-09-10T10:00:00Z' }, 'general');
      for (const p of periodos) piezas.put(p, `periodo:${p.id}`);
      t.oncomplete = () => { r.result.close(); ok(); };
      t.onerror = () => no(t.error);
    };
  }), [guardados, sinGeneral]);
  return pagina;
}
const claves = (pagina) => pagina.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('romaapp');
  r.onupgradeneeded = () => r.result.createObjectStore('piezas'); // no existía: queda vacía en vez de esperar sin fin
  r.onsuccess = () => {
    const base = r.result;
    base.transaction('piezas').objectStore('piezas').getAllKeys().onsuccess = (e) => { base.close(); ok(e.target.result); };
  };
}));
const aparece = (pagina, texto) => pagina.getByText(texto).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
const guardado = (pagina) => pagina.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor({ timeout: 5000 }).then(() => true, () => false);

const casos = {
  async 'datos de una versión posterior'() {
    const p = await conDatos({ ...datos, version: 99 });
    await p.goto(`${BASE}/inicio`);
    comprobar('versión posterior: se dice', await aparece(p, 'una versión más reciente de la app'));
    comprobar('versión posterior: no se ofrece reemplazarlos', !await p.getByRole('button', { name: 'Restaurar copia' }).count());
  },
  async 'periodo dañado'() {
    const danados = structuredClone(datos);
    delete danados.periodos[1].config;
    const p = await conDatos(danados);
    await p.goto(`${BASE}/inicio`);
    comprobar('periodo dañado: se dice', await aparece(p, 'incompleto o dañado'));
    await p.setInputFiles('.zona-archivo input', { ...copia, buffer: Buffer.from(copia.buffer.toString().slice(0, 5000)) });
    comprobar('copia cortada: se rechaza', await p.locator('.error').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await p.setInputFiles('.zona-archivo input', copia);
    await p.getByRole('button', { name: 'Restaurar copia' }).click();
    comprobar('periodo dañado: la copia lo recupera', await guardado(p));
    comprobar('periodo dañado: lo anterior queda aparte', (await claves(p)).includes('apartado'), await claves(p));
  },
  async 'pieza general ausente'() {
    const p = await conDatos(datos, { sinGeneral: true });
    await p.goto(`${BASE}/inicio`);
    comprobar('pieza general ausente: no abre con la demostración', await aparece(p, 'incompleto o dañado'));
    comprobar('pieza general ausente: los periodos siguen', (await claves(p)).length === 2, await claves(p));
  },
  async 'datos del navegador borrados con la app abierta'() {
    const p = await conDatos(datos);
    await p.goto(`${BASE}/revisar?periodo=2026-09`);
    await p.locator('tbody tr').first().click();
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Storage.clearDataForOrigin', { origin: new URL(BASE).origin, storageTypes: 'indexeddb' });
    await p.getByRole('button', { name: 'Excluir venta' }).click();
    comprobar('borrados con la app abierta: se vuelve a guardar todo', await guardado(p) && (await claves(p)).length === 3, await claves(p).catch((e) => e.message));
  },
};
await Promise.all(Object.entries(casos).map(([nombre, caso]) => caso().catch((e) => comprobar(nombre, false, e.message.split('\n')[0]))));
await navegador.close();
terminar('qa:recuperacion', hallazgos, { medidas: { comprobaciones: pruebas } });
