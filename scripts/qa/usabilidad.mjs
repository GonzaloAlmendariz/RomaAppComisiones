// Gate de usabilidad: reglas exigidas y un censo que informa sin fallar.
// Exigidas: tablas de 5 o más filas ordenables, deshabilitados con motivo,
// destructivos con variante de peligro, marcas de color con nombre cercano, un título por pantalla.

import { abrir, enParalelo, iniciar, opciones, rutas, terminar } from './comun.mjs';

function revisar() {
  const hallazgos = [];
  const censo = {};
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    return true;
  };
  const modal = document.querySelector('[aria-modal="true"]');
  const raiz = modal ?? document.body;

  // 1. Tablas de datos con 5 o más filas: ordenables.
  for (const t of raiz.querySelectorAll('table.tabla')) {
    if (!visible(t)) continue;
    const filas = t.querySelectorAll('tbody tr[data-index]').length;
    if (filas >= 5 && !t.querySelector('th[aria-sort]')) hallazgos.push({ tipo: 'tabla sin orden', detalle: `${t.getAttribute('aria-label')} tiene ${filas} filas y no se puede ordenar` });
  }

  // 2. Deshabilitados que dicen por qué.
  for (const b of raiz.querySelectorAll('button:disabled')) {
    if (!visible(b)) continue;
    const id = b.getAttribute('aria-describedby');
    const motivo = b.getAttribute('title') || (id && document.getElementById(id)?.textContent.trim());
    if (!motivo) hallazgos.push({ tipo: 'deshabilitado sin motivo', detalle: `«${(b.textContent || b.getAttribute('aria-label') || '').trim()}» está apagado sin decir por qué` });
  }

  // 3. Acciones destructivas con variante de peligro. Un botón que solo despliega su explicación no ejecuta nada.
  for (const b of raiz.querySelectorAll('button')) {
    const t = b.textContent.trim();
    if (/^(Excluir|Eliminar|Borrar)\b/i.test(t) && visible(b) && !b.hasAttribute('aria-expanded') && !/boton--peligro/.test(b.className)) {
      hallazgos.push({ tipo: 'destructivo sin peligro', detalle: `«${t}» no se distingue como acción destructiva` });
    }
  }

  // 4. Marcas de color chicas con nombre o cifra cerca.
  for (const m of raiz.querySelectorAll('.punto, .leyenda__muestra')) {
    if (!visible(m)) continue;
    const r = m.getBoundingClientRect();
    if (r.width > 20 || r.height > 20) continue;
    const cerca = (m.parentElement?.textContent ?? '').trim();
    if (!cerca) hallazgos.push({ tipo: 'color sin nombre', detalle: 'una marca de color no tiene nombre ni cifra al lado' });
  }

  // 5. Orientación: un título principal.
  const titulos = [...document.querySelectorAll('h1')].filter(visible);
  if (titulos.length !== 1) hallazgos.push({ tipo: 'orientación', detalle: `hay ${titulos.length} títulos principales (h1)` });

  // Censo: listas largas con filtro, vacíos con salida, nombres de botones.
  const tablas = [...raiz.querySelectorAll('table.tabla')].filter(visible);
  censo.listasLargasSinFiltro = tablas.filter((t) => t.querySelectorAll('tbody tr[data-index]').length >= 8
    && !document.querySelector('.filtro-segmentos, .filtro-lista, .filtro--busqueda')).length;
  censo.botonesSinNombre = [...raiz.querySelectorAll('button')].filter((b) => visible(b) && !(b.textContent.trim() || b.getAttribute('aria-label') || [...(b.labels ?? [])].some((l) => l.textContent.trim()))).length;
  if (censo.botonesSinNombre) hallazgos.push({ tipo: 'botón sin nombre', detalle: `${censo.botonesSinNombre} botón(es) sin nombre` });
  return { hallazgos, censo };
}

const o = opciones();
const navegador = await iniciar();
const hallazgos = [];
const censo = { listasLargasSinFiltro: 0 };
await enParalelo(rutas().filter((r) => !o.ruta || r.id === o.ruta), async (ruta) => {
  const { pagina, contexto, errores } = await abrir(navegador, ruta, { ancho: o.ancho ?? 1440, alto: o.alto ?? 900 });
  const r = await pagina.evaluate(revisar);
  censo.listasLargasSinFiltro += r.censo.listasLargasSinFiltro;
  const vistos = new Set();
  for (const h of r.hallazgos) {
    if (ruta.dialogo && h.tipo === 'orientación') continue; // el diálogo tiene su propio título
    if (vistos.has(h.detalle)) continue;
    vistos.add(h.detalle);
    hallazgos.push({ ...h, ruta: ruta.id });
  }
  for (const e of errores) hallazgos.push({ tipo: 'error de página', ruta: ruta.id, detalle: e.slice(0, 160) });
  await contexto.close();
});
await navegador.close();
console.log(`Censo (informa, no falla): listas largas sin filtro ${censo.listasLargasSinFiltro}; paleta de comandos y atajos de teclado: no existen todavía.`);
terminar('qa:usabilidad', hallazgos, { json: o.json, medidas: { rutas: rutas().length } });
