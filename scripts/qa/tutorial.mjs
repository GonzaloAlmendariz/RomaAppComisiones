// Recorre el tutorial: cada tarea completa con «Siguiente», algunas haciendo en la app lo que pide cada
// paso, y la práctica de punta a punta. Comprueba que la práctica no cambia los datos guardados.

import { abrir, iniciar, terminar } from './comun.mjs';
import { TAREAS_TUTORIAL } from '../../src/lib/tutorial.js';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;

async function flujo(nombre, url, pasos, opciones = {}) {
  const comprobar = (que, bien, detalle = '') => {
    pruebas += 1;
    if (!bien) hallazgos.push({ tipo: 'tutorial', ruta: nombre, detalle: `${que}${detalle ? `. ${String(detalle).replace(/\s+/g, ' ').slice(0, 200)}` : ''}` });
  };
  const { contexto, pagina, errores } = await abrir(navegador, { url, antes: opciones.antes }, opciones);
  pagina.setDefaultTimeout(6000);
  try { await pasos(pagina, comprobar); } catch (e) { comprobar('el flujo termina', false, e.message); }
  comprobar('sin errores', !errores.length, errores.join(' | '));
  await contexto.close();
}

const globo = (p) => p.locator('.driver-popover');
async function enPaso(p, tarea, i, comprobar) {
  const { pasos } = tarea;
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

/** Todo lo que la app tiene escrito en el equipo, salvo qué tareas se vieron. */
const guardadoEnElEquipo = (p) => p.evaluate(async () => {
  const local = Object.entries(localStorage).filter(([k]) => k !== 'romaapp:tutorial').sort();
  const bd = await new Promise((ok, no) => { const r = indexedDB.open('romaapp', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const piezas = await new Promise((ok) => { const t = bd.transaction('piezas').objectStore('piezas').getAll(); t.onsuccess = () => ok(t.result); });
  bd.close();
  return JSON.stringify([local, piezas]);
});
const franja = (p) => p.locator('.franja-practica');

const conBotones = (tarea, ancho, alto) => flujo(`${tarea.id} a ${ancho}`, '/tutorial', async (p, comprobar) => {
  const antes = await guardadoEnElEquipo(p);
  await empezar(p, tarea);
  await franja(p).waitFor();
  for (let i = 0; i < tarea.pasos.length; i += 1) { await enPaso(p, tarea, i, comprobar); await siguiente(p); }
  await globo(p).getByText(`Ya viste "${tarea.titulo}"`).waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Terminar' }).click();
  await globo(p).waitFor({ state: 'detached' });
  // El último paso puede dejar abierto el panel donde se hace la tarea.
  if (await p.locator('.panel').count()) { await p.keyboard.press('Escape'); await p.locator('.panel').waitFor({ state: 'detached' }); }
  if (await p.locator('.selector-periodo__lista').count()) await p.keyboard.press('Escape');
  await p.locator('.riel').getByRole('link', { name: 'Tutorial' }).click();
  await p.getByText(`1 de ${TAREAS_TUTORIAL.length} tareas vistas`).waitFor();
  await franja(p).getByRole('button', { name: 'Salir de la práctica' }).click();
  await franja(p).waitFor({ state: 'detached' });
  comprobar(`${tarea.id}: la práctica no deja nada en el equipo`, (await guardadoEnElEquipo(p)) === antes);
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

const decidirTodo = async (p) => {
  const pendientes = p.locator('.riel__contador');
  for (let i = 0; i < 12 && await pendientes.count(); i += 1) {
    const antes = await pendientes.getAttribute('aria-label');
    await p.locator('.inspector').getByRole('button', { name: 'Excluir venta' }).click();
    await p.waitForFunction((a) => document.querySelector('.riel__contador')?.getAttribute('aria-label') !== a, antes);
  }
};

/** Con datos propios ya guardados: un mes completo en la práctica no los toca, ni al recargar la página. */
const mesCompleto = () => flujo('un mes completo', '/revisar?obs=BAJO_PRECIO_MINIMO', async (p, comprobar) => {
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  const propios = await p.locator('.riel__contador').getAttribute('aria-label');
  await p.locator('.riel').getByRole('link', { name: 'Tutorial' }).click();
  const antes = await guardadoEnElEquipo(p);
  await p.getByRole('button', { name: 'Empezar', exact: true }).click();
  await globo(p).waitFor();
  comprobar('el aviso de los datos propios no pasa a la práctica', !(await p.locator('.aviso').count()));
  await p.waitForTimeout(550);
  await p.locator('.driver-popover-close-btn').click();

  await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Dejar en consulta' }).click();
  await p.getByLabel('Pregunta', { exact: true }).fill('Borrador de práctica');
  await p.reload();
  await franja(p).waitFor();
  comprobar('al recargar sigue en la práctica', (await p.locator('.riel__contador').getAttribute('aria-label')) === '9 pendientes');
  comprobar('un borrador de la práctica no se escribe en el equipo', !(await guardadoEnElEquipo(p)).includes('Borrador de práctica'));

  await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
  await p.locator('tbody tr[data-index="0"]').click();
  await decidirTodo(p);
  await p.locator('.riel').getByRole('link', { name: 'Reportes' }).click();
  await p.getByRole('button', { name: 'Enviar a visto bueno' }).click();
  const registrar = p.getByRole('button', { name: /^Registrar visto bueno de/ });
  await registrar.first().waitFor();
  while (await registrar.count()) { const n = await registrar.count(); await registrar.first().click(); await p.waitForFunction((x) => document.querySelectorAll('[aria-label^="Registrar visto bueno de"]').length < x, n); }
  await p.getByRole('button', { name: 'Cerrar periodo' }).click();
  await p.locator('.panel').getByRole('button', { name: 'Cerrar periodo' }).click();
  await p.getByRole('button', { name: 'Reabrir periodo' }).waitFor();
  comprobar('el mes de práctica se puede revisar, responder y cerrar', true);

  await p.locator('.riel').getByRole('link', { name: 'Tutorial' }).click();
  await empezar(p, tareaDe('revisar-venta'));
  await enPaso(p, tareaDe('revisar-venta'), 0, comprobar);
  await p.locator('.driver-popover-close-btn').click();
  await franja(p).getByRole('button', { name: 'Volver a empezar' }).click();
  await p.locator('.aviso', { hasText: 'volvió al inicio' }).waitFor();
  await franja(p).getByRole('button', { name: 'Salir de la práctica' }).click();
  await franja(p).waitFor({ state: 'detached' });
  comprobar('al salir están los datos propios', (await p.locator('.riel__contador').getAttribute('aria-label')) === propios);
  comprobar('lo guardado no cambió', (await guardadoEnElEquipo(p)) === antes);
});

const copias = () => flujo('sin copias de la práctica', '/configuracion/datos', async (p, comprobar) => {
  for (const nombre of ['Elegir carpeta', 'Descargar copia', 'Restaurar una copia']) comprobar(`"${nombre}" está apagado`, await p.getByRole('button', { name: nombre }).isDisabled());
}, { antes: () => sessionStorage.setItem('romaapp:practica', '{}') });

// De a cuatro, para no agotar el equipo.
const trabajos = [haciendo, inicio, mesCompleto, copias, ...TAREAS_TUTORIAL.flatMap((t) => [() => conBotones(t, 1440, 900), () => conBotones(t, 1180, 720)])];
await Promise.all(Array.from({ length: 4 }, async () => { while (trabajos.length) await trabajos.shift()(); }));
await navegador.close();
terminar('qa:tutorial', hallazgos, { medidas: { comprobaciones: pruebas } });
