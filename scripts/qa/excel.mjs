// Escribe un .xlsx mínimo con ventas inventadas, con la forma del que se descarga de SIEERP:
// textos, números y fechas como celdas de fecha de Excel.
import ExcelJS from 'exceljs';
import { strToU8, zipSync } from 'fflate';

const COLUMNAS = ['Emp', 'PUNTO_DE_VENTA', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Unidad', 'Cantidad', 'Precio', 'Total', 'FPago',
  'Cod Cliente', 'Nombres del Cliente', 'cdVend', 'NOMBRE_VENDEDOR', 'Linea', 'Marca', 'Est'];

export function venta(x = {}) {
  const v = {
    Emp: '003', PUNTO_DE_VENTA: 'TIENDA CENTRO', Tdoc: 'BV', Serie: 'B001', NroDoc: '0000001', Fecha: '2026-09-01', Codigo: '9100009',
    'Descripcion del Articulo': 'PEGAMENTO 25KG DEMO GRIS', Unidad: 'UND', Cantidad: 10, Precio: 21, FPago: '00 CONTADO', 'Cod Cliente': '10000001',
    'Nombres del Cliente': 'CLIENTE DE DEMOSTRACIÓN', cdVend: '02', NOMBRE_VENDEDOR: 'ANA TORRES RUIZ', Linea: '07 PEGAMENTO', Marca: 'DEMOPEG', Est: 'ok', ...x,
  };
  return { Total: Math.round(v.Cantidad * v.Precio * 100) / 100, ...v };
}

const letra = (i) => (i < 26 ? String.fromCharCode(65 + i) : letra(Math.floor(i / 26) - 1) + letra(i % 26));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const serie = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000 + 25569;

export function excelDeVentas(ventas, columnas = COLUMNAS) {
  const celda = (v, c, f) => {
    const r = `${letra(c)}${f}`;
    if (typeof v === 'number') return `<c r="${r}"><v>${v}</v></c>`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '')) return `<c r="${r}" s="1"><v>${serie(v)}</v></c>`;
    return `<c r="${r}" t="inlineStr"><is><t>${esc(v ?? '')}</t></is></c>`;
  };
  const filas = [columnas, ...ventas.map((v) => columnas.map((c) => v[c]))]
    .map((f, i) => `<row r="${i + 1}">${f.map((v, c) => celda(v, c, i + 1)).join('')}</row>`).join('');
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const m = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const archivos = {
    '[Content_Types].xml': `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${tipo}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/></Types>`,
    '_rels/.rels': `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${cab}<workbook xmlns="${m}" xmlns:r="${rel}"><sheets><sheet name="Ventas" sheetId="1" r:id="r1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${cab}<styleSheet xmlns="${m}"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${cab}<worksheet xmlns="${m}"><sheetData>${filas}</sheetData></worksheet>`,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(archivos).map(([k, v]) => [k, strToU8(v)]))));
}

export const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const archivo = (name, ventas, columnas) => ({ name, mimeType: MIME, buffer: excelDeVentas(ventas, columnas) });

/** Libro con varias hojas: [{ nombre, filas, ocultas: [n], oculta, combinadas: ['A1:A2'] }]. */
export async function libro(name, hojas) {
  const l = new ExcelJS.Workbook();
  for (const { nombre, filas, ocultas = [], oculta, combinadas = [] } of hojas) {
    const h = l.addWorksheet(nombre, oculta ? { state: 'hidden' } : {});
    filas.forEach((f) => h.addRow(f));
    ocultas.forEach((n) => { h.getRow(n).hidden = true; });
    combinadas.forEach((r) => h.mergeCells(r));
  }
  return { name, mimeType: MIME, buffer: Buffer.from(await l.xlsx.writeBuffer()) };
}
/** Filas de una hoja de ventas, con columnas propias de quien la usa. */
export const filasDeVentas = (ventas, propias = []) => [[...COLUMNAS, ...propias], ...ventas.map((v) => [...COLUMNAS.map((c) => v[c]), ...propias.map(() => 'x')])];

/** Las ventas descargadas vendedor por vendedor, en un libro con una hoja por vendedor. */
const ANA = [venta({ NroDoc: '0000201' }), venta({ NroDoc: '0000202', Fecha: '2026-09-05' })];
const ELENA = [venta({ NroDoc: '0000203', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' })];
export const porHoja = () => libro('por-vendedor.xlsx', [
  { nombre: 'Ana', filas: filasDeVentas(ANA, ['Mi comisión', 'Pagado']), ocultas: [3] }, { nombre: 'Elena', filas: filasDeVentas(ELENA) }, { nombre: 'Notas', filas: [['Pendientes']] },
]);
/** El Excel de cada semana: la fila 3 sigue oculta y se suman ventas. */
const deElena = (n) => venta({ NroDoc: `00002${n}`, cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' });
export const semanaConOculta = (n) => libro(`semana-${n}.xlsx`, [
  { nombre: 'Ventas', filas: filasDeVentas([...ANA, ...[10, 11, 12, 13, 14, 15].map(deElena), ...(n > 1 ? [] : [deElena(20)]), ...Array.from({ length: n - 1 }, (_, i) => deElena(30 + i))]), ocultas: [3] },
]);
export const porArchivo = () => [archivo('ana.xlsx', ANA), archivo('elena.xlsx', ELENA)];

/** Un Excel de comisiones con ventas de Elena: la primera lleva la marca "PR". sinMarca: antes de anotarla. */
export const conMarcaPR = (sinMarca = false) => {
  const ventas = [venta({ NroDoc: '0000401', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS', Precio: 0 }), venta({ NroDoc: '0000402', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' })];
  const filas = ventas.map((v, i) => [...COLUMNAS.map((c) => v[c]), null, null, null, null, null, !sinMarca && i === 0 ? 'PR' : null]);
  return libro('comisiones-de-elena.xlsx', [{ nombre: 'Elena', filas: [[...COLUMNAS, 'PV', 'C1', 'C2', 'COM', 'SP', 'OBS'], ...filas] }]);
};

/** Una hoja oculta con la versión antigua de una venta, y la hoja vigente. */
export const conDosVersiones = () => libro('con-versiones.xlsx', [
  { nombre: 'Anterior', oculta: true, filas: filasDeVentas([venta({ NroDoc: '0000301', Precio: 24 })]) }, { nombre: 'Ventas', filas: filasDeVentas([venta({ NroDoc: '0000301', Precio: 21 }), venta({ NroDoc: '0000302' })]) },
]);

/** Listas inventadas: sin fecha ni P2, y con dos columnas para cada precio. */
export const listaSinFecha = () => archivo('lista-demo.xlsx', [{ Código: '9100009', Producto: 'PEGAMENTO 25KG DEMO GRIS', P1: 19, P3: 30, 'P3 ANTERIOR': 29 }, { Código: '9100008', Producto: 'PEGAMENTO 25KG DEMO BLANCO FLEXIBLE', P1: 26, P3: 28, 'P3 ANTERIOR': 27.2 }], ['Código', 'Producto', 'P1', 'P3', 'P3 ANTERIOR']);
/** Una lista con un precio diez veces mayor y otra comisión para un producto ya vendido. */
export const listaConPrecioErrado = () => archivo('comunicado-demo.xlsx', [
  { Código: '9100009', Producto: 'PEGAMENTO 25KG DEMO GRIS', P1: 16, P2: 17, P3: 19, COMI: 0.5 }, { Código: '9100008', Producto: 'PEGAMENTO 25KG DEMO BLANCO FLEXIBLE', P1: 260, P2: 270, P3: 275, COMI: 1 },
], ['Código', 'Producto', 'P1', 'P2', 'P3', 'COMI']);
/** Una lista del periodo que sigue al de la demostración, y otra con una promoción de precio reconocible. */
export const listaDelSiguiente = () => archivo('comunicado-95.xlsx', [{ Código: '9100009', Producto: 'PEGAMENTO 25KG DEMO GRIS', P1: 16, P2: 17, P3: 19 }], ['Código', 'Producto', 'P1', 'P2', 'P3']);
/** Una lista con su título en la primera fila. productos: [código, descripción, P1, P3] */
export const listaTitulada = (name, titulo, productos) => libro(name, [{ nombre: 'Hoja1', filas: [[titulo], ['Código', 'Producto', 'P1', 'P3'], ...productos] }]);
export const listaConPromocion = () => libro('comunicado-96.xlsx', [{ nombre: 'Hoja1', filas: [
  ['COMUNICADO N° 96 - 2026'], ['VIGENTE DESDE EL 22 AGOSTO DEL 2026'], ['PROMOCIÓN DEMO'], ['CÓDIGO', 'DESCRIPCIÓN', 'P1', 'P2', 'P3'], ['9100009', 'PEGAMENTO 25KG DEMO GRIS', null, null, 13],
  ['CÓDIGO', 'DESCRIPCIÓN', 'P1', 'P2', 'P3'], ['9100009', 'PEGAMENTO 25KG DEMO GRIS', 17, 18, 20],
] }]);
export const listaConDosPrecios = () => archivo('lista-doble.xlsx', [{ Código: '9100009', Producto: 'PEGAMENTO 25KG DEMO GRIS', P1: 19, P2: 20, P3: 22, 'P3 NUEVO': 25 }], ['Código', 'Producto', 'P1', 'P2', 'P3', 'P3 NUEVO']);

/** Un comunicado con promociones antes de la lista, la primera columna vacía y una comisión combinada. */
export const comunicadoConPromociones = () => libro('comunicado-97.xlsx', [{ nombre: 'Hoja1', combinadas: ['I20:I21', 'B1:H1'], filas: [
  [null, 'COMUNICADO N° 97 - 2026'], [null, 'REEMPLAZA COMUNICADO 96 / VIGENTE DESDE EL 10 SETIEMBRE DEL 2026'], [],
  [null, 'PROMOCIÓN 1'], [null, 'DESCRIPCIÓN', null, null, 'P1', 'P2', 'P3'], [null, 'COMBO DEMO: PEGAMENTO Y FRAGUA', null, null, 30, 31, 32],
  [null, 'CÓDIGO', 'SAP', 'DESCRIPCION POR FACTURAR'], [null, '9100009', 110000009, 'PEGAMENTO 25KG DEMO GRIS'],
  [null, 'PROMOCIÓN 2'], [null, 'CÓDIGO', 'SAP', 'DESCRIPCIÓN', 'P1', 'P2', 'P3'], [null, '9100009', 110000009, 'PEGAMENTO 25KG DEMO GRIS', 15, 16, 17],
  [null, '*SE VENDE TODO EL PAQUETE, NO POR SEPARADO.', null, null, 15, 16, 17], [],
  [null, 'CÓDIGO', 'SAP', 'DESCRIPCIÓN', 'P1', 'P2', 'P3', null, 'COMI '],
  [null, '9100009', 110000009, 'PEGAMENTO 25KG DEMO GRIS', 19, 20, 22], [null, '9100004', 'MARCA DEMO', 'CERAMICA 45X45 DEMO BEIGE 2.03', 18, 19, 21, null, 1.5],
  [null, '9100001', null, 'PORCELANATO DEMO', 40, 42, 45],
  [null, '9100005', null, 'PRODUCTO REPETIDO DEMO', 28, 29, 30], [null, '9100005', null, 'PRODUCTO REPETIDO DEMO', 10, 11, 12],
  [null, '9100002', null, 'PRODUCTO EN PAQUETE DEMO', 60, 61, 62, null, 6], [null, '9100009', 110000009, 'PEGAMENTO 25KG DEMO GRIS', 5, 5, 5], [null, 'P3: PRECIO PÚBLICO'],
] }]);

/** Primera semana y la siguiente: la segunda repite, cambia, agrega y deja de traer ventas. */
export const SEMANA_1 = [
  venta(),
  venta({ NroDoc: '0000002', Codigo: '9100004', 'Descripcion del Articulo': 'CERAMICA 45X45 DEMO BEIGE 2.03', Unidad: 'MTK', Cantidad: 20.3, Precio: 19.9 }),
  venta({ NroDoc: '0000003', cdVend: '05', NOMBRE_VENDEDOR: 'LUIS PAREDES SOTO', Fecha: '2026-08-22' }),
  venta({ NroDoc: '0000004' }),
];
/** La misma venta con los códigos como número, sin los ceros a la izquierda. */
export const sinCeros = (v) => ({ ...v, Emp: Number(v.Emp), NroDoc: Number(v.NroDoc), cdVend: Number(v.cdVend) });
export const SEMANA_2 = [
  ...SEMANA_1.slice(0, 1), { ...SEMANA_1[1], Precio: 22, Total: 446.6 }, SEMANA_1[2],
  venta({ NroDoc: '0000005', Fecha: '2026-09-08' }),
  venta({ NroDoc: '0000006', Fecha: '2026-09-09', cdVend: '77', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' }),
  venta({ NroDoc: '0000007', Fecha: '2026-09-23' }),
];

/** Archivo con casi todos los avisos a la vez: copias, ventas distintas, días sin ventas, otro periodo y un vendedor que no viene. */
export const DIFICIL = [
  venta({ NroDoc: '0000020', Fecha: '2026-09-08' }), venta({ NroDoc: '0000021', Fecha: '2026-09-09' }), venta({ NroDoc: '0000022', Fecha: '2026-09-23' }),
  venta({ NroDoc: '0000020', Fecha: '2026-09-08' }), venta({ NroDoc: '0000021', Fecha: '2026-09-09', Precio: 23 }),
  venta({ NroDoc: '0000023', Fecha: '2026-09-10' }), venta({ NroDoc: '0000023', Fecha: '2026-09-10' }),
];

/** Lista de precios inventada, con dos filas que no se pueden aplicar. */
export const archivoDeLista = (name) => archivo(name, [
  { Código: '9100009', Producto: 'PEGAMENTO 25KG DEMO GRIS', P1: 19, P2: 20, P3: 22 },
  { Código: '9100004', Producto: 'CERAMICA 45X45 DEMO BEIGE 2.03', P1: 18, P2: 'consultar', P3: 21 },
  { Código: '9100001', Producto: 'PORCELANATO DEMO', P1: 40, P2: 42 },
], ['Código', 'Producto', 'P1', 'P2', 'P3']);

/** Excel de comisiones inventado: un bloque pagado con cuota 1 y otro con cuota 2, con su pie. */
const COLUMNAS_COMISION = ['Tdoc', 'Fecha', 'Codigo', 'Descripcion del Articulo', 'Unidad', 'FPago', 'Linea', 'Marca', 'Est', 'PV', 'C1', 'C2', 'COM', 'SP', 'OBS'];
export function archivoDeComisiones(name) {
  const fila = (Codigo, nombre, PV, C1, FPago = '00 CONTADO') => ({
    Tdoc: 'BV', Fecha: '2026-09-01', Codigo, 'Descripcion del Articulo': nombre, Unidad: 'UND', FPago, Linea: '07 PEGAMENTO', Marca: 'DEMOPEG', Est: 'ok', PV, C1,
  });
  const veces = (n, ...x) => Array.from({ length: n }, () => fila(...x));
  const encabezado = Object.fromEntries(COLUMNAS_COMISION.map((c) => [c, c]));
  return archivo(name, [
    ...veces(3, '9200001', 'FRAGUA DEMO BLANCA 1KG', 10.5, 0.5, 'T TARJETA'), ...veces(3, '9200002', 'CRUCETA DEMO 2MM', 4, ''),
    ...veces(1, '9200003', 'ESQUINERO DEMO PLATA', 15, 1), { Codigo: 'TOTAL', Unidad: 'CUOTA 1' }, encabezado,
    ...veces(3, '9200001', 'FRAGUA DEMO BLANCA 1KG', 10, 0.8), { Codigo: 'TOTAL', Unidad: 'CUOTA 2' },
  ], COLUMNAS_COMISION);
}

/** El mismo producto en dos periodos seguidos, con otro precio cada vez. */
export function comisionesDeDosPeriodos(name) {
  const fila = (Fecha, PV, C1) => ({ Tdoc: 'BV', Fecha, Codigo: '9200009', 'Descripcion del Articulo': 'PORCELANATO DEMO GRIS', Unidad: 'MTK', FPago: '00 CONTADO', Linea: '01 CERAMICA', Marca: 'DEMO', Est: 'ok', PV, C1 });
  const pie = { Codigo: 'TOTAL', Unidad: 'CUOTA 1' };
  return archivo(name, [
    ...Array.from({ length: 3 }, () => fila('2026-09-01', 20, 0.5)), pie, Object.fromEntries(COLUMNAS_COMISION.map((c) => [c, c])),
    ...Array.from({ length: 3 }, () => fila('2026-10-01', 30, 0.7)), pie,
  ], COLUMNAS_COMISION);
}

/** Un Excel de comisiones ya hecho: una hoja por vendedor con sus ventas y el pie. dias: cuánto se corren sus fechas. */
export const excelAnterior = (name, hojas, dias = 0) => libro(name, hojas.map(({ sheet, data }) => ({
  nombre: sheet,
  filas: data.map((f) => f.map((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? new Date(Date.parse(`${v}T00:00:00Z`) + dias * 86400000) : v))),
})));
