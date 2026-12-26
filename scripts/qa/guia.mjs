// Recorre la guía de uso: la lectura y la búsqueda, la práctica de cada tarea con «Siguiente», algunas
// haciendo en la app lo que pide cada paso, y un mes de práctica de punta a punta. Comprueba que la práctica no cambia los datos guardados.

import { abrir, iniciar, terminar } from './comun.mjs';
import { TAREAS_GUIA } from '../../src/lib/guia.js';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;

async function flujo(nombre, url, pasos, opciones = {}) {
  const comprobar = (que, bien, detalle = '') => {
    pruebas += 1;
    if (!bien) hallazgos.push({ tipo: 'guía', ruta: nombre, detalle: `${que}${detalle ? `. ${String(detalle).replace(/\s+/g, ' ').slice(0, 200)}` : ''}` });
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
const abrirTarea = async (p, tarea) => {
  const boton = p.locator('.guia__boton', { hasText: tarea.titulo });
  if (await boton.getAttribute('aria-expanded') === 'false') await boton.click();
};
const empezar = async (p, tarea) => { await abrirTarea(p, tarea); await p.getByRole('button', { name: 'Practicar con datos de ejemplo' }).click(); };

/** Todo lo que la app tiene escrito en el equipo. */
const guardadoEnElEquipo = (p) => p.evaluate(async () => {
  const local = Object.entries(localStorage).sort();
  const bd = await new Promise((ok, no) => { const r = indexedDB.open('romaapp', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const piezas = await new Promise((ok) => { const t = bd.transaction('piezas').objectStore('piezas').getAll(); t.onsuccess = () => ok(t.result); });
  bd.close();
  return JSON.stringify([local, piezas]);
});
const franja = (p) => p.locator('.franja-practica');

const conBotones = (tarea, ancho, alto) => flujo(`${tarea.id} a ${ancho}`, '/guia', async (p, comprobar) => {
  const antes = await guardadoEnElEquipo(p);
  await empezar(p, tarea);
  await franja(p).waitFor();
  for (let i = 0; i < tarea.pasos.length; i += 1) { await enPaso(p, tarea, i, comprobar); await siguiente(p); }
  await globo(p).getByText('Eso es todo').waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Salir de la práctica' }).click();
  await franja(p).waitFor({ state: 'detached' });
  await p.locator('.guia__pasos').waitFor();
  comprobar(`${tarea.id}: al salir vuelve a sus pasos`, await p.locator('.guia__pasos li').count() === tarea.pasos.length);
  comprobar(`${tarea.id}: la práctica no deja nada en el equipo`, (await guardadoEnElEquipo(p)) === antes);
}, { ancho, alto });

const tareaDe = (id) => TAREAS_GUIA.find((t) => t.id === id);

const haciendo = () => flujo('haciendo cada paso', '/guia', async (p, comprobar) => {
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
  await globo(p).getByRole('button', { name: 'Seguir practicando' }).waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Seguir practicando' }).click();
  await globo(p).waitFor({ state: 'detached' });
  comprobar('al seguir practicando no sale de la práctica', await franja(p).isVisible());
  await p.locator('.riel').getByRole('link', { name: 'Guía de uso' }).click();

  t = tareaDe('corregir-montos');
  await empezar(p, t);
  await enPaso(p, t, 0, comprobar);
  await p.getByRole('button', { name: 'Corregir montos' }).click();
  await enPaso(p, t, 1, comprobar);
  await p.getByLabel('Precio real', { exact: true }).fill('20');
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(500);
  comprobar('las flechas del formulario no mueven la práctica', (await p.locator('.driver-popover-progress-text').innerText()).includes('Paso 2'));
  await p.getByRole('button', { name: /^Guardar/ }).click();
  await globo(p).getByText('Eso es todo').waitFor();
});

const conDosPeriodos = () => flujo('un archivo con dos periodos', '/guia', async (p, comprobar) => {
  const t = tareaDe('varios-periodos');
  await empezar(p, t);
  await enPaso(p, t, 0, comprobar);
  await p.getByRole('button', { name: 'Usar un ejemplo con dos periodos' }).click();
  await enPaso(p, t, 1, comprobar);
  comprobar('el archivo se reparte entre dos periodos', await p.locator('[data-recorrido="carga-periodos"]').getByRole('switch', { checked: true }).count() === 2);
  await siguiente(p);
  await enPaso(p, t, 2, comprobar);
});

const conAusentes = () => flujo('una venta que ya no viene en el archivo', '/guia', async (p, comprobar) => {
  const t = tareaDe('ventas-ausentes');
  await empezar(p, t);
  await enPaso(p, t, 0, comprobar);
  comprobar('propone pasarla a Por revisar', await p.locator('[data-recorrido="carga-ausentes"]').getByText('quedan en Por revisar').count() === 1);
  await siguiente(p);
  await enPaso(p, t, 1, comprobar);
  await p.getByRole('button', { name: /^Cargar \d+ ventas en 2 periodos/ }).click();
  await enPaso(p, t, 2, comprobar);
  comprobar('la venta queda en Por revisar con su observación', await p.locator('tbody').getByText('Ausente en el archivo').count() === 1);
});

const pregunta = (p) => p.getByLabel('¿Qué quieres hacer?');
const region = (p, nombre) => p.getByRole('region', { name: nombre, exact: true });

const inicio = () => flujo('pregunta del Inicio', '/inicio', async (p, comprobar) => {
  await pregunta(p).fill('salió de vacaciones');
  await p.keyboard.press('Enter');
  await region(p, 'Ajustar la cuota por días trabajados').waitFor();
  comprobar('la pregunta llega escrita a la guía', await pregunta(p).inputValue() === 'salió de vacaciones');
});

const preguntar = () => flujo('preguntar', '/guia', async (p, comprobar) => {
  const antes = await guardadoEnElEquipo(p);
  await pregunta(p).pressSequentially('salió de vacaciones');
  await region(p, 'Ajustar la cuota por días trabajados').waitFor();
  const t = tareaDe('dias-trabajados');
  comprobar('una pregunta clara muestra los pasos', await p.locator('.guia__pasos').first().locator('li').count() === t.pasos.length && !(await franja(p).count()));
  await pregunta(p).fill('cambiar mi nombre');
  await region(p, '¿Cuál de estas quieres hacer?').waitFor();
  comprobar('con dudas pregunta entre tres como máximo', await p.locator('.guia__boton').count() <= 3 && await p.getByText('Más probable').count() === 1);
  await pregunta(p).fill('me equivoqué en un precio'); // el ejemplo que muestra el campo
  await region(p, '¿Cuál de estas quieres hacer?').getByText(tareaDe('cambiar-producto').titulo).waitFor();
  comprobar('ofrece corregir la venta, el producto o deshacer', await region(p, '¿Cuál de estas quieres hacer?').locator('.guia__boton').count() === 3);
  comprobar('la guía no cambia nada en el equipo', (await guardadoEnElEquipo(p)) === antes);
  await pregunta(p).fill('qwerty');
  await region(p, 'No entendí qué quieres hacer').waitFor();
  await p.getByRole('button', { name: 'Anotar lo que falta en la guía' }).click();
  await region(p, 'Lo que falta en la guía').getByText('qwerty').waitFor();
  comprobar('sin respuesta sigue la lista completa', await p.locator('.guia__boton').count() === TAREAS_GUIA.length);
  await p.reload();
  await region(p, 'Lo que falta en la guía').getByText('qwerty').waitFor();
  await p.getByRole('button', { name: 'Borrar la lista' }).click();
  comprobar('lo anotado se puede borrar', !(await region(p, 'Lo que falta en la guía').count()));
});

/** Desde una venta abierta: va primero lo que le corresponde, y los pasos se muestran sobre esa misma venta. */
const conSusDatos = () => flujo('con los datos propios', '/revisar?obs=SIN_COMISION_CONFIGURADA', async (p, comprobar) => {
  await p.locator('tbody tr[data-index="0"]').click();
  await p.locator('.inspector').waitFor();
  const venta = new URL(p.url()).searchParams.get('linea');
  const antes = await guardadoEnElEquipo(p);
  await p.locator('.riel').getByRole('link', { name: 'Guía de uso' }).click();
  await region(p, 'Para lo que haces en Por revisar').waitFor();
  comprobar('primero va la tarea de la venta abierta', (await p.locator('.guia__boton').first().innerText()).includes(tareaDe('corregir-montos').titulo));
  await p.locator('.guia__boton').first().click();
  await p.getByRole('button', { name: 'Mostrar en la app' }).click();
  await enPaso(p, tareaDe('corregir-montos'), 0, comprobar);
  comprobar('señala la misma venta, sin entrar a la práctica', new URL(p.url()).searchParams.get('linea') === venta && !(await franja(p).count()));
  await siguiente(p);
  await enPaso(p, tareaDe('corregir-montos'), 1, comprobar);
  await siguiente(p);
  await globo(p).getByText('Eso es todo').waitFor();
  await p.waitForTimeout(550);
  await globo(p).getByRole('button', { name: 'Terminar' }).click();
  await globo(p).waitFor({ state: 'detached' });
  comprobar('mostrar los pasos no cambia los datos', (await guardadoEnElEquipo(p)) === antes);

  // Al abrir a un vendedor, los pasos siguen con ese y no con otro.
  await p.goto(`${new URL(p.url()).origin}/guia?tarea=dias-trabajados`);
  await p.getByRole('button', { name: 'Mostrar en la app' }).click();
  await enPaso(p, tareaDe('dias-trabajados'), 0, comprobar);
  await p.locator('tbody tr[data-index="2"]').click();
  await enPaso(p, tareaDe('dias-trabajados'), 1, comprobar);
  const elegido = new URL(p.url()).pathname;
  comprobar('con un vendedor elegido no hay ejemplo', !(await p.locator('.recorrido__ejemplo').count()));
  await siguiente(p);
  await enPaso(p, tareaDe('dias-trabajados'), 2, comprobar);
  comprobar('los pasos siguen con el vendedor elegido', new URL(p.url()).pathname === elegido);
  await p.goto(`${new URL(p.url()).origin}/guia?tarea=dias-trabajados`);
  await p.getByRole('button', { name: 'Mostrar en la app' }).click();
  await enPaso(p, tareaDe('dias-trabajados'), 0, comprobar);
  await siguiente(p);
  await p.locator('.recorrido__ejemplo').waitFor();

  // Lo que todavía no se puede hacer dice por qué.
  await p.goto(`${new URL(p.url()).origin}/guia?tarea=cerrar-periodo`);
  await p.getByText('Todavía quedan ventas con observación.').waitFor();
  comprobar('sin poder hacerse, no ofrece mostrarla', !(await p.getByRole('button', { name: 'Mostrar en la app' }).count()));
});

/** Todas las tareas que se pueden hacer con los datos a la vista, de principio a fin y sin cambiarlos. */
const mostrarTodas = () => flujo('mostrar todas', '/guia', async (p, comprobar) => {
  const antes = await guardadoEnElEquipo(p);
  for (const t of TAREAS_GUIA) {
    await p.goto(`${new URL(p.url()).origin}/guia?tarea=${t.id}`);
    await p.locator('.guia__pasos').waitFor();
    const mostrar = p.getByRole('button', { name: 'Mostrar en la app' });
    if (!(await mostrar.count())) continue;
    await mostrar.click();
    for (let i = 0; i < t.pasos.length; i += 1) {
      await p.locator('.driver-popover-progress-text', { hasText: `Paso ${i + 1} de ${t.pasos.length}` }).waitFor();
      await p.waitForTimeout(450);
      await siguiente(p);
    }
    await globo(p).getByText('Eso es todo').waitFor();
  }
  comprobar('mostrar los pasos no cambia los datos', (await guardadoEnElEquipo(p)) === antes);
});

const cambioDeDatos = () => flujo('cambio de datos', '/guia?tarea=revisar-venta', async (p, comprobar) => {
  // Mientras algo del telón deja ver la pantalla, los datos que se ven no cambian.
  await p.evaluate(() => {
    window.__cambios = [];
    let antes = Boolean(document.querySelector('.franja-practica'));
    const mirar = () => {
      const ahora = Boolean(document.querySelector('.franja-practica'));
      if (ahora !== antes) {
        const hoja = document.querySelector('.telon__hoja')?.getBoundingClientRect();
        window.__cambios.push(Boolean(hoja && hoja.left <= 1 && hoja.right >= innerWidth - 1));
        antes = ahora;
      }
      requestAnimationFrame(mirar);
    };
    mirar();
  });
  const telon = p.locator('.telon');
  await p.getByRole('button', { name: 'Practicar con datos de ejemplo' }).click();
  await telon.getByText('Datos de ejemplo', { exact: true }).waitFor();
  await telon.waitFor({ state: 'detached' });
  await globo(p).waitFor();
  await globo(p).locator('.driver-popover-close-btn').click();
  await franja(p).getByRole('button', { name: 'Salir de la práctica' }).dblclick();
  await telon.getByText('Están como los dejaste.', { exact: true }).waitFor();
  await telon.waitFor({ state: 'detached' });
  comprobar('los datos cambian solo con la pantalla cubierta', (await p.evaluate(() => window.__cambios)).join() === 'true,true');
  comprobar('al volver, la guía sigue en la misma tarea', p.url().includes('tarea=revisar-venta') && !(await franja(p).count()));
}, { movimiento: 'no-preference' });

const decidirTodo = async (p) => {
  const pendientes = p.locator('.riel__contador');
  for (let i = 0; i < 20 && await pendientes.count(); i += 1) {
    // Excluir una venta puede dejar por revisar otra del mismo cliente: el contador no siempre baja, pero la venta abierta cambia.
    const estado = () => [document.querySelector('.riel__contador')?.getAttribute('aria-label'), new URL(window.location.href).searchParams.get('linea')].join();
    const antes = await p.evaluate(estado);
    await p.locator('.inspector').getByRole('button', { name: 'Excluir venta' }).click();
    await p.waitForFunction((a) => [document.querySelector('.riel__contador')?.getAttribute('aria-label'), new URL(window.location.href).searchParams.get('linea')].join() !== a, antes);
  }
};

/** Con datos propios ya guardados: un mes completo en la práctica no los toca, ni al recargar la página. */
const mesCompleto = () => flujo('un mes completo', '/revisar?obs=BAJO_PRECIO_MINIMO', async (p, comprobar) => {
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  const propios = await p.locator('.riel__contador').getAttribute('aria-label');
  await p.locator('.riel').getByRole('link', { name: 'Guía de uso' }).click();
  const antes = await guardadoEnElEquipo(p);
  await empezar(p, tareaDe('cargar-ventas'));
  await globo(p).waitFor();
  comprobar('el aviso de los datos propios no pasa a la práctica', !(await p.locator('.aviso').count()));
  await p.waitForTimeout(550);
  await p.locator('.driver-popover-close-btn').click();

  await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Dejar en consulta' }).click();
  await p.getByLabel('Pregunta', { exact: true }).fill('Borrador de práctica');
  await p.reload();
  await franja(p).waitFor();
  comprobar('al recargar sigue en la práctica', (await p.locator('.riel__contador').getAttribute('aria-label')) === '12 pendientes');
  comprobar('un borrador de la práctica no se escribe en el equipo', !(await guardadoEnElEquipo(p)).includes('Borrador de práctica'));

  await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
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

  await p.locator('.riel').getByRole('link', { name: 'Guía de uso' }).click();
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
const trabajos = [haciendo, conDosPeriodos, conAusentes, inicio, preguntar, conSusDatos, mostrarTodas, cambioDeDatos, mesCompleto, copias, ...TAREAS_GUIA.filter((t) => !t.sinPractica).flatMap((t) => [() => conBotones(t, 1440, 900), () => conBotones(t, 1180, 720)])];
await Promise.all(Array.from({ length: 4 }, async () => { while (trabajos.length) await trabajos.shift()(); }));
await navegador.close();
terminar('qa:guia', hallazgos, { medidas: { comprobaciones: pruebas } });
