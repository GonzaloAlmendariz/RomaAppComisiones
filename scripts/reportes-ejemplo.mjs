// Genera los reportes con datos de demostración para verlos sin abrir la app:
//   npm run reportes:ejemplo -- [carpeta]
// Salen el libro y el PDF del periodo, y los de un vendedor, siempre con los mismos datos.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer } from 'vite';

const carpeta = path.resolve(process.argv[2] ?? 'reportes-ejemplo');
const colores = JSON.parse(readFileSync(new URL('../design/identity.json', import.meta.url))).tokens.color;
const fuente = createRequire(import.meta.url).resolve;
const roboto = (peso) => fuente(`@fontsource/roboto/files/roboto-latin-${peso}-normal.woff`);
const serif = (peso, estilo = 'normal') => fuente(`@fontsource/source-serif-4/files/source-serif-4-latin-${peso}-${estilo}.woff`);
const fuentes = { sans: { 400: roboto(400), 500: roboto(500), 700: roboto(700) }, serif: { 400: serif(400), '400i': serif(400, 'italic'), 600: serif(600) } };

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
try {
  const cargar = (ruta) => vite.ssrLoadModule(ruta);
  const { datosDemo } = await cargar('/src/domain/demo.js');
  const { calcularPeriodo } = await cargar('/src/domain/calculo.js');
  const { armarReporte } = await cargar('/src/domain/reporte.js');
  const { libroExcel } = await cargar('/src/reportes/excel.js');
  const { documentoPdf } = await cargar('/src/reportes/pdf.jsx');

  const datos = datosDemo('2026-09');
  const periodo = datos.periodos.at(-1);
  const calculo = calcularPeriodo(datos, periodo);
  mkdirSync(carpeta, { recursive: true });
  for (const [nombre, codigos] of [['liquidacion-del-periodo', null], ['liquidacion-de-un-vendedor', ['21']]]) {
    const reporte = armarReporte({ datos, periodo, calculo, codigos, elaboradoPor: 'Marta Rojas' });
    for (const [extension, blob] of [
      ['xlsx', await libroExcel(reporte, colores)],
      ['pdf', await documentoPdf({ reporte, colores, fuentes, conDetalle: true })],
    ]) writeFileSync(path.join(carpeta, `${nombre}.${extension}`), Buffer.from(await blob.arrayBuffer()));
  }
  console.log(`Reportes de ejemplo en ${carpeta}`);
} finally {
  await vite.close();
}
