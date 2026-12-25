// Gate de textos. Dos modos:
//   --modo jerga   palabras vetadas por el glosario (docs/glosario.md), con motivo y reemplazo
//   --modo textos  signos que la redacción no usa (·, —, →, …, punto y coma, comillas angulares o
//                  inglesas) y valores rotos (undefined, NaN, null)
// Revisa texto visible, aria-label, title, placeholder y los nombres de los botones de icono.

import { abrir, enParalelo, iniciar, opciones, rutas, terminar } from './comun.mjs';

// Límites de palabra que entienden tildes y eñes (\b de JavaScript no las considera letras).
const palabra = (fuente) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${fuente})(?![\\p{L}\\p{N}])`, 'iu');
const VETADAS = [
  [palabra('l[ií]neas? de venta'), 'venta'],
  [palabra('l[ií]neas?(?! de producto)'), 'venta (o «línea de producto» si es la categoría)'],
  [palabra('[ií]tems?'), 'venta o producto'],
  [palabra('registros?'), 'venta, vendedor o producto'],
  [palabra('dashboard'), 'Resumen del periodo'],
  [palabra('dataset|snapshot|sync|workflow|pipeline|motor'), 'palabra del negocio'],
  [palabra('import(?:ar|aci[oó]n)|upload|subir archivo'), 'Cargar ventas o Actualizar con archivo'],
  [palabra('flags?|override|KPI'), 'palabra del negocio'],
  [palabra('excepci[oó]n(?:es)?|incidencias?|alertas?'), 'Por revisar u observación'],
  [palabra('asesor(?:es)?|ejecutivos?'), 'vendedor'],
  [palabra('comprobantes?'), 'documento, boleta o factura'],
  [palabra('deducci[oó]n(?:es)?'), 'descuento'],
  [palabra('inventad[oa]s?|fictici[oa]s?'), 'de ejemplo'],
  [palabra('trazabilidad'), 'historial de cambios'],
  [/^(Aceptar|OK|Submit|Enviar)$/i, 'verbo y objeto, por ejemplo «Guardar cambios»'],
];
const SEPARADORES = /[·—→…;«»“”]/;
const ROTOS = /\bundefined\b|\bNaN\b|\bnull\b|\[object Object\]/;

function recoger() {
  const modal = document.querySelector('[aria-modal="true"]');
  const raiz = modal ?? document.body;
  const visible = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    return !(el.closest('details:not([open])') && !el.closest('summary'));
  };
  const textos = [];
  const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim();
    if (!t || !n.parentElement || !visible(n.parentElement)) continue;
    if (n.parentElement.closest('script, style')) continue;
    if (n.parentElement.closest('svg text')) continue; // se lee entero más abajo
    // Los nombres de columna y los ejemplos se escriben como en el archivo de la empresa, no como en el glosario.
    textos.push({ t, oculto: Boolean(n.parentElement.closest('[aria-hidden="true"]')), donde: 'texto', deArchivo: Boolean(n.parentElement.closest('[data-dato-archivo]')) });
  }
  // Las etiquetas de gráficos pueden venir partidas en líneas: se leen completas.
  for (const el of raiz.querySelectorAll('svg text')) {
    const lineas = [...el.querySelectorAll('tspan')];
    const t = (lineas.length ? lineas.map((l) => l.textContent).join(' ') : el.textContent).replace(/\s+/g, ' ').trim();
    if (t && visible(el)) textos.push({ t, oculto: false, donde: 'gráfico' });
  }
  for (const el of raiz.querySelectorAll('[aria-label], [title], [placeholder], [data-tip]')) {
    if (!visible(el)) continue;
    for (const a of ['aria-label', 'title', 'placeholder', 'data-tip']) {
      const v = el.getAttribute(a);
      if (v) textos.push({ t: v.trim(), oculto: false, donde: a });
    }
  }
  return textos;
}

const o = opciones();
const modo = process.argv.includes('--modo') ? process.argv[process.argv.indexOf('--modo') + 1] : 'textos';
const navegador = await iniciar();
const hallazgos = [];
let total = 0;
await enParalelo(rutas().filter((r) => !o.ruta || r.id === o.ruta), async (ruta) => {
  const { pagina, contexto, errores } = await abrir(navegador, ruta, { ancho: o.ancho ?? 1440, alto: o.alto ?? 900 });
  const textos = await pagina.evaluate(recoger);
  total += textos.length;
  if (textos.length < (ruta.dialogo ? 5 : 15)) hallazgos.push({ tipo: 'sin medición', ruta: ruta.id, detalle: `solo ${textos.length} textos` });
  const vistos = new Set();
  const agregar = (tipo, detalle) => { if (!vistos.has(detalle)) { vistos.add(detalle); hallazgos.push({ tipo, ruta: ruta.id, detalle }); } };
  for (const { t, oculto, donde, deArchivo } of textos) {
    if (modo === 'jerga') {
      if (deArchivo) continue;
      for (const [re, reemplazo] of VETADAS) {
        const m = t.match(re);
        if (m) agregar('jerga', `«${m[0]}» en ${donde} («${t.slice(0, 60)}»). Usar: ${reemplazo}`);
      }
    } else {
      if (!oculto && SEPARADORES.test(t)) agregar('separador', `«${t.slice(0, 70)}» en ${donde}`);
      if (ROTOS.test(t)) agregar('valor roto', `«${t.slice(0, 70)}» en ${donde}`);
    }
  }
  for (const e of errores) hallazgos.push({ tipo: 'error de página', ruta: ruta.id, detalle: e.slice(0, 160) });
  await contexto.close();
});
await navegador.close();
terminar(`qa:${modo}`, hallazgos, { json: o.json, medidas: { textos: total } });
