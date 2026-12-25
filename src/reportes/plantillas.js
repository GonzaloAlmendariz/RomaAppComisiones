// Plantillas para llenar en Excel: los encabezados que lee la app y una hoja con lo que lleva cada columna.
// La primera hoja no trae filas de ejemplo, para que nadie las cargue por error.

import { columnasVisibles, FORMATOS } from '../domain/formatos.js';

const argb = (hex = '#000000') => `FF${hex.replace('#', '').toUpperCase()}`;
const FUENTE = 'Calibri';
const FILAS_CON_FORMATO = 300;
const ANCHOS = { codigo: 14, sap: 14, descripcion: 42, vendedor: 34, cuota1: 18, cuota2: 18 };
/** Un código como texto conserva sus ceros a la izquierda. */
const COMO_TEXTO = new Set(['codigo', 'sap', 'formato']);
const MONTOS = new Set(['p1', 'p2', 'p3', 'c1', 'c2', 'cuota1', 'cuota2']);

function encabezar(hoja, fila, colores) {
  hoja.getRow(fila).height = 22;
  hoja.getRow(fila).eachCell((c) => {
    c.font = { name: FUENTE, size: 11, bold: true, color: { argb: argb(colores['sobre-primario']) } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(colores.primario) } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
}

/**
 * @param {'precios'|'cuotas'} id
 * @param {object} colores  tokens de identity.json
 * @param {object[]} filas   datos que ya vienen escritos: [{ campo: valor }]
 */
export async function plantillaExcel(id, colores, filas = []) {
  const { default: ExcelJS } = await import('exceljs');
  const formato = FORMATOS[id];
  const columnas = columnasVisibles(id);
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Comisiones';
  libro.title = formato.nombre;

  const hoja = libro.addWorksheet(formato.nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  hoja.columns = columnas.map((c) => ({ header: c.columna, key: c.campo, width: ANCHOS[c.campo] ?? 12 }));
  encabezar(hoja, 1, colores);
  filas.forEach((f) => hoja.addRow(f));
  for (let i = 2; i <= FILAS_CON_FORMATO; i += 1) {
    columnas.forEach((c, j) => {
      const celda = hoja.getCell(i, j + 1);
      if (COMO_TEXTO.has(c.campo)) celda.numFmt = '@';
      else if (MONTOS.has(c.campo)) celda.numFmt = '#,##0.00';
    });
  }

  const guia = libro.addWorksheet('Indicaciones', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  guia.columns = [['Columna', 16], ['Dato', 26], ['Obligatoria', 13], ['Formato', 42], ['Uso', 58], ['Ejemplo', 24]].map(([header, width]) => ({ header, width }));
  encabezar(guia, 1, colores);
  for (const c of columnas) guia.addRow([c.columna, c.dato, c.obligatoria ? 'Sí' : 'No', c.formato, c.uso, c.ejemplo?.[0] ?? '']);
  guia.eachRow((r, n) => { if (n > 1) r.eachCell((c) => { c.font = { name: FUENTE, size: 11 }; c.alignment = { vertical: 'top', horizontal: 'left', wrapText: true }; }); });

  const buffer = await libro.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
