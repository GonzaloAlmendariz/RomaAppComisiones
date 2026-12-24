// Gate de copias: configura la copia automática, pierde los datos del navegador y los recupera.
// Chromium sin ventana no abre el selector de carpetas: se reemplaza por una carpeta del navegador,
// con el mismo tipo de permiso y de archivos.

import { BASE, iniciar, terminar } from './comun.mjs';
import { archivo, SEMANA_1 } from './excel.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'copias', ruta: nombre, detalle: String(detalle) }); };

const CARPETA = 'Copias RomaApp';
const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'es-PE', timezoneId: 'America/Lima' });
await contexto.addInitScript((carpeta) => {
  sessionStorage.setItem('romaapp:presentacion-vista', '1');
  localStorage.setItem('romaapp:bienvenida', 'vista');
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta, { create: true });
  const proto = FileSystemHandle.prototype;
  proto.queryPermission = async () => (localStorage.getItem('qa:sin-permiso') ? 'prompt' : 'granted');
  proto.requestPermission = async () => { localStorage.removeItem('qa:sin-permiso'); return 'granted'; };
}, CARPETA);
const pagina = await contexto.newPage();
pagina.on('pageerror', (e) => comprobar('error en consola', false, e.message));
const cuerpo = () => pagina.locator('body').innerText();
const foto = async (n) => { if (process.env.QA_CAPTURAS) await pagina.screenshot({ path: `${process.env.QA_CAPTURAS}/${n}.png` }); };
const ver = (texto, nombre) => pagina.getByText(texto).first().waitFor({ timeout: 5000 }).then(() => comprobar(nombre, true), () => comprobar(nombre, false, `no aparece "${texto}"`));
const enCarpeta = () => pagina.evaluate(async (carpeta) => {
  const c = await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta, { create: true });
  const r = {};
  for await (const [n, a] of c.entries()) r[n] = (await new Response((await a.getFile()).stream().pipeThrough(new DecompressionStream('gzip'))).json()).datos.periodos.flatMap((p) => p.lineas).length;
  return r;
}, CARPETA);

try {
  await pagina.goto(`${BASE}/inicio`);
  await ver('Estos datos son de demostración', 'demostración: ofrece restaurar');
  await foto('inicio-demo');

  await pagina.goto(`${BASE}/carga?periodo=2026-09`);
  await pagina.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', SEMANA_1));
  // El periodo propio sale de las fechas del archivo: hay que esperar a que termine de leerse.
  await pagina.locator('.resumen-cambios').first().waitFor();
  await pagina.getByRole('button', { name: 'Empezar con datos propios' }).click();
  await pagina.getByRole('button', { name: 'Cargar 4 ventas' }).click();
  await pagina.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await pagina.goto(`${BASE}/inicio?periodo=2026-09`);
  await ver('No hay ninguna copia de los datos', 'sin copia: se recuerda en el Inicio');
  await foto('inicio-sin-copia');
  await pagina.getByRole('button', { name: 'Configurar la copia' }).click();
  await foto('datos-sin-carpeta');
  await pagina.getByRole('button', { name: 'Elegir carpeta' }).click();
  await ver('Al día', 'copia al elegir la carpeta');
  await foto('datos-con-carpeta');
  const archivos = await enCarpeta();
  const [diaria] = Object.keys(archivos);
  comprobar('un archivo con las ventas', Object.values(archivos).join() === '4', JSON.stringify(archivos));
  await pagina.goto(`${BASE}/inicio?periodo=2026-09`);
  await pagina.locator('h1').waitFor();
  comprobar('con copia no se recuerda', !(await cuerpo()).includes('copia'));

  // El navegador retira el permiso.
  await pagina.evaluate(() => localStorage.setItem('qa:sin-permiso', '1'));
  await pagina.reload();
  await ver('La copia automática está en pausa', 'sin permiso: se dice en el Inicio');
  await foto('inicio-sin-permiso');
  await pagina.getByRole('button', { name: 'Permitir' }).click();
  await pagina.getByText('La copia automática está en pausa').waitFor({ state: 'detached', timeout: 5000 }).catch(() => comprobar('permitir reanuda', false));

  // Se borran los datos del navegador. La carpeta queda.
  await contexto.newPage().then(async (p) => {
    await pagina.close();
    await p.route(`${BASE}/vacio`, (r) => r.fulfill({ contentType: 'text/html', body: '<p>vacío</p>' }));
    await p.goto(`${BASE}/vacio`);
    await p.evaluate(() => Promise.all(['romaapp', 'romaapp-copias'].map((n) => new Promise((ok, no) => { const r = indexedDB.deleteDatabase(n); r.onsuccess = ok; r.onerror = no; r.onblocked = () => no(new Error('ocupada')); }))));
    await p.goto(`${BASE}/inicio`);
    await p.getByRole('button', { name: 'Restaurar una copia' }).click();
    const bytes = await p.evaluate(async ([carpeta, n]) => [...new Uint8Array(await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta)).getFileHandle(n)).getFile()).arrayBuffer())], [CARPETA, diaria]);
    await p.setInputFiles('.panel input[type=file]', { name: diaria, mimeType: 'application/gzip', buffer: Buffer.from(bytes) });
    await p.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
    await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
    await p.reload();
    comprobar('datos recuperados', (await p.locator('.ficha').first().innerText()).includes('4 ventas'), await p.locator('.ficha').first().innerText());

    // Restaurar desde la lista de la carpeta conserva antes lo actual.
    await p.getByRole('button', { name: 'Elegir carpeta' }).click();
    await p.getByText('Al día').first().waitFor();
    await p.getByRole('button', { name: 'Restaurar una copia' }).click();
    await p.locator('.panel select').selectOption(diaria);
    await p.locator('.panel .tabla-cambios').waitFor();
    if (process.env.QA_CAPTURAS) await p.screenshot({ path: `${process.env.QA_CAPTURAS}/restaurar.png` });
    await p.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
    await p.locator('.panel').waitFor({ state: 'detached' });
    const nombres = await p.evaluate(async (carpeta) => { const r = []; for await (const n of (await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta)).keys()) r.push(n); return r; }, CARPETA);
    comprobar('conserva lo actual antes de restaurar', nombres.some((n) => n.startsWith('Copia antes de restaurar')), nombres);
  });
} catch (e) {
  comprobar('recorrido interrumpido', false, e.message.split('\n').slice(0, 4).join(' '));
}
await navegador.close();
terminar('qa:copias', hallazgos, { medidas: { comprobaciones: pruebas } });
