// Gate de estética y contraste: radios en la escalera, alturas de control en la escalera,
// sombras que son tokens, cajas elevadas anidadas y contraste WCAG sobre el fondo real.

import { abrir, enParalelo, iniciar, opciones, rutas, terminar } from './comun.mjs';

function medir() {
  const raizCss = getComputedStyle(document.documentElement);
  const px = (v) => parseFloat(raizCss.getPropertyValue(v));
  const RADIOS = ['--radio-interior', '--radio-control', '--radio-tarjeta', '--radio-superficie', '--radio-capa'].map(px);
  const ALTOS = ['--alto-chip', '--alto-control', '--alto-estandar', '--alto-cta', '--alto-fila'].map(px);
  const sonda = document.createElement('div');
  document.body.appendChild(sonda);
  const SOMBRAS = ['control', 'region', 'elevada', 'flotante', 'dialogo'].map((n) => { sonda.style.boxShadow = `var(--sombra-${n})`; return getComputedStyle(sonda).boxShadow; });
  sonda.remove();

  const modal = document.querySelector('[aria-modal="true"]');
  const raiz = modal ?? document.body;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    if (el.closest('details:not([open])') && !el.closest('summary')) return false;
    return !el.closest('.solo-lectores, .driver-popover, .recharts-tooltip-wrapper');
  };
  const describir = (el) => {
    const t = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 36);
    const c = typeof el.className === 'string' && el.className ? el.className.split(' ')[0] : el.tagName.toLowerCase();
    return `${c}${t ? ` «${t}»` : ''}`;
  };
  const rgba = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const mezclar = (arriba, abajo) => ({
    r: arriba.r * arriba.a + abajo.r * (1 - arriba.a), g: arriba.g * arriba.a + abajo.g * (1 - arriba.a), b: arriba.b * arriba.a + abajo.b * (1 - arriba.a), a: 1,
  });
  // Fondo real detrás de un elemento: se componen los fondos con transparencia hacia arriba.
  const fondo = (el) => {
    const capas = [];
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none') return null;
      const c = rgba(cs.backgroundColor);
      if (c && c.a > 0) { capas.push(c); if (c.a >= 1) break; }
    }
    return capas.reverse().reduce((abajo, c) => mezclar(c, abajo), { r: 255, g: 255, b: 255, a: 1 });
  };
  const opacidad = (el) => { let o = 1; for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
  const sombraConDifuminado = (s) => s !== 'none' && s.split(/,(?![^(]*\))/).some((x) => !/inset/.test(x) && (x.match(/(-?[\d.]+)px/g) ?? []).length >= 3 && parseFloat((x.match(/(-?[\d.]+)px/g))[2]) > 0);

  const hallazgos = [];
  const elementos = [...raiz.querySelectorAll('*')].filter((el) => !(el instanceof SVGElement && el.tagName !== 'svg' && el.tagName !== 'text' && el.tagName !== 'tspan') && visible(el));
  let textos = 0;

  for (const el of elementos) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();

    // Radios dentro de la escalera (círculos, píldoras y piezas chicas aparte).
    const pinta = (rgba(cs.backgroundColor)?.a ?? 0) > 0 || parseFloat(cs.borderTopWidth) > 0;
    if (pinta && Math.min(r.width, r.height) >= 16 && !(el instanceof SVGElement)) {
      for (const esquina of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius']) {
        const v = cs[esquina];
        if (v.includes('%')) continue;
        const n = parseFloat(v);
        if (n <= 2 || n >= Math.min(r.width, r.height) / 2 - 0.5) continue;
        if (!RADIOS.some((x) => Math.abs(x - n) <= 0.5)) { hallazgos.push({ tipo: 'radio', detalle: `${describir(el)} usa ${n} px, fuera de la escalera ${RADIOS.join('/')}` }); break; }
      }
    }

    // Sombras: si difuminan, deben ser un token de elevación.
    if (sombraConDifuminado(cs.boxShadow)) {
      if (!SOMBRAS.includes(cs.boxShadow)) hallazgos.push({ tipo: 'sombra', detalle: `${describir(el)} usa una sombra que no es token` });
      if (parseFloat(cs.borderTopWidth) > 0) {
        for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
          if (sombraConDifuminado(getComputedStyle(n).boxShadow)) { hallazgos.push({ tipo: 'anidada', detalle: `${describir(el)} tiene borde y sombra dentro de ${describir(n)}, que también es elevada` }); break; }
        }
      }
    }

    // Alturas de control en la escalera.
    const esControl = el.matches('.boton, .boton-icono, .filtro-lista__boton, .filtro-segmentos, .campo__control, .selector, .selector-periodo__boton, .segmentado, .interruptor__boton, .riel__enlace, .pestana, .aviso__accion, .filtro--busqueda, .acceso')
      && !el.matches('.tabla__orden');
    const alto = r.height / (el.currentCSSZoom ?? 1); // con "Letra grande" se mide el alto de diseño
    if (esControl && alto <= 48 && !ALTOS.some((x) => Math.abs(x - alto) <= 1)) {
      hallazgos.push({ tipo: 'alto', detalle: `${describir(el)} mide ${Math.round(alto)} px de alto, fuera de la escalera ${ALTOS.join('/')}` });
    }

    // Contraste del texto sobre su fondo real.
    const textoPropio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (textoPropio && !el.closest(':disabled, [aria-disabled="true"]')) {
      const f = fondo(el);
      const color = rgba(el instanceof SVGElement ? cs.fill : cs.color);
      if (f && color) {
        textos += 1;
        const efectiva = { ...color, a: color.a * opacidad(el) };
        const ratio = contraste(mezclar(efectiva, f), f);
        const tam = parseFloat(cs.fontSize);
        const grande = tam >= 24 || (tam >= 18.66 && Number(cs.fontWeight) >= 700);
        if (ratio < (grande ? 3 : 4.5) - 0.01) hallazgos.push({ tipo: 'contraste', detalle: `${describir(el)} tiene ${ratio.toFixed(2)}:1 (mínimo ${grande ? 3 : 4.5})` });
      }
    }

    // Iconos de botones de solo icono: 3:1.
    if (el.matches('.boton-icono, .riel__tuerca') && !el.disabled) {
      const f = fondo(el);
      const color = rgba(cs.color);
      if (f && color) {
        const ratio = contraste(mezclar({ ...color, a: color.a * opacidad(el) }, f), f);
        if (ratio < 3) hallazgos.push({ tipo: 'gráfico', detalle: `${describir(el)} tiene el icono a ${ratio.toFixed(2)}:1 (mínimo 3)` });
      }
    }
  }
  return { hallazgos, textos, elementos: elementos.length };
}

const o = opciones();
const navegador = await iniciar();
const hallazgos = [];
let textos = 0;
await enParalelo(rutas().filter((r) => !o.ruta || r.id === o.ruta), async (ruta) => {
  const { pagina, contexto, errores } = await abrir(navegador, ruta, { ancho: o.ancho ?? 1440, alto: o.alto ?? 900 });
  const r = await pagina.evaluate(medir);
  textos += r.textos;
  // `panel`: un panel con cambios. Se mide como un diálogo, pero al cerrarlo con Esc pregunta, y por eso no va en qa:dialogos.
  const breve = ruta.dialogo || ruta.panel;
  if (r.textos < (breve ? 4 : 10) || r.elementos < (breve ? 15 : 40)) hallazgos.push({ tipo: 'sin medición', ruta: ruta.id, detalle: `${r.textos} textos y ${r.elementos} elementos` });
  // Un mismo defecto repetido en muchas filas se informa una vez por ruta.
  const vistos = new Set();
  for (const h of r.hallazgos) {
    const clave = `${h.tipo}|${h.detalle.replace(/«[^»]*»/, '')}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    hallazgos.push({ ...h, ruta: ruta.id });
  }
  for (const e of errores) hallazgos.push({ tipo: 'error de página', ruta: ruta.id, detalle: e.slice(0, 160) });
  await contexto.close();
});
await navegador.close();
terminar('qa:estetica', hallazgos, { json: o.json, medidas: { textos } });
