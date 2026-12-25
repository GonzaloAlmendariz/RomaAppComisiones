// Gate de la app de escritorio: abre la ventana de Electron con el build, carga un Excel de ventas
// inventadas, la cierra y comprueba que al volver a abrirla los datos siguen,
// que al cerrar se escribe la copia pendiente y que la página no puede enviar nada fuera del equipo. Usa su propia carpeta de datos.
// Uso: npm run qa:escritorio. Necesita pantalla (en un servidor, con xvfb-run).

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { opciones, terminar } from './comun.mjs';
import { archivo, SEMANA_1 } from './excel.mjs';

const ESCRITORIO = fileURLToPath(new URL('../../escritorio/', import.meta.url));
const o = opciones();
if (!existsSync(join(ESCRITORIO, 'node_modules/electron'))) {
  console.error('Falta Electron. Corre «npm ci» en escritorio/.');
  process.exit(2);
}
const executablePath = createRequire(join(ESCRITORIO, 'package.json'))('electron');
const datos = mkdtempSync(join(tmpdir(), 'comisiones-'));
const hallazgos = [];
const falla = (tipo, detalle) => hallazgos.push({ tipo, ruta: 'escritorio', detalle });

async function abrir() {
  const app = await _electron.launch({
    executablePath,
    args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), ESCRITORIO],
    env: { ...process.env, COMISIONES_DATOS: datos },
  }).catch((e) => { console.error(e.message.split('\n')[0]); process.exit(2); });
  const pagina = await app.firstWindow();
  pagina.on('pageerror', (e) => falla('error en la página', e.message));
  await pagina.locator('#root > *').first().waitFor();
  return { app, pagina };
}

let { app, pagina } = await abrir();
const origen = new URL(pagina.url());
await pagina.evaluate(() => {
  sessionStorage.setItem('romaapp:presentacion-vista', '1');
  localStorage.setItem('romaapp:bienvenida', 'vista');
  localStorage.setItem('romaapp:perfil', JSON.stringify({ nombre: 'Marta Rojas', cargo: 'responsable', presentacion: false }));
});
await pagina.goto(`${origen.protocol}//${origen.host}/carga?periodo=2026-09`);
await pagina.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', SEMANA_1));
await pagina.getByRole('button', { name: 'Empezar con datos propios' }).click();
await pagina.locator('.carga__acciones .boton--primario').click();
await pagina.getByText('Cargaste semana-1.xlsx').first().waitFor();
await pagina.waitForTimeout(500);
if (!await pagina.evaluate(() => navigator.storage.persisted())) falla('datos', 'el sistema podría borrar los datos si falta espacio');

// La carpeta de copias se reemplaza por una interna de la página: el selector del sistema no se puede automatizar.
await pagina.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Copias', { create: true }); });
await pagina.goto(`${origen.protocol}//${origen.host}/configuracion/datos`);
await pagina.getByRole('button', { name: 'Elegir carpeta' }).click();
await pagina.getByText('Al día').first().waitFor();
await pagina.goto(`${origen.protocol}//${origen.host}/revisar?periodo=2026-09`);
await pagina.locator('tbody tr').first().click();
await pagina.getByRole('button', { name: 'Excluir venta' }).click();
await pagina.waitForTimeout(500); // el cambio ya está guardado y su copia todavía espera

const salidas = await pagina.evaluate(async () => {
  const pedir = (u) => fetch(u).then(() => u, () => null);
  const imagen = await new Promise((ok) => { const i = new Image(); i.onload = () => ok('imagen'); i.onerror = () => ok(null); i.src = 'https://example.com/a.png'; });
  return [await pedir('https://example.com/'), imagen, window.open('https://example.com') && 'ventana'].filter(Boolean);
});
if (salidas.length) falla('red', `la página pudo salir del equipo: ${salidas.join(', ')}`);
const cerrada = new Promise((ok) => { app.once('close', ok); });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await cerrada;

({ app, pagina } = await abrir());
await pagina.goto(`${origen.protocol}//${origen.host}/carga?periodo=2026-09`);
if (!await pagina.getByText('semana-1.xlsx').first().waitFor({ timeout: 5000 }).then(() => true, () => false)) falla('datos', 'la carga no aparece al volver a abrir la app');
const copiadas = await pagina.evaluate(async () => {
  const carpeta = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Copias')).getDirectoryHandle('Copias de seguridad');
  for await (const [, a] of carpeta.entries()) return (await new Response((await a.getFile()).stream().pipeThrough(new DecompressionStream('gzip'))).json()).datos.periodos.flatMap((p) => p.lineas).filter((l) => l.excluida).length;
  return 0;
});
if (copiadas !== 1) falla('copia', 'el último cambio no llegó a la copia al cerrar la app');
await app.close();
rmSync(datos, { recursive: true, force: true });
terminar('qa:escritorio', hallazgos, { json: o.json, medidas: { aperturas: 2 } });
