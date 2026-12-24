// Genera los iconos de la app desde la marca (src/ui/piezasMarca.js) y los colores de design/identity.json:
// favicon, iconos de instalación, Apple touch, el .icns para un acceso directo en Mac, y el .ico y los
// dibujos del instalador de Windows.
// Uso: npm run iconos. Necesita el Chromium de Playwright.
import { readFileSync, writeFileSync } from 'node:fs';
import { lanzarChromium } from './qa/comun.mjs';

const raiz = new URL('../', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');
const guardar = (ruta, datos) => writeFileSync(new URL(ruta, raiz), datos);

const { primario, 'sobre-primario': claro, acento } = JSON.parse(leer('design/identity.json')).tokens.color;
const piezas = [...leer('src/ui/piezasMarca.js').matchAll(/^ {2}'(M[^']+)',$/gm)].map((m) => m[1]);
if (piezas.length !== 4) throw new Error(`La marca debe tener 4 piezas y se leyeron ${piezas.length}`);

/** Cuadro de 64: «margen» deja aire alrededor del fondo, «radio» redondea y «marca» es el lado de la R. */
function icono({ margen = 0, radio = 0, marca = 40 }) {
  const lado = 64 - 2 * margen;
  const inicio = (64 - marca) / 2;
  const trazos = piezas.map((d, i) => `<path d="${d}"${i === 3 ? ` fill="${acento}"` : ''}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="${margen}" y="${margen}" width="${lado}" height="${lado}" rx="${radio}" fill="${primario}"/><g transform="translate(${inicio} ${inicio}) scale(${marca / 40})" fill="${claro}">${trazos}</g></svg>\n`;
}

const redondeado = icono({ radio: 14 });
const completo = icono({ marca: 34 }); // el sistema recorta las esquinas
const mac = icono({ margen: 6.25, radio: 11.5, marca: 32 }); // proporción de los iconos de macOS

const navegador = await lanzarChromium();
const pagina = await navegador.newPage();
async function png(svg, lado) {
  await pagina.setViewportSize({ width: lado, height: lado });
  await pagina.setContent(`<style>body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`);
  return pagina.screenshot({ omitBackground: true });
}

guardar('public/favicon.svg', redondeado);
guardar('public/icono-192.png', await png(redondeado, 192));
guardar('public/icono-512.png', await png(redondeado, 512));
guardar('public/icono-completo-512.png', await png(completo, 512));
guardar('public/apple-touch-icon.png', await png(completo, 180));

const bloques = [];
for (const [tipo, lado] of [['icp4', 16], ['icp5', 32], ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]]) {
  const datos = await png(mac, lado);
  const cabeza = Buffer.alloc(8);
  cabeza.write(tipo, 0, 'latin1');
  cabeza.writeUInt32BE(datos.length + 8, 4);
  bloques.push(cabeza, datos);
}

// Windows: el .ico lleva todos los tamaños que piden el escritorio, la barra de tareas y el explorador.
const tamanos = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const imagenes = [];
for (const lado of tamanos) imagenes.push(await png(redondeado, lado));
const indice = Buffer.alloc(6 + 16 * tamanos.length);
indice.writeUInt16LE(1, 2);
indice.writeUInt16LE(tamanos.length, 4);
let posicion = indice.length;
tamanos.forEach((lado, i) => {
  const o = 6 + 16 * i;
  indice.writeUInt8(lado % 256, o);
  indice.writeUInt8(lado % 256, o + 1);
  indice.writeUInt16LE(1, o + 4);
  indice.writeUInt16LE(32, o + 6);
  indice.writeUInt32LE(imagenes[i].length, o + 8);
  indice.writeUInt32LE(posicion, o + 12);
  posicion += imagenes[i].length;
});
guardar('escritorio/recursos/icono.ico', Buffer.concat([indice, ...imagenes]));
guardar('escritorio/recursos/icono.png', await png(redondeado, 512));

/** BMP de 24 bits, el único formato que acepta el instalador. */
async function bmp(svg, ancho, alto) {
  await pagina.setViewportSize({ width: ancho, height: alto });
  await pagina.setContent(`<style>body{margin:0}svg{display:block;width:${ancho}px;height:${alto}px}</style>${svg}`);
  const captura = (await pagina.screenshot()).toString('base64');
  const rgba = await pagina.evaluate(async (b64) => {
    const imagen = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const lienzo = new OffscreenCanvas(imagen.width, imagen.height).getContext('2d');
    lienzo.drawImage(imagen, 0, 0);
    return [...lienzo.getImageData(0, 0, imagen.width, imagen.height).data];
  }, captura);
  const paso = Math.ceil(ancho * 3 / 4) * 4;
  const b = Buffer.alloc(54 + paso * alto);
  b.write('BM', 0, 'latin1');
  b.writeUInt32LE(b.length, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(ancho, 18);
  b.writeInt32LE(alto, 22);
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const o = (y * ancho + x) * 4;
      const d = 54 + (alto - 1 - y) * paso + x * 3;
      [b[d], b[d + 1], b[d + 2]] = [rgba[o + 2], rgba[o + 1], rgba[o]];
    }
  }
  return b;
}
const pieza = (i, x, y, escala, color, opacidad = 1) => `<path d="${piezas[i]}" transform="translate(${x} ${y}) scale(${escala})" fill="${color}" fill-opacity="${opacidad}"/>`;
const marcaEn = (x, y, lado) => piezas.map((_, i) => pieza(i, x, y, lado / 40, i === 3 ? acento : claro)).join('');
// Al doble de su tamaño (164 × 314 y 150 × 57), para que no se vean borrosos en pantallas con zoom.
const lateral = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 314"><rect width="164" height="314" fill="${primario}"/>${
  pieza(0, -20, 188, 4.4, claro, 0.08)}${pieza(1, -20, 188, 4.4, claro, 0.05)}${pieza(2, -20, 188, 4.4, claro, 0.05)}${pieza(3, -20, 188, 4.4, acento)}${marcaEn(24, 28, 48)}</svg>`;
const cabecera = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 57"><rect width="150" height="57" fill="#fff"/><g transform="translate(108 13)"><rect width="31" height="31" rx="7" fill="${primario}"/>${marcaEn(6, 6, 19)}</g></svg>`;
guardar('escritorio/recursos/lateral.bmp', await bmp(lateral, 328, 628));
guardar('escritorio/recursos/cabecera.bmp', await bmp(cabecera, 300, 114));
await navegador.close();
const cuerpo = Buffer.concat(bloques);
const cabeza = Buffer.alloc(8);
cabeza.write('icns', 0, 'latin1');
cabeza.writeUInt32BE(cuerpo.length + 8, 4);
guardar('design/icono/RomaApp.icns', Buffer.concat([cabeza, cuerpo]));
console.log('Iconos generados en public/, design/icono/ y escritorio/recursos/.');
