// Gate de carga sobre el build de producción: levanta «vite preview», abre cada ruta dos veces
// y mide las tareas largas de la segunda pasada. Tope: 150 ms por tarea.

import { spawn } from 'node:child_process';
import { lanzarChromium, opciones, rutas, terminar } from './comun.mjs';

const PUERTO = 4183;
const BASE = `http://localhost:${PUERTO}`;
const TOPE = 150;

const o = opciones();
const servidor = spawn('npx', ['vite', 'preview', '--port', String(PUERTO), '--strictPort'], { stdio: 'ignore' });
const cerrar = () => { try { servidor.kill(); } catch { /* ya cerrado */ } };
process.on('exit', cerrar);

let listo = false;
for (let i = 0; i < 40 && !listo; i += 1) {
  await new Promise((r) => setTimeout(r, 250));
  listo = await fetch(BASE).then((r) => r.ok).catch(() => false);
}
if (!listo) { console.error('No se pudo levantar el build con «vite preview». Corre antes «vite build».'); cerrar(); process.exit(2); }

const navegador = await lanzarChromium().catch((e) => { console.error(e.message); cerrar(); process.exit(2); });
const hallazgos = [];
const maximos = [];
// Además de las rutas normales, las pantallas más pesadas con el volumen de un periodo real.
const conVolumen = ['resumen', 'revisar', 'vendedores', 'vendedor-ventas', 'inicio'].map((id) => {
  const r = rutas().find((x) => x.id === id);
  return { ...r, id: `${id} (volumen real)`, url: `${r.url}${r.url.includes('?') ? '&' : '?'}volumen=real` };
});
for (const ruta of [...rutas(), ...conVolumen].filter((r) => !o.ruta || r.id === o.ruta || r.id.startsWith(`${o.ruta} `))) {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } });
  await contexto.addInitScript(() => {
    sessionStorage.setItem('romaapp:presentacion-vista', '1');
    localStorage.setItem('romaapp:bienvenida', 'vista');
    window.__tareas = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__tareas.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  });
  if (ruta.antes) await contexto.addInitScript(ruta.antes);
  const pagina = await contexto.newPage();
  const sep = ruta.url.includes('?') ? '&' : '?';
  const url = `${BASE}${ruta.url}${sep}periodo=${ruta.periodo ?? '2026-09'}`;
  await pagina.goto(url, { waitUntil: 'networkidle' });
  await pagina.waitForTimeout(600);
  await pagina.goto(url, { waitUntil: 'networkidle' }); // cuenta la segunda pasada
  if (ruta.preparar) await ruta.preparar(pagina);
  await pagina.waitForTimeout(1200);
  const tareas = await pagina.evaluate(() => window.__tareas);
  const max = Math.round(Math.max(0, ...tareas));
  maximos.push(`${ruta.id} ${max} ms`);
  if (max > TOPE) hallazgos.push({ tipo: 'tarea larga', ruta: ruta.id, detalle: `${max} ms (tope ${TOPE} ms)` });
  await contexto.close();
}
await navegador.close();
cerrar();
if (!o.json) console.log(`Tarea más larga por ruta: ${maximos.join(', ')}`);
terminar('qa:carga', hallazgos, { json: o.json, medidas: { rutas: maximos.length } });
