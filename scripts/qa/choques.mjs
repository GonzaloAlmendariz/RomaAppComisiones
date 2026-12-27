// Gate de choques y desbordes: piezas que se pisan, textos que se salen o se cortan,
// controles fuera de la ventana, tablas más anchas que su región y scroll horizontal.
// Viewports 1440×900 y 1180×720.

import { abrir, enParalelo, iniciar, opciones, rutas, terminar } from './comun.mjs';

const VIEWPORTS = [[1440, 900], [1180, 720]];

function medir() {
  const oculto = (el) => {
    const plegado = el.closest('details:not([open])');
    if (plegado && !el.closest('summary')) return true;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      // aria-hidden no se excluye: este gate mide lo que se ve, y un texto decorativo también puede pisarse.
      if (n.classList?.contains('solo-lectores')) return true;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return true;
    }
    return false;
  };
  const modal = document.querySelector('[aria-modal="true"]');
  const raiz = modal ?? document.body;
  const describir = (el) => {
    const t = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const c = typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName.toLowerCase();
    return `${c}${t ? ` «${t}»` : ''}`;
  };
  const dentroDe = (a, b) => b.contains(a);
  // La flecha de una lista desplegable va dentro de su relleno derecho, donde el texto no llega.
  const enSuHueco = (icono, lista) => lista.matches('.selector-caja > select') && icono.parentElement === lista.parentElement
    && icono.getBoundingClientRect().left >= lista.getBoundingClientRect().right - parseFloat(getComputedStyle(lista).paddingRight);
  // Capa opaca posicionada (panel flotante, cabecera fija) que tapa a propósito lo de atrás.
  const capaOpaca = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(absolute|fixed|sticky)/.test(cs.position)) {
        const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
        const alfa = m ? (m[1].split(',')[3] === undefined ? 1 : Number(m[1].split(',')[3])) : 0;
        if (alfa >= 0.9) return n;
      }
    }
    return null;
  };

  // Piezas atómicas: elementos con texto propio, controles, iconos y avatares.
  const piezas = [...raiz.querySelectorAll('*')].filter((el) => {
    if (el.closest('.driver-popover, .driver-overlay, .recharts-tooltip-wrapper')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const textoPropio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const control = el.matches('button, input, select, textarea, [role="switch"]');
    const icono = el.matches('svg.icono, .avatar, .chip, .leyenda__muestra, .punto');
    const textoSvg = el.tagName === 'text' && el.textContent.trim();
    return (textoPropio || control || icono || textoSvg) && !oculto(el);
  });
  // Rectángulo visible: la caja recortada por todos los contenedores con scroll o recorte.
  const recorteVisible = (el) => {
    const r = el.getBoundingClientRect();
    let [l, t, d, b] = [r.left, r.top, r.right, r.bottom];
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
        const c = n.getBoundingClientRect();
        l = Math.max(l, c.left); t = Math.max(t, c.top); d = Math.min(d, c.right); b = Math.min(b, c.bottom);
      }
    }
    return { left: l, top: t, right: d, bottom: b, width: Math.max(0, d - l), height: Math.max(0, b - t) };
  };
  const rect = new Map(piezas.map((el) => [el, recorteVisible(el)]));
  const hallazgos = [];

  // Recorte por regiones con scroll: lo que está fuera del área visible de su contenedor no se compara.
  const visibleEn = (el, r) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
        const c = n.getBoundingClientRect();
        if (r.bottom <= c.top + 1 || r.top >= c.bottom - 1 || r.right <= c.left + 1 || r.left >= c.right - 1) return false;
      }
    }
    return true;
  };
  const visibles = piezas.filter((el) => { const r = rect.get(el); return r.width > 1 && r.height > 1; });

  // Choques entre piezas que no se contienen entre sí.
  for (let i = 0; i < visibles.length; i += 1) {
    for (let j = i + 1; j < visibles.length; j += 1) {
      const a = visibles[i]; const b = visibles[j];
      if (dentroDe(a, b) || dentroDe(b, a)) continue;
      if (enSuHueco(a, b) || enSuHueco(b, a)) continue;
      const ra = rect.get(a); const rb = rect.get(b);
      const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (x > 2 && y > 2) {
        // Una pieza pintada encima de otra a propósito (sticky, fija, capas) se excluye si es opaca.
        const arriba = document.elementFromPoint(Math.max(ra.left, rb.left) + x / 2, Math.max(ra.top, rb.top) + y / 2);
        const tapaA = arriba && !a.contains(arriba) && !arriba.contains(a);
        const tapaB = arriba && !b.contains(arriba) && !arriba.contains(b);
        if (tapaA !== tapaB && arriba) {
          const capa = capaOpaca(arriba);
          const tapada = tapaA ? a : b;
          if (capa && !capa.contains(tapada)) continue;
        }
        // Las dos quedan debajo del mismo punto de una capa opaca y una de ellas está detrás de esa capa: no se ven juntas.
        if (tapaA && tapaB) {
          const capa = capaOpaca(arriba);
          if (capa && !(capa.contains(a) && capa.contains(b))) continue;
        }
        hallazgos.push({ tipo: "choque", detalle: `${describir(a)} pisa a ${describir(b)} (${Math.round(x)}×${Math.round(y)} px)` });
      }
    }
  }

  // Texto de un gráfico que se sale de su dibujo: el SVG lo corta (p. ej. «21 ene 20»).
  for (const t of visibles.filter((e) => e.tagName === 'text')) {
    const r = t.getBoundingClientRect();
    const s = t.ownerSVGElement.getBoundingClientRect();
    const sale = Math.max(r.right - s.right, s.left - r.left);
    if (sale > 2) hallazgos.push({ tipo: 'recortado', detalle: `${describir(t)} sale ${Math.round(sale)} px de su gráfico` });
  }

  // Texto recortado por un ancestro con overflow hidden/clip antes de cualquier contenedor con scroll:
  // queda dentro de su padre, pero parte de la cifra no se ve (p. ej. «59» leído como «5»).
  const recortePorOcultar = (el) => {
    const r = el.getBoundingClientRect();
    let [l, t, d, b] = [r.left, r.top, r.right, r.bottom];
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) break;
      if (/(hidden|clip)/.test(cs.overflowX + cs.overflowY)) {
        const c = n.getBoundingClientRect();
        l = Math.max(l, c.left); t = Math.max(t, c.top); d = Math.min(d, c.right); b = Math.min(b, c.bottom);
      }
    }
    return { cortaAncho: r.width - Math.max(0, d - l), cortaAlto: r.height - Math.max(0, b - t) };
  };
  for (const el of visibles) {
    if (el.tagName === 'text' || el.closest('.solo-lectores')) continue;
    const textoPropio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!textoPropio || getComputedStyle(el).textOverflow === 'ellipsis') continue;
    // Se sale de la caja que lo contiene a la vista (el ancestro más cercano con borde o fondo), aunque quepa en su padre.
    let caja = el.parentElement;
    let desplaza = false; // en una lista que se desplaza, lo que sigue hacia abajo no se sale: se llega a ello
    for (; caja && caja !== document.body; caja = caja.parentElement) {
      const cc = getComputedStyle(caja);
      desplaza ||= /(auto|scroll)/.test(cc.overflowY);
      if (parseFloat(cc.borderLeftWidth) > 0 || parseFloat(cc.borderRightWidth) > 0 || !/rgba\(0, 0, 0, 0\)|transparent/.test(cc.backgroundColor)) break;
    }
    if (caja && caja !== document.body) {
      const r0 = el.getBoundingClientRect(); const c0 = caja.getBoundingClientRect();
      const sale = Math.max(r0.right - c0.right, c0.left - r0.left);
      const saleAlto = Math.max(r0.bottom - c0.bottom, c0.top - r0.top);
      if (saleAlto > 2 && !desplaza) hallazgos.push({ tipo: 'fuera de su caja', detalle: `${describir(el)} sale ${Math.round(saleAlto)} px por arriba o por abajo de ${describir(caja)}` });
      if (sale > 2) hallazgos.push({ tipo: 'fuera de su caja', detalle: `${describir(el)} sale ${Math.round(sale)} px de ${describir(caja)}` });
    }
    const { cortaAncho, cortaAlto } = recortePorOcultar(el);
    if (cortaAncho > 2 || cortaAlto > 2) {
      hallazgos.push({ tipo: 'recortado', detalle: `${describir(el)} queda recortado ${Math.round(Math.max(cortaAncho, cortaAlto))} px por un contenedor que oculta lo que sobra` });
    }
  }

  // Texto que se sale de su contenedor, o cortado sin forma de leerlo.
  for (const el of visibles) {
    if (el.tagName === 'text') continue;
    // Un padre con display: contents no tiene caja: se mide contra el siguiente.
    let padre = el.parentElement;
    while (padre && getComputedStyle(padre).display === 'contents') padre = padre.parentElement;
    if (!padre) continue;
    const r = rect.get(el);
    const p = padre.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed') continue;
    if (r.right > p.right + 2 || r.left < p.left - 2) {
      hallazgos.push({ tipo: 'desborda', detalle: `${describir(el)} sale ${Math.round(Math.max(r.right - p.right, p.left - r.left))} px de su contenedor` });
    }
    if (/(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis') {
      hallazgos.push({ tipo: 'cortado', detalle: `${describir(el)} tiene texto cortado sin puntos suspensivos` });
    }
    const alto = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    const relleno = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const lineas = Math.round((r.height - relleno) / alto);
    const texto = (el.textContent || '').trim();
    // El alto de un campo de varias líneas lo fijan sus filas, no lo escrito.
    if (!el.matches('button, input, select, textarea') && lineas >= 3 && texto.length / lineas < 14 && texto.length > 20) {
      hallazgos.push({ tipo: 'estrujado', detalle: `${describir(el)} ocupa ${lineas} líneas de menos de 14 caracteres` });
    }
  }

  // Controles fuera de la ventana (a lo ancho).
  for (const el of visibles.filter((e) => e.matches('button, input, select'))) {
    const r = rect.get(el);
    if (r.left < -1 || r.right > innerWidth + 1) hallazgos.push({ tipo: 'control fuera', detalle: `${describir(el)} queda fuera de la ventana` });
  }

  // Tablas más anchas que su región.
  for (const t of raiz.querySelectorAll('table')) {
    if (oculto(t)) continue;
    const cont = t.parentElement.getBoundingClientRect();
    const w = t.getBoundingClientRect().width;
    if (w > cont.width + 2) hallazgos.push({ tipo: 'tabla ancha', detalle: `${t.getAttribute('aria-label') ?? 'tabla'}: ${Math.round(w)} px en ${Math.round(cont.width)} px` });
  }

  if (document.scrollingElement.scrollWidth > innerWidth + 2) hallazgos.push({ tipo: 'scroll horizontal', detalle: `${document.scrollingElement.scrollWidth} px en ${innerWidth} px` });
  return { hallazgos, medidas: piezas.length };
}

const o = opciones();
const navegador = await iniciar();
const hallazgos = [];
let piezas = 0;
const viewports = o.ancho ? [[o.ancho, o.alto ?? 900]] : VIEWPORTS;
const vistas = rutas().filter((r) => !o.ruta || r.id === o.ruta).flatMap((ruta) => viewports.map(([ancho, alto]) => ({ ruta, ancho, alto })));
await enParalelo(vistas, async ({ ruta, ancho, alto }) => {
  const { pagina, contexto, errores } = await abrir(navegador, ruta, { ancho, alto });
  const r = await pagina.evaluate(medir);
  piezas += r.medidas;
  const vista = `${ancho}×${alto}`;
  // Los paneles miden solo su contenido; su mínimo es menor que el de una pantalla completa.
  if (r.medidas < (ruta.dialogo ? 6 : 10)) hallazgos.push({ tipo: 'sin medición', ruta: ruta.id, viewport: vista, detalle: `solo ${r.medidas} piezas` });
  for (const h of r.hallazgos) hallazgos.push({ ...h, ruta: ruta.id, viewport: vista });
  for (const e of errores) hallazgos.push({ tipo: 'error de página', ruta: ruta.id, viewport: vista, detalle: e.slice(0, 160) });
  await contexto.close();
});
await navegador.close();
terminar('qa:choques', hallazgos, { json: o.json, medidas: { piezas } });
