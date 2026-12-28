// Gate: sin colores, px (> 2) ni ms escritos fuera de tokens.css, y sin var(--x) indefinidas.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const src = join(raiz, 'src');
const tokens = readFileSync(join(src, 'styles/tokens.css'), 'utf8');
const definidas = new Set([...tokens.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));

function archivos(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

const fallas = [];
for (const archivo of archivos(src)) {
  if (!/\.(css|jsx)$/.test(archivo) || archivo.endsWith('tokens.css')) continue;
  const texto = readFileSync(archivo, 'utf8');
  const locales = new Set([...texto.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  texto.split('\n').forEach((linea, i) => {
    const donde = `${relative(raiz, archivo)}:${i + 1}`;
    const sinComentario = linea.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '').replace(/@(container|media)[^{]*/, '');
    for (const m of sinComentario.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) fallas.push(`${donde} color literal ${m[0]}`);
    for (const m of sinComentario.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)(?:px|rem|em)\b/g)) if (Number(m[1]) > 2 || (!m[0].endsWith('px') && Number(m[1]) > 0)) fallas.push(`${donde} medida literal ${m[0]}`);
    for (const m of sinComentario.matchAll(/(?<![\w-])\d+ms\b/g)) fallas.push(`${donde} duración literal ${m[0]}`);
    if (/transition:\s*all/.test(sinComentario)) fallas.push(`${donde} transition: all`);
    // var(--x, respaldo) es una variable local con valor por defecto (p. ej. --i del escalonado): se permite.
    for (const m of sinComentario.matchAll(/var\((--[\w-]+)\s*\)/g)) if (!definidas.has(m[1]) && !locales.has(m[1])) fallas.push(`${donde} token indefinido ${m[1]}`);
  });
}
// Al compilar, los estilos se unen en un archivo: una llave sin cerrar deja los siguientes dentro de su regla.
// En desarrollo cada archivo va aparte y no se nota.
for (const archivo of archivos(src)) {
  if (!archivo.endsWith('.css')) continue;
  const texto = readFileSync(archivo, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/"[^"\n]*"|'[^'\n]*'/g, '');
  const abiertas = [];
  texto.split('\n').forEach((linea, i) => {
    for (const llave of linea.replace(/[^{}]/g, '')) {
      if (llave === '{') abiertas.push(i + 1);
      else if (!abiertas.pop()) fallas.push(`${relative(raiz, archivo)}:${i + 1} llave de más`);
    }
  });
  if (abiertas.length) fallas.push(`${relative(raiz, archivo)}:${abiertas[0]} llave sin cerrar`);
}
// JSX: tamaños numéricos escritos a mano (> 2) en props de tamaño, márgenes y radios de gráficos, y px en style.
const PROPS_TAMANO = /\b(width|height|fontSize|barSize|maxBarSize|barCategoryGap|strokeWidth|rx|ry|minTickGap|stagePadding|stageRadius|animationDuration)=\{(\d+(?:\.\d+)?)\}/g;
for (const archivo of archivos(src)) {
  if (!archivo.endsWith('.jsx')) continue;
  readFileSync(archivo, 'utf8').split('\n').forEach((linea, i) => {
    const donde = `${relative(raiz, archivo)}:${i + 1}`;
    for (const m of linea.matchAll(PROPS_TAMANO)) if (Number(m[2]) > 2) fallas.push(`${donde} tamaño literal ${m[1]}={${m[2]}}`);
    for (const m of linea.matchAll(/(margin|radius)=\{\{?\[?([^}\]]*)/g)) {
      for (const n of m[2].matchAll(/(?<![\w.])(\d+(?:\.\d+)?)(?![\w.%])/g)) if (Number(n[1]) > 2) fallas.push(`${donde} tamaño literal en ${m[1]}: ${n[1]}`);
    }
  });
}

if (fallas.length) {
  console.error(`check-tokens: ${fallas.length} problema(s)\n  ` + fallas.join('\n  '));
  process.exit(1);
}
console.log('check-tokens: sin literales visuales ni tokens indefinidos.');
