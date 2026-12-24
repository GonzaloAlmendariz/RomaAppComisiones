// Recorre el tutorial: cada tarea completa con «Siguiente», sin cambiar datos, y algunas haciendo
// en la app lo que pide cada paso. Usa los datos de demostración.

import { abrir, iniciar, terminar } from './comun.mjs';
import { calcularPeriodo } from '../../src/domain/calculo.js';
import { datosDemo } from '../../src/domain/demo.js';
import { contextoTutorial, pasosDe, TAREAS_TUTORIAL } from '../../src/lib/tutorial.js';

const datos = datosDemo();
const periodo = datos.periodos.at(-1);
const c = contextoTutorial({ datos, periodo, calculo: calcularPeriodo(datos, periodo) });
const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;

async function flujo(nombre, url, pasos, opciones = {}) {
  const comprobar = (que, bien, detalle = '') => {
    pruebas += 1;
    if (!bien) hallazgos.push({ tipo: 'tutorial', ruta: nombre, detalle: `${que}${detalle ? `. ${String(detalle).replace(/\s+/g, ' ').slice(0, 200)}` : ''}` });
  };
  const { contexto, pagina, errores } = await abrir(navegador, { url, periodo: opciones.periodo }, opciones);
  pagina.setDefaultTimeout(6000);
  try { await pasos(pagina, comprobar); } catch (e) { comprobar('el flujo termina', false, e.message); }
  comprobar('sin errores', !errores.length, errores.join(' | '));
  await contexto.close();
}

const globo = (p) => p.locator('.driver-popover');
async function enPaso(p, tarea, i, comprobar) {
  const pasos = pasosDe(tarea, c);
  await p.locator('.driver-popover-progress-text', { hasText: `Paso ${i + 1} de ${pasos.length}` }).waitFor();
  await globo(p).locator('.recorrido__tarea', { hasText: tarea.titulo }).waitFor();
  await p.waitForTimeout(550); // termina el desplazamiento del resalte
  const { en, dentro } = await p.evaluate((buscado) => {
    const g = document.querySelector('.driver-popover').getBoundingClientRect();
    const activo = document.querySelector('.driver-active-element');
    return { en: activo?.matches(`[data-recorrido="${buscado}"]`) || Boolean(activo?.querySelector(`[data-recorrido="${buscado}"]`)), dentro: g.left >= 0 && g.top >= 0 && g.right <= innerWidth && g.bottom <= innerHeight };
  }, pasos[i].en);
  comprobar(`${tarea.id}, paso ${i + 1}: señala su elemento`, en);
  comprobar(`${tarea.id}, paso ${i + 1}: el texto cabe en la ventana`, dentro);
}
const siguiente = (p) => p.locator('.driver-popover-next-btn').click();
const empezar = (p, tarea) => p.locator('.tutorial__tareas').getByRole('button', { name: tarea.titulo }).click();

const conBotones = (tarea, ancho, alto) => flujo(`${tarea.id} a ${ancho}`, '/tutorial', async (p, comprobar) => {
  const pendientes = () => p.locator('.riel__contador').getAttribute('aria-label');
  const antes = await pendientes();
  await empezar(p, tarea);
  for (let i = 0; i < pasosDe(tarea, c).length; i += 1) { await enPaso(p, tarea, i, comprobar); await siguiente(p); }
  await globo(p).getByText(`Ya viste "${tarea.titulo}"`).waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Terminar' }).click();
  await globo(p).waitFor({ state: 'detached' });
  comprobar(`${tarea.id}: no cambia datos`, (await pendientes()) === antes && !(await p.locator('.aviso').count()));
  // El último paso puede dejar abierto el panel donde se hace la tarea.
  if (await p.locator('.panel').count()) { await p.keyboard.press('Escape'); await p.locator('.panel').waitFor({ state: 'detached' }); }
  if (await p.locator('.selector-periodo__lista').count()) await p.keyboard.press('Escape');
  await p.locator('.riel').getByRole('link', { name: 'Tutorial' }).click();
  await p.getByText(`1 de ${TAREAS_TUTORIAL.length} tareas vistas`).waitFor();
}, { ancho, alto });

const tareaDe = (id) => TAREAS_TUTORIAL.find((t) => t.id === id);

const haciendo = () => flujo('haciendo cada paso', '/tutorial', async (p, comprobar) => {
  let t = tareaDe('cargar-ventas');
  await empezar(p, t);
  await enPaso(p, t, 0, comprobar);
  await p.getByRole('button', { name: 'Usar un archivo de ejemplo' }).click();
  await enPaso(p, t, 1, comprobar);
  await siguiente(p);
  await enPaso(p, t, 2, comprobar);
  await p.getByRole('button', { name: 'Cargar 5 ventas' }).click();
  await enPaso(p, t, 3, comprobar);
  comprobar('la carga de ejemplo se guarda', (await p.locator('.aviso').innerText()).includes('4 ventas nuevas'));
  await siguiente(p);
  await globo(p).getByRole('button', { name: 'Ver la siguiente' }).waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Ver la siguiente' }).click();
  await enPaso(p, tareaDe('actualizar-precios'), 0, comprobar);
  await p.keyboard.press('Escape');
  await globo(p).waitFor({ state: 'detached' });
  await p.locator('.riel').getByRole('link', { name: 'Tutorial' }).click();

  t = tareaDe('corregir-montos');
  await empezar(p, t);
  await enPaso(p, t, 0, comprobar);
  await p.getByRole('button', { name: 'Corregir montos' }).click();
  await enPaso(p, t, 1, comprobar);
  await p.getByLabel('Precio real', { exact: true }).fill('20');
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(500);
  comprobar('las flechas del formulario no mueven el tutorial', (await p.locator('.driver-popover-progress-text').innerText()).includes('Paso 2'));
  await p.getByRole('button', { name: /^Guardar/ }).click();
  await globo(p).getByText('Ya viste "Corregir').waitFor();
});

const inicio = () => flujo('aviso del Inicio', '/inicio', async (p, comprobar) => {
  const aviso = p.locator('.aviso-tutorial');
  await aviso.getByRole('button', { name: 'Cargar las ventas de SIEERP' }).click();
  await enPaso(p, tareaDe('cargar-ventas'), 0, comprobar);
  await p.locator('.driver-popover-close-btn').click();
  await p.locator('.riel').getByRole('link', { name: 'Inicio' }).click();
  await aviso.getByRole('button', { name: 'Ocultar' }).click();
  comprobar('el aviso se oculta', !(await aviso.count()));
  await p.reload();
  await p.locator('h1').waitFor();
  comprobar('sigue oculto al volver a abrir', !(await aviso.count()));
});

const cerrado = () => flujo('periodo cerrado', '/tutorial', async (p, comprobar) => {
  const boton = p.locator('.tutorial__tareas').getByRole('button', { name: 'Cargar las ventas de SIEERP' });
  comprobar('una tarea que cambia datos está apagada y dice por qué', (await boton.isDisabled()) && (await boton.innerText()).includes('está cerrado'));
}, { periodo: '2026-08' });

// De a cuatro, para no agotar el equipo.
const trabajos = [haciendo, inicio, cerrado, ...TAREAS_TUTORIAL.flatMap((t) => [() => conBotones(t, 1440, 900), () => conBotones(t, 1180, 720)])];
await Promise.all(Array.from({ length: 4 }, async () => { while (trabajos.length) await trabajos.shift()(); }));
await navegador.close();
terminar('qa:tutorial', hallazgos, { medidas: { comprobaciones: pruebas } });
