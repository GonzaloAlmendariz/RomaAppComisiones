// Gate de copias: configura la copia automática, pierde los datos del navegador y los recupera.
// Chromium sin ventana no abre el selector de carpetas: se reemplaza por una carpeta del navegador,
// con el mismo tipo de permiso y de archivos.

import { BASE, iniciar, terminar } from './comun.mjs';
import { archivo, SEMANA_1, SEMANA_2 } from './excel.mjs';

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
/** Archivos de la carpeta elegida, con las carpetas que los contienen. */
const arbol = (p = pagina) => p.evaluate(async (carpeta) => {
  const r = [];
  const ver = async (c, ruta) => { for await (const [n, h] of c.entries()) { if (h.kind === 'directory') await ver(h, `${ruta}${n}/`); else r.push(`${ruta}${n}`); } };
  await ver(await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta, { create: true }), '');
  return r.sort();
}, CARPETA);
const COPIAS = 'Copias de seguridad';
const PERIODO = '2026-09 del 22 de agosto al 21 de setiembre';
const enCarpeta = () => pagina.evaluate(async (carpeta) => {
  const c = await (await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta)).getDirectoryHandle('Copias de seguridad');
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
  // Una versión anterior dejó una copia suelta y sin comprimir.
  await pagina.evaluate(async (carpeta) => {
    const c = await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta, { create: true });
    const s = await (await c.getFileHandle('Copia de comisiones 2026-09-01.json', { create: true })).createWritable();
    await s.write('{"app":"romaapp"}');
    await s.close();
  }, CARPETA);
  await pagina.getByRole('button', { name: 'Elegir carpeta' }).click();
  await ver('Al día', 'copia al elegir la carpeta');
  await foto('datos-con-carpeta');
  comprobar('la copia suelta pasa a su carpeta', (await arbol()).includes(`${COPIAS}/Copia de comisiones 2026-09-01.json`) && !(await arbol()).some((n) => !n.includes('/')), await arbol());
  await pagina.evaluate(async (carpeta) => (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta)).getDirectoryHandle('Copias de seguridad')).removeEntry('Copia de comisiones 2026-09-01.json'), CARPETA);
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

  // El Excel cargado y los reportes quedan en la carpeta de su periodo.
  await pagina.goto(`${BASE}/carga?periodo=2026-09`);
  await pagina.setInputFiles('.zona-archivo input', archivo('semana-2.xlsx', SEMANA_2));
  await pagina.locator('.carga__acciones .boton--primario').click();
  await pagina.getByText('Cargaste semana-2.xlsx').first().waitFor();
  await pagina.evaluate(() => window.alCerrarVentana());
  await pagina.goto(`${BASE}/reportes?periodo=2026-09`);
  for (const veces of [1, 2]) {
    await pagina.getByRole('button', { name: 'Exportar a Excel' }).click();
    await pagina.getByText(veces === 1 ? /Se guardó "Liquidación 2026-09/ : /Se guardó ".*\(2\)\.xlsx"/).waitFor({ timeout: 20000 }).catch(() => {});
  }
  await foto('reporte-en-carpeta');
  const orden = await arbol();
  comprobar('el Excel cargado queda en su periodo', orden.some((n) => n.startsWith(`${PERIODO}/Archivos cargados/`) && n.endsWith(' semana-2.xlsx')), orden);
  comprobar('un Excel de dos periodos queda en los dos', orden.some((n) => n.startsWith('2026-10 del 22 de setiembre al 21 de octubre/Archivos cargados/')), orden);
  comprobar('un reporte no reemplaza al anterior', orden.filter((n) => n.startsWith(`${PERIODO}/Reportes/Liquidación 2026-09`)).length === 2, orden);

  // La práctica de la guía no deja archivos en la carpeta: sus reportes se descargan.
  await pagina.evaluate(() => sessionStorage.setItem('romaapp:practica', JSON.stringify({ regreso: '/inicio' })));
  await pagina.goto(`${BASE}/reportes?periodo=2026-09`);
  await pagina.getByRole('button', { name: 'Exportar a Excel' }).click();
  await ver('Se descargó el archivo', 'en la práctica el reporte se descarga');
  comprobar('la práctica no escribe en la carpeta', JSON.stringify(await arbol()) === JSON.stringify(orden), await arbol());
  await pagina.evaluate(() => sessionStorage.removeItem('romaapp:practica'));

  // Lo que se escribía al cerrar no se pierde: reglas, montos y una pregunta a medias.
  await pagina.goto(`${BASE}/configuracion/reglas?periodo=2026-09`);
  await pagina.getByLabel('Retención sobre el subtotal (%)').fill('9');
  await pagina.goto(`${BASE}/vendedores?periodo=2026-09&vista=montos`);
  await pagina.locator('.celda-monto').first().fill('1234');
  await pagina.goto(`${BASE}/configuracion/reglas?periodo=2026-09`);
  comprobar('las reglas a medias se conservan', await pagina.getByLabel('Retención sobre el subtotal (%)').inputValue() === '9');
  await foto('reglas-borrador');
  await pagina.goto(`${BASE}/vendedores?periodo=2026-09&vista=montos`);
  comprobar('el monto a medias se conserva', await pagina.locator('.celda-monto').first().inputValue() === '1234');
  await ver('Entra a la celda y presiona Enter para guardarlo', 'el monto a medias se dice');
  await foto('montos-borrador');
  await pagina.evaluate(() => localStorage.setItem('romaapp:perfil', JSON.stringify({ nombre: 'Marta Rojas', cargo: 'responsable', presentacion: false })));
  await pagina.reload();
  await pagina.waitForTimeout(500);
  await pagina.evaluate(() => window.alCerrarVentana());

  // Se borran los datos del navegador. La carpeta queda.
  await contexto.newPage().then(async (p) => {
    await pagina.close();
    await p.route(`${BASE}/vacio`, (r) => r.fulfill({ contentType: 'text/html', body: '<p>vacío</p>' }));
    await p.goto(`${BASE}/vacio`);
    await p.evaluate(() => Promise.all(['romaapp', 'romaapp-copias'].map((n) => new Promise((ok, no) => { const r = indexedDB.deleteDatabase(n); r.onsuccess = ok; r.onerror = no; r.onblocked = () => no(new Error('ocupada')); }))));
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('romaapp:bienvenida', 'vista'); });
    await p.goto(`${BASE}/inicio`);
    await p.getByRole('button', { name: 'Restaurar una copia' }).click();
    const bytes = await p.evaluate(async ([carpeta, n]) => [...new Uint8Array(await (await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(carpeta)).getDirectoryHandle('Copias de seguridad')).getFileHandle(n)).getFile()).arrayBuffer())], [CARPETA, diaria]);
    await p.setInputFiles('.panel input[type=file]', { name: diaria, mimeType: 'application/gzip', buffer: Buffer.from(bytes) });
    await p.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
    await p.locator('.panel').waitFor({ state: 'detached' });
    await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
    await p.reload();
    comprobar('datos recuperados', (await p.locator('.ficha').first().innerText()).includes('ventas') && !(await p.locator('.ficha').first().innerText()).includes('demostración'), await p.locator('.ficha').first().innerText());

    const local = await p.evaluate(() => [localStorage.getItem('romaapp:borradores'), localStorage.getItem('romaapp:perfil')].join());
    comprobar('la copia devuelve los borradores y el perfil', ['reglas', 'montos', 'Marta Rojas'].every((t) => local.includes(t)), local);

    // Sin carpeta, lo actual se descarga antes de reemplazarlo.
    await p.getByRole('button', { name: 'Restaurar una copia' }).click();
    await p.setInputFiles('.panel input[type=file]', { name: diaria, mimeType: 'application/gzip', buffer: Buffer.from(bytes) });
    const bajada = p.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await p.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
    comprobar('sin carpeta se descarga lo actual antes de restaurar', (await bajada)?.suggestedFilename().startsWith('Copia de comisiones'));
    await p.locator('.panel').waitFor({ state: 'detached' });

    // Restaurar desde la lista de la carpeta conserva antes lo actual.
    await p.getByRole('button', { name: 'Elegir carpeta' }).click();
    await p.getByText('Al día').first().waitFor();
    await p.getByRole('button', { name: 'Restaurar una copia' }).click();
    await p.locator('.panel select').selectOption(diaria);
    await p.locator('.panel .tabla-cambios').waitFor();
    if (process.env.QA_CAPTURAS) await p.screenshot({ path: `${process.env.QA_CAPTURAS}/restaurar.png` });
    await p.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
    await p.locator('.panel').waitFor({ state: 'detached' });
    const nombres = await arbol(p);
    comprobar('conserva lo actual antes de restaurar', nombres.some((n) => n.startsWith(`${COPIAS}/Copia antes de restaurar`)), nombres);
    await p.goto(`${BASE}/historial`);
    await p.locator('main h1').waitFor();
    comprobar('la restauración queda en el historial', (await p.locator('main').innerText()).includes('Copia restaurada'));
    if (process.env.QA_CAPTURAS) await p.screenshot({ path: `${process.env.QA_CAPTURAS}/historial.png` });
  });
} catch (e) {
  comprobar('recorrido interrumpido', false, e.message.split('\n').slice(0, 4).join(' '));
}
await navegador.close();
terminar('qa:copias', hallazgos, { medidas: { comprobaciones: pruebas } });
