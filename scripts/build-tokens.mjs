// Genera src/styles/tokens.css desde design/identity.json y valida contrastes.
// Determinista: dos corridas producen el mismo archivo.
import { readFileSync, writeFileSync } from 'node:fs';

const id = JSON.parse(readFileSync(new URL('../design/identity.json', import.meta.url), 'utf8'));
const color = id.tokens.color;

function luminancia(hex) {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contraste = (a, b) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const fallas = [];
for (const [tinta, fondo, minimo] of id.contraste) {
  if (!color[tinta] || !color[fondo]) { fallas.push(`par con token inexistente: ${tinta} / ${fondo}`); continue; }
  const c = contraste(color[tinta], color[fondo]);
  if (c < minimo) fallas.push(`${tinta} sobre ${fondo}: ${c.toFixed(2)} (mínimo ${minimo})`);
}
if (fallas.length) {
  console.error('Contraste insuficiente:\n  ' + fallas.join('\n  '));
  process.exit(1);
}

const lineas = [
  '/* GENERADO por scripts/build-tokens.mjs desde design/identity.json: no editar. */',
  ':root {',
];
for (const [grupo, valores] of Object.entries(id.tokens)) {
  for (const [nombre, valor] of Object.entries(valores)) lineas.push(`  --${grupo}-${nombre}: ${valor};`);
}
lineas.push('}', '');
writeFileSync(new URL('../src/styles/tokens.css', import.meta.url), lineas.join('\n'));
console.log(`tokens.css generado; ${id.contraste.length} pares de contraste en regla.`);
