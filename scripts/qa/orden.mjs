// Gate de orden: la estructura que comparten las pantallas. El encabezado no cambia de lugar, los filtros
// caben en una fila, las columnas siguen el mismo orden y los textos comparten el borde de su tarjeta.

import { abrir, iniciar, rutas, terminar } from './comun.mjs';

const TAMANOS = [[1440, 900], [1366, 768], [1180, 720], [1920, 1080]];
const TOLERANCIA = 1.5;
const navegador = await iniciar();
const hallazgos = [];
let medidas = 0;

async function medir(tol) {
  const fallas = [];
  const caja = (e) => e.getBoundingClientRect();
  const visible = (e) => e.checkVisibility({ visibilityProperty: true }) && caja(e).width > 1;
  // Borde izquierdo del primer texto de un elemento.
  const texto = (e) => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() && !n.parentElement.closest('.solo-lectores, .avatar') ? 1 : 2) });
    const n = w.nextNode();
    if (!n) return null;
    const r = document.createRange(); r.selectNodeContents(n);
    return r.getBoundingClientRect().left;
  };

  for (const barra of [...document.querySelectorAll('.barra-vista')].filter(visible)) {
    const hijos = [...barra.children].filter(visible);
    const centros = hijos.map((h) => caja(h).top + caja(h).height / 2);
    if (Math.max(...centros) - Math.min(...centros) > 2) fallas.push('la barra de la lista ocupa más de una fila');
    const fuera = hijos.find((h) => caja(h).right > caja(barra).right + tol);
    if (fuera) fallas.push(`la barra de la lista no cabe: «${fuera.textContent.trim().slice(0, 30)}»`);
    const altos = [...barra.querySelectorAll('.filtro-lista__boton, .filtro-segmentos, .filtro--busqueda, .boton')].filter(visible).map((e) => Math.round(caja(e).height));
    if (new Set(altos).size > 1) fallas.push(`controles de la barra con altos distintos: ${[...new Set(altos)].join(', ')}`);
  }

  for (const tabla of [...document.querySelectorAll('.tabla')].filter(visible)) {
    const nombre = tabla.getAttribute('aria-label');
    // Las filas se dibujan al desplazarse: un texto largo más abajo también puede ensanchar la tabla.
    const marco = tabla.parentElement;
    let corte = 0;
    for (const parte of [0, 0.25, 0.5, 0.75, 1]) {
      marco.scrollTop = parte * (marco.scrollHeight - marco.clientHeight);
      await new Promise((listo) => { requestAnimationFrame(() => requestAnimationFrame(listo)); });
      corte = Math.max(corte, marco.scrollWidth - marco.clientWidth);
    }
    marco.scrollTop = 0;
    if (corte > 1) fallas.push(`«${nombre}» se corta ${corte} px a la derecha`);
    if (tabla.matches('.tabla--montos')) continue;
    // Montos juntos, sin una columna de texto en medio; la acción, al final.
    const columnas = [...tabla.querySelectorAll('thead th')].filter(visible).map((t) => ({ t, fin: t.matches('.fin') && !t.querySelector(':scope > .solo-lectores') }));
    const cambios = columnas.filter((c, i) => i && c.fin !== columnas[i - 1].fin).length;
    if (cambios > 2) fallas.push(`«${nombre}» mezcla columnas de texto y de montos`);
    // Cada título termina o empieza donde sus datos.
    const fila = tabla.querySelector('tbody tr:not([aria-hidden])');
    [...tabla.querySelectorAll('thead th')].forEach((t, i) => {
      const celda = fila?.children[i];
      if (!celda || !visible(t) || t.querySelector(':scope > .solo-lectores')) return;
      if (t.matches('.fin') !== celda.matches('.fin')) fallas.push(`«${nombre}», ${t.textContent.trim()}: el título y sus datos se alinean distinto`);
    });
  }

  for (const region of [...document.querySelectorAll('.region')].filter(visible)) {
    const titulo = region.querySelector('.region__titulo');
    if (!titulo) continue;
    for (const lista of region.querySelectorAll('.liq, .barras, .tareas, .pasos-liquidacion')) {
      const dentro = lista.matches('.tareas, .pasos-liquidacion') ? caja(lista).left : texto(lista);
      if (dentro !== null && Math.abs(dentro - texto(titulo)) > tol) fallas.push(`«${titulo.textContent}»: el contenido empieza a ${Math.round(dentro - texto(titulo))} px de su título`);
    }
  }

  // Tarjetas de una misma fila: cifras y gráficos a la misma altura.
  for (const fila of [...document.querySelectorAll('.tablero--tres, .franja')].filter(visible)) {
    const tarjetas = [...fila.children];
    if (new Set(tarjetas.map((t) => Math.round(caja(t).top))).size > 1) continue; // apiladas en una ventana angosta
    for (const i of [0, 1]) {
      const altos = tarjetas.map((t) => t.children[i]).filter(Boolean).map((e) => Math.round(caja(e).top));
      if (Math.max(...altos) - Math.min(...altos) > tol) fallas.push(`tarjetas con ${i ? 'gráficos' : 'cifras'} a distinta altura`);
    }
  }

  // En una ventana ancha las tarjetas llegan al borde derecho de la página, igual que el encabezado.
  for (const pagina of [...document.querySelectorAll('.pagina--tablero, .pagina--documento, .config__documento')].filter(visible)) {
    const hijos = [...pagina.children].filter(visible);
    const estilo = getComputedStyle(pagina);
    const borde = caja(pagina).left + pagina.clientLeft + pagina.clientWidth - parseFloat(estilo.paddingRight);
    const hueco = borde - Math.max(...hijos.filter((h) => !h.matches('.encabezado')).map((h) => caja(h).right));
    if (hijos.length > 1 && hueco > tol) fallas.push(`queda un hueco de ${Math.round(hueco)} px a la derecha de las tarjetas`);
  }

  // Columnas de una misma fila: terminan a la misma altura, sin un hueco debajo de la más corta.
  for (const fila of [...document.querySelectorAll('.tablero--siete-cinco')].filter(visible)) {
    const columnas = [...fila.children].filter(visible);
    if (new Set(columnas.map((c) => Math.round(caja(c).top))).size > 1) continue; // apiladas en una ventana angosta
    for (const c of columnas) {
      const ultima = c.matches('.columna') ? [...c.children].filter(visible).at(-1) : c;
      const hueco = caja(fila).bottom - caja(ultima).bottom;
      if (hueco > tol) fallas.push(`queda un hueco de ${Math.round(hueco)} px debajo de una columna`);
    }
  }

  // Una tabla sin filas ni mensaje se ve como una pantalla a medias.
  for (const tabla of [...document.querySelectorAll('.tabla')].filter(visible)) {
    if (!tabla.querySelector('tbody tr')) fallas.push(`«${tabla.getAttribute('aria-label')}» está vacía y no lo dice`);
  }

  const ayuda = document.querySelector('.encabezado .boton--ayuda');
  const arriba = caja(document.querySelector('.principal')).top; // en la práctica hay una franja encima
  return { fallas: [...new Set(fallas)], ayuda: ayuda && [Math.round(caja(ayuda).right), Math.round(caja(ayuda).top - arriba + (ayuda.closest('.pagina')?.scrollTop ?? 0))] };
}

const lista = rutas().filter((r) => !r.dialogo);
const [,, ...solo] = process.argv;
const pendientes = TAMANOS.flatMap(([ancho, alto]) => lista.filter((r) => !solo.length || solo.includes(r.id)).map((ruta) => ({ ruta, ancho, alto })));
const ayudas = new Map(TAMANOS.map(([a]) => [a, []]));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let t = pendientes.shift(); t; t = pendientes.shift()) {
    const { ruta, ancho, alto } = t;
    const { pagina, contexto } = await abrir(navegador, ruta, { ancho, alto });
    const r = await pagina.evaluate(medir, TOLERANCIA);
    medidas += 1;
    r.fallas.forEach((detalle) => hallazgos.push({ tipo: 'orden', ruta: ruta.id, viewport: ancho, detalle }));
    if (r.ayuda) ayudas.get(ancho).push({ id: ruta.id, lugar: r.ayuda });
    await contexto.close();
  }
}));
for (const [ancho, vistas] of ayudas) {
  const cuenta = {};
  vistas.forEach((v) => { cuenta[v.lugar] = (cuenta[v.lugar] ?? 0) + 1; });
  const comun = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0]?.split(',').map(Number);
  vistas.filter((v) => v.lugar.some((x, i) => Math.abs(x - comun[i]) > TOLERANCIA))
    .forEach((v) => hallazgos.push({ tipo: 'orden', ruta: v.id, viewport: ancho, detalle: `«Ver recorrido» está en ${v.lugar}, no en ${comun}` }));
}
await navegador.close();
terminar('qa:orden', hallazgos, { medidas: { vistas: medidas } });
