// Liquidación en Excel: una hoja de resumen, una por vendedor y una con todas las ventas.
// Los montos van como números (se pueden sumar y filtrar), los totales como fórmulas, y cada
// hoja queda lista para imprimir en A4 horizontal. Las ventas excluidas van en una tabla aparte,
// para que la suma de "Total de la venta" sea siempre la cifra de ventas de la liquidación.
//
// Presentación: membrete azul con el título, tarjetas con las cifras principales, encabezados
// agrupados, nivel de cuota como etiqueta de color, avance con barra dentro de la celda y
// totales con raya simple arriba y doble abajo, como en un estado financiero.

import { notasDelReporte, pasosDelVendedor } from '../domain/reporte.js';
import { fecha, nombreUnidad } from '../lib/formato.js';

// En las tablas van solo las cifras, con los negativos en rojo y el cero como un guion: el símbolo repetido
// en cada celda ensancha las columnas y achica la letra al imprimir. El membrete dice que son soles.
const FORMATO_MONTO = '#,##0.00_ ;[Red]-#,##0.00_ ;"-"_ ;@';
// En las tarjetas y en el estado de cada vendedor, con el símbolo junto a la cifra.
const FORMATO_SOLES = '"S/ "#,##0.00_ ;[Red]"-S/ "#,##0.00_ ;"S/ "0.00_ ;@';
const FORMATO_CANTIDAD = '#,##0.00';
const FORMATO_PORCENTAJE = '0%';
const FORMATO_FECHA = 'dd/mm/yyyy';
const FUENTE = 'Calibri';

/** Sin llegar a la cuota, el avance no se redondea a 100 %. */
const formatoAvance = (v) => (v === null || v >= 1 || v < 0.995 ? FORMATO_PORCENTAJE : v < 0.9995 ? '0.0%' : '0.000%');

const argb = (hex = '#000000') => `FF${hex.replace('#', '').toUpperCase()}`;
const aSoles = (c) => (c === null || c === undefined ? null : c / 100);
/** Un monto dentro de una frase se escribe como en las celdas de un Excel en español de Perú: S/ 4,695.35. */
const enFrase = (c) => `${c < 0 ? '-' : ''}S/ ${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const aFecha = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};

function horaDe(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Nombre de hoja válido en Excel: 31 caracteres, sin : \ / ? * [ ] y sin repetir. */
function nombreHoja(texto, usados) {
  const base = texto.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31);
  let nombre = base;
  for (let i = 2; usados.has(nombre.toLowerCase()); i += 1) nombre = `${base.slice(0, 27)} (${i})`;
  usados.add(nombre.toLowerCase());
  return nombre;
}

function paleta(c) {
  const relleno = (hex) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } });
  const letra = (hex, extra = {}) => ({ name: FUENTE, size: 10, color: { argb: argb(hex) }, ...extra });
  const linea = (hex, style = 'thin') => ({ style, color: { argb: argb(hex) } });
  return {
    c, relleno, letra, linea,
    azul: relleno(c.primario),
    azulSuave: relleno(c['primario-suave']),
    gris: relleno(c['superficie-2']),
    aviso: relleno(c['advertencia-fondo']),
    nivel: {
      2: { fill: relleno(c['exito-fondo']), font: letra(c['exito-texto'], { bold: true, size: 9 }) },
      1: { fill: relleno(c['info-fondo']), font: letra(c['info-texto'], { bold: true, size: 9 }) },
      0: { fill: relleno(c['neutro-fondo']), font: letra(c['neutro-texto'], { size: 9 }) },
      concedido: { fill: relleno(c['corregido-fondo']), font: letra(c['corregido-texto'], { bold: true, size: 9 }) },
    },
  };
}

function prepararImpresion(hoja, titulo, filaTitulos) {
  hoja.pageSetup = {
    paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    ...(filaTitulos ? { printTitlesRow: `${filaTitulos}:${filaTitulos}` } : {}),
  };
  hoja.headerFooter.oddFooter = `&L&8&K5A6675${titulo}&R&8&K5A6675Página &P de &N`;
}

/** Rellena un rango combinado con valor y estilo. */
function bloque(hoja, fila, desde, hasta, valor, estilo = {}) {
  if (hasta > desde) hoja.mergeCells(fila, desde, fila, hasta);
  const celda = hoja.getCell(fila, desde);
  celda.value = valor;
  Object.assign(celda, estilo);
  for (let col = desde; col <= hasta; col += 1) if (estilo.fill) hoja.getCell(fila, col).fill = estilo.fill;
  return celda;
}

/** Membrete azul con el título, los datos del documento y un renglón por aviso. */
function membrete(hoja, p, reporte, { titulo, subtitulo, avisos = reporte.avisos }, columnas) {
  const { c } = p;
  const fila = (alto) => { const r = hoja.addRow([]); r.height = alto; return r.number; };
  const izquierda = { vertical: 'middle', horizontal: 'left', indent: 1 };
  bloque(hoja, fila(8), 1, columnas, null, { fill: p.azul });
  bloque(hoja, fila(18), 1, columnas, 'Comisiones de ventas', { fill: p.azul, font: p.letra(c['sobre-primario-suave'], { size: 8, bold: true }), alignment: izquierda });
  bloque(hoja, fila(30), 1, columnas, titulo, { fill: p.azul, font: p.letra(c['sobre-primario'], { size: 20, bold: true }), alignment: izquierda });
  bloque(hoja, fila(20), 1, columnas, subtitulo, { fill: p.azul, font: p.letra(c['sobre-primario-suave'], { size: 11, italic: true }), alignment: { ...izquierda, vertical: 'top' } });
  bloque(hoja, fila(6), 1, columnas, null, { fill: p.azul });
  const autor = reporte.elaboradoPor ? `   Elaborado por ${reporte.elaboradoPor}.` : '';
  bloque(hoja, fila(20), 1, columnas,
    `Estado del periodo: ${reporte.periodo.estadoNombre}.   Emitido el ${fecha(reporte.generado.slice(0, 10), 0)} a las ${horaDe(reporte.generado)}.${autor}   Montos en soles.`,
    { fill: p.gris, font: p.letra(c['tinta-3'], { size: 9 }), alignment: izquierda });
  for (const aviso of avisos) {
    bloque(hoja, fila(20), 1, columnas, aviso,
      { fill: p.aviso, font: p.letra(c['advertencia-texto'], { size: 9, bold: true }), alignment: izquierda });
  }
  fila(10);
}

/**
 * Tarjetas con cifras: [etiqueta, valor, formato, [desde, hasta]]. La primera va en azul.
 * Ocupan dos filas (etiqueta y valor) más una de aire.
 */
function tarjetas(hoja, p, cifras) {
  const { c } = p;
  const rEtq = hoja.addRow([]); rEtq.height = 18;
  const rVal = hoja.addRow([]); rVal.height = 28;
  cifras.forEach(([etq, valor, formato, [desde, hasta]], i) => {
    const principal = i === 0;
    const fill = principal ? p.azul : p.gris;
    bloque(hoja, rEtq.number, desde, hasta, etq.toUpperCase(), {
      fill, font: p.letra(principal ? c['sobre-primario-suave'] : c['tinta-3'], { size: 8, bold: true }),
      alignment: { vertical: 'bottom', horizontal: 'left', indent: 1 },
    });
    const celda = bloque(hoja, rVal.number, desde, hasta, valor, {
      fill, font: p.letra(principal ? c['sobre-primario'] : c.primario, { size: 15, bold: true }),
      alignment: { vertical: 'middle', horizontal: 'left', indent: 1 },
    });
    if (formato) celda.numFmt = formato;
    // Un total negativo se lee en blanco sobre el azul, no en rojo.
    if (principal && formato === FORMATO_SOLES) celda.numFmt = formato.replace('[Red]', '');
  });
  hoja.addRow([]).height = 12;
}

function aplicarNivel(celda, p, v) {
  const estilo = !v.cuotas.length || !v.nivelCuota ? p.nivel[0]
    : v.nivelCuota > v.nivelAlcanzado ? p.nivel.concedido : p.nivel[Math.min(2, v.nivelCuota)];
  celda.fill = estilo.fill;
  celda.font = estilo.font;
  celda.alignment = { vertical: 'middle', horizontal: 'center' };
}

/**
 * Tabla con encabezado azul (y, si se pide, una fila de grupos encima), cebra, formatos por
 * columna y fila de totales con fórmulas. Cada fórmula lleva su resultado: la vista protegida de Excel y
 * las vistas previas del correo o del teléfono no calculan y, sin él, muestran el total vacío.
 * Devuelve la fila del encabezado y el rango de datos.
 */
function tabla(hoja, p, columnas, filas, { totales = {}, grupos = null, filtro = true, alto = 18 } = {}) {
  const { c } = p;
  if (grupos) {
    const r = hoja.addRow([]);
    r.height = 18;
    for (const [nombre, desde, hasta] of grupos) {
      bloque(hoja, r.number, desde, hasta, nombre.toUpperCase(), {
        fill: p.azulSuave, font: p.letra(c.primario, { size: 8, bold: true }),
        alignment: { vertical: 'middle', horizontal: 'center' },
        border: { left: p.linea(c['sobre-primario'], 'medium'), right: p.linea(c['sobre-primario'], 'medium') },
      });
    }
  }
  const enc = hoja.addRow(columnas.map((col) => col.titulo));
  enc.height = 32;
  enc.eachCell((celda, i) => {
    const col = columnas[i - 1];
    celda.fill = p.azul;
    celda.font = p.letra(c['sobre-primario'], { bold: true, size: 9 });
    celda.alignment = { vertical: 'middle', wrapText: true, horizontal: col.centro ? 'center' : col.numero ? 'right' : 'left', indent: col.numero || col.centro ? 0 : 1 };
  });
  const primera = enc.number + 1;
  filas.forEach((f, i) => {
    const r = hoja.addRow(columnas.map((col) => col.valor(f)));
    r.height = alto;
    columnas.forEach((col, j) => {
      const celda = r.getCell(j + 1);
      if (col.formato) celda.numFmt = col.formato;
      celda.font = p.letra(c['tinta-1'], { bold: Boolean(col.fuerte) });
      celda.alignment = { vertical: 'middle', horizontal: col.centro ? 'center' : col.numero ? 'right' : 'left', indent: col.numero || col.centro ? 0 : 1, shrinkToFit: Boolean(col.encoger) };
      celda.border = { bottom: p.linea(c.borde, 'hair') };
      if (i % 2 === 1) celda.fill = p.gris;
      col.estilo?.(celda, f);
    });
  });
  const ultima = hoja.lastRow.number;
  if (filas.length && Object.keys(totales).length) {
    const r = hoja.addRow(columnas.map((col, i) => {
      if (i === 0) return 'Total';
      if (!totales[col.id]) return null;
      const letra = hoja.getColumn(i + 1).letter;
      const centimos = filas.reduce((a, f) => a + Math.round((col.valor(f) ?? 0) * 100), 0);
      return { formula: `SUBTOTAL(9,${letra}${primera}:${letra}${ultima})`, result: centimos / 100 };
    }));
    r.height = 22;
    columnas.forEach((col, j) => {
      const celda = r.getCell(j + 1);
      celda.font = p.letra(c['tinta-1'], { bold: true, size: 10.5 });
      celda.fill = p.azulSuave;
      celda.border = { top: p.linea(c['tinta-1']), bottom: p.linea(c['tinta-1'], 'double') };
      if (col.formato) celda.numFmt = col.formato;
      celda.alignment = { vertical: 'middle', horizontal: col.numero ? 'right' : 'left', indent: col.numero ? 0 : 1 };
    });
  }
  if (filtro && filas.length) hoja.autoFilter = { from: { row: enc.number, column: 1 }, to: { row: ultima, column: columnas.length } };
  columnas.forEach((col, i) => { hoja.getColumn(i + 1).width = col.ancho ?? 14; });
  return { encabezado: enc.number, primera, ultima };
}

/** Barra de avance dentro de la celda (formato condicional). */
function barraDeAvance(hoja, p, letra, primera, ultima) {
  if (ultima < primera) return;
  hoja.addConditionalFormatting({
    ref: `${letra}${primera}:${letra}${ultima}`,
    rules: [{
      type: 'dataBar', gradient: false, minLength: 0, maxLength: 100, showValue: true,
      cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1.5 }],
      color: { argb: argb(p.c['zona-nivel-1']) },
    }],
  });
}

/** Estado de la liquidación: restas con sangría, raya en el subtotal y doble raya en el total. */
function estadoLiquidacion(hoja, p, filas, fila0, [colEtq, colFinEtq, colMonto]) {
  const { c } = p;
  bloque(hoja, fila0, colEtq, colMonto, 'Liquidación', { font: p.letra(c.primario, { size: 12, bold: true }), border: { bottom: p.linea(c['borde-fuerte']) } });
  filas.forEach((f, i) => {
    const n = fila0 + 1 + i;
    hoja.getRow(n).height = f.tipo === 'total' ? 24 : 17;
    const nombre = f.tipo === 'porcentaje' ? `${f.nombre} (${f.porcentaje} %)` : f.nombre;
    const cero = f.monto === 0 && (f.tipo === 'monto' || f.tipo === 'sobreprecio');
    const fuerte = f.tipo === 'subtotal' || f.tipo === 'total';
    const color = cero ? c['tinta-3'] : c['tinta-1'];
    const etq = bloque(hoja, n, colEtq, colFinEtq, nombre, {
      font: p.letra(color, { bold: fuerte, size: f.tipo === 'total' ? 11 : 10 }),
      alignment: { vertical: 'middle', horizontal: 'left', indent: f.monto < 0 && !fuerte ? 2 : 0 },
    });
    const monto = hoja.getCell(n, colMonto);
    monto.value = aSoles(f.monto);
    monto.numFmt = FORMATO_SOLES;
    monto.font = p.letra(f.tipo === 'total' ? c.primario : color, { bold: fuerte, size: f.tipo === 'total' ? 12 : 10 });
    monto.alignment = { vertical: 'middle' };
    const borde = f.tipo === 'total' ? { top: p.linea(c['tinta-1']), bottom: p.linea(c['tinta-1'], 'double') }
      : f.tipo === 'subtotal' ? { top: p.linea(c['tinta-2']) } : { bottom: p.linea(c.borde, 'hair') };
    for (let col = colEtq; col <= colMonto; col += 1) hoja.getCell(n, col).border = borde;
    if (f.tipo === 'total') { etq.fill = p.azulSuave; monto.fill = p.azulSuave; for (let col = colEtq; col <= colMonto; col += 1) hoja.getCell(n, col).fill = p.azulSuave; }
  });
  return fila0 + filas.length;
}

/** Datos sueltos en dos columnas: etiqueta y valor (con su formato). */
function listaDeDatos(hoja, p, titulo, datos, fila0, [colEtq, colVal, colFinVal], colFinEtq = colEtq) {
  const { c } = p;
  bloque(hoja, fila0, colEtq, colFinVal, titulo, { font: p.letra(c.primario, { size: 12, bold: true }), border: { bottom: p.linea(c['borde-fuerte']) } });
  datos.forEach(([etq, valor, formato], i) => {
    const n = fila0 + 1 + i;
    bloque(hoja, n, colEtq, colFinEtq, etq, { font: p.letra(c['tinta-3'], { size: 9.5 }), alignment: { vertical: 'middle', horizontal: 'left', indent: 1 } });
    const v = bloque(hoja, n, colVal, colFinVal, valor, {
      font: p.letra(c['tinta-1']), alignment: { vertical: 'middle', horizontal: 'right', wrapText: true },
    });
    if (formato) v.numFmt = formato;
    for (let col = colEtq; col <= colFinVal; col += 1) hoja.getCell(n, col).border = { bottom: p.linea(c.borde, 'hair') };
  });
  return fila0 + datos.length;
}

/** El cálculo en frases, una por renglón o dos si no entra. Las filas son las mismas de la liquidación. */
function pasos(hoja, p, frases, fila0, [desde, hasta]) {
  const { c } = p;
  bloque(hoja, fila0, desde, hasta, 'Cálculo paso a paso', { font: p.letra(c.primario, { size: 12, bold: true }), alignment: { horizontal: 'left', indent: 2 } });
  let ancho = 0;
  for (let col = desde; col <= hasta; col += 1) ancho += hoja.getColumn(col).width;
  frases.forEach((texto, i) => {
    const n = fila0 + 1 + i;
    const completo = `${i + 1}.  ${texto}`;
    bloque(hoja, n, desde, hasta, completo, { font: p.letra(c['tinta-2'], { size: 9.5 }), alignment: { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 2 } });
    const renglones = Math.ceil(completo.length / (ancho * 1.1));
    if (renglones > 1) hoja.getRow(n).height = Math.max(hoja.getRow(n).height ?? 0, renglones * 13 + 4);
  });
  return fila0 + frases.length;
}

const moneda = (id, titulo, valor, extra = {}) => ({ id, titulo, valor, numero: true, formato: FORMATO_MONTO, ancho: 11, ...extra });

const ANCHO_PRODUCTO = 38;

/** Columnas de una venta, iguales en la hoja del vendedor y en la de todas las ventas. */
const COLUMNAS_VENTA = [
  { id: 'fecha', titulo: 'Fecha', valor: (d) => aFecha(d.fecha), formato: FORMATO_FECHA, centro: true, ancho: 11 },
  { id: 'documento', titulo: 'Documento', valor: (d) => `${d.tipo} ${d.documento}`, ancho: 27 },
  { id: 'codigo', titulo: 'Código', valor: (d) => d.codigoProducto, ancho: 14 },
  { id: 'producto', titulo: 'Producto', valor: (d) => d.producto, ancho: ANCHO_PRODUCTO },
  { id: 'cantidad', titulo: 'Cantidad', valor: (d) => d.cantidad, numero: true, formato: FORMATO_CANTIDAD, ancho: 10 },
  { id: 'unidad', titulo: 'Unidad', valor: (d) => nombreUnidad(d.unidad), centro: true, ancho: 8 },
  moneda('pv', 'Precio de venta', (d) => aSoles(d.precioVenta), { ancho: 10 }),
  moneda('pr', 'Precio real', (d) => aSoles(d.precioReal), { ancho: 10 }),
  { id: 'lista', titulo: 'Lista de precios', valor: (d) => d.lista ?? 'Inicio del periodo', ancho: 18 },
  moneda('cu', 'Comisión por unidad', (d) => aSoles(d.comisionUnidad), { ancho: 10 }),
  moneda('com', 'Comisión', (d) => aSoles(d.comision), { fuerte: true }),
  moneda('sp', 'Sobreprecio', (d) => aSoles(d.sobreprecio), { ancho: 12 }),
  moneda('total', 'Total de la venta', (d) => aSoles(d.total), { ancho: 12 }),
  { id: 'estado', titulo: 'Estado', valor: (d) => d.estado, ancho: 12 },
  { id: 'obs', titulo: 'Observaciones', valor: (d) => d.observaciones.join('. '), ancho: 50, encoger: true },
];
const TOTALES_VENTA = { com: true, sp: true, total: true };

function hojaResumen(libro, p, reporte, usados) {
  const hoja = libro.addWorksheet(nombreHoja('Resumen', usados), { properties: { tabColor: { argb: argb(p.c.primario) } }, views: [{ showGridLines: false }] });
  const conceptos = reporte.conceptos;
  const columnas = [
    { id: 'codigo', titulo: 'Código', valor: (v) => v.codigo, ancho: 8, centro: true },
    { id: 'vendedor', titulo: 'Vendedor', valor: (v) => v.nombre + (v.retirado ? ' (retirado)' : v.desconocido ? ' (sin registrar)' : ''), ancho: 38, fuerte: true },
    { id: 'dias', titulo: 'Días trabajados', valor: (v) => v.cuota?.dias ?? null, numero: true, centro: true, ancho: 10 },
    moneda('c1', 'Cuota nivel 1', (v) => aSoles(v.cuotas[0])),
    moneda('c2', 'Cuota nivel 2', (v) => aSoles(v.cuotas[1])),
    moneda('ventas', 'Ventas', (v) => aSoles(v.ventas), { ancho: 12 }),
    { id: 'avance', titulo: 'Avance de cuota', valor: (v) => v.avance, numero: true, formato: FORMATO_PORCENTAJE, ancho: 10, estilo: (celda, v) => { celda.numFmt = formatoAvance(v.avance); } },
    { id: 'nivel', titulo: 'Nivel', valor: (v) => v.nivel, ancho: 17, centro: true, estilo: (celda, v) => aplicarNivel(celda, p, v) },
    ...conceptos.map((k, i) => moneda(`k${i}`, k.nombre, (v) => aSoles(v.filas[i].monto), {
      fuerte: k.tipo === 'total' || k.tipo === 'subtotal', ancho: 12,
      estilo: k.tipo === 'total' ? (celda) => { celda.font = p.letra(p.c.primario, { bold: true }); } : undefined,
    })),
    moneda('sobreprecio', 'Saldo de sobreprecio', (v) => aSoles(v.sobreprecio), { ancho: 12 }),
  ];
  const n = columnas.length;
  membrete(hoja, p, reporte, { titulo: reporte.titulo, subtitulo: reporte.periodo.nombre }, n);
  tarjetas(hoja, p, [
    [reporte.nombreTotal, aSoles(reporte.totales.totalAPagar), FORMATO_SOLES, [1, 2]],
    ['Comisiones', aSoles(reporte.totales.comisiones), FORMATO_SOLES, [3, 5]],
    ['Ventas del periodo', aSoles(reporte.totales.ventas), FORMATO_SOLES, [6, 8]],
    ['Vendedores', reporte.vendedores.length, null, [9, 10]],
  ]);
  const primerConcepto = 9;
  const totales = Object.fromEntries(columnas.filter((col) => col.formato === FORMATO_MONTO && !['c1', 'c2'].includes(col.id)).map((col) => [col.id, true]));
  const { encabezado, primera, ultima } = tabla(hoja, p, columnas, reporte.vendedores, {
    totales, alto: 20,
    grupos: [['Vendedor', 1, 2], ['Cuota', 3, 8], ['Liquidación', primerConcepto, primerConcepto + conceptos.length - 1], ['Control', n, n]],
  });
  barraDeAvance(hoja, p, hoja.getColumn(7).letter, primera, ultima);
  hoja.views = [{ state: 'frozen', xSplit: 2, ySplit: encabezado, showGridLines: false }];

  const notas = notasDelReporte(reporte, enFrase);
  if (notas.length) {
    hoja.addRow([]).height = 14;
    const t = hoja.addRow([]);
    bloque(hoja, t.number, 1, n, 'Notas', { font: p.letra(p.c.primario, { size: 12, bold: true }) });
    notas.forEach((texto, i) => {
      const r = hoja.addRow([]);
      r.height = 17;
      bloque(hoja, r.number, 1, n, `${i + 1}.  ${texto}`, { font: p.letra(p.c['tinta-2'], { size: 9.5 }), alignment: { vertical: 'middle', indent: 1 } });
    });
  }
  prepararImpresion(hoja, `${reporte.titulo}. ${reporte.periodo.nombre}`, encabezado);
}

function hojaVendedor(libro, p, reporte, v, usados) {
  const { c } = p;
  const hoja = libro.addWorksheet(nombreHoja(`${v.codigo} ${v.nombre}`, usados), { properties: { tabColor: { argb: argb(c['primario-borde']) } }, views: [{ showGridLines: false }] });
  membrete(hoja, p, reporte, { titulo: v.nombre, subtitulo: `Código ${v.codigo}. ${reporte.periodo.nombre}`, avisos: v.avisos }, COLUMNAS_VENTA.length);
  // Los anchos mandan sobre los bloques de arriba, que se apoyan en las columnas de la tabla de ventas.
  COLUMNAS_VENTA.forEach((col, i) => { hoja.getColumn(i + 1).width = col.ancho; });
  tarjetas(hoja, p, [
    [reporte.nombreTotal, aSoles(v.totalAPagar), FORMATO_SOLES, [1, 2]],
    ['Comisiones', aSoles(v.comisiones), FORMATO_SOLES, [3, 4]],
    ['Ventas', aSoles(v.ventas), FORMATO_SOLES, [5, 8]],
    ['Nivel', v.nivel, null, [9, 12]],
  ]);

  // Liquidación (A a C), cálculo paso a paso (D a I) y cuota (K a O), lado a lado y separados por una sangría o una columna libre.
  const fila0 = hoja.lastRow.number + 1;
  const cuota = v.cuota;
  const concedido = v.nivelCuota > v.nivelAlcanzado;
  const datos = [
    ['Días trabajados', cuota ? `${cuota.dias} de ${cuota.diasPeriodo}${cuota.motivoDias ? ` (${cuota.motivoDias.toLowerCase()})` : ''}` : ''],
    ...v.cuotas.map((q, i) => [`Cuota nivel ${i + 1}${cuota?.proporcional ? ' (proporcional)' : ''}`, aSoles(q), FORMATO_SOLES]),
    ...(cuota?.proporcional ? v.cuotas.map((_, i) => [`Cuota nivel ${i + 1} completa`, aSoles(cuota.completas[i]), FORMATO_SOLES]) : []),
    ['Avance de cuota', v.avance ?? 'Sin cuota', formatoAvance(v.avance)],
    ['Nivel', v.nivel],
    ...(concedido ? [['Motivo del nivel', cuota.motivoNivel ?? ''], ['Confirmado por', cuota.autorizadoPor ?? '']] : []),
    ['Saldo de sobreprecio', aSoles(v.sobreprecio), FORMATO_SOLES],
  ];
  const finLiq = estadoLiquidacion(hoja, p, v.filas, fila0, [1, 2, 3]);
  const finCuota = listaDeDatos(hoja, p, 'Cuota', datos, fila0, [11, 14, 15], 13);
  const finPasos = pasos(hoja, p, pasosDelVendedor(v, enFrase), fila0, [4, 9]);
  const fin = Math.max(finLiq, finCuota, finPasos);
  while (hoja.lastRow.number < fin) hoja.addRow([]);
  const titulo = (texto) => {
    hoja.addRow([]).height = 14;
    bloque(hoja, hoja.addRow([]).number, 1, 6, texto, { font: p.letra(c.primario, { size: 12, bold: true }) });
  };
  titulo(`Ventas del periodo (${v.detalle.length})`);
  const { encabezado } = tabla(hoja, p, COLUMNAS_VENTA, v.detalle, { totales: TOTALES_VENTA });
  if (v.excluidas.length) {
    titulo(`Ventas excluidas (${v.excluidas.length}). No suman en las ventas, la cuota ni la comisión.`);
    tabla(hoja, p, COLUMNAS_VENTA, v.excluidas, { filtro: false });
  }
  prepararImpresion(hoja, `${v.nombre}. ${reporte.periodo.nombre}`, encabezado);
}

/** Una fila por venta de todos los vendedores, para filtrar o resumir. grupo: detalle o excluidas. */
function hojaVentas(libro, p, reporte, usados, titulo, grupo) {
  const hoja = libro.addWorksheet(nombreHoja(titulo, usados), { properties: { tabColor: { argb: argb(p.c['tinta-3']) } }, views: [{ showGridLines: false }] });
  const filas = reporte.vendedores.flatMap((v) => v[grupo].map((d) => ({ ...d, vendedor: v.nombre, codigoVendedor: v.codigo })));
  const columnas = [
    { id: 'cv', titulo: 'Código de vendedor', valor: (d) => d.codigoVendedor, centro: true, ancho: 10 },
    { id: 'vendedor', titulo: 'Vendedor', valor: (d) => d.vendedor, ancho: 28 },
    ...COLUMNAS_VENTA,
    { id: 'linea', titulo: 'Línea de producto', valor: (d) => d.linea, ancho: 22 },
    { id: 'pago', titulo: 'Forma de pago', valor: (d) => d.formaPago, ancho: 15 },
  ];
  membrete(hoja, p, reporte, { titulo, subtitulo: reporte.periodo.nombre }, columnas.length);
  const { encabezado } = tabla(hoja, p, columnas, filas, { totales: TOTALES_VENTA });
  hoja.views = [{ state: 'frozen', ySplit: encabezado, showGridLines: false }];
  prepararImpresion(hoja, `${titulo}. ${reporte.periodo.nombre}`, encabezado);
}

/** Arma el libro y devuelve un Blob listo para descargar. colores: tokens de identity.json. */
export async function libroExcel(reporte, colores) {
  const { default: ExcelJS } = await import('exceljs');
  const libro = new ExcelJS.Workbook();
  libro.calcProperties.fullCalcOnLoad = true;
  libro.creator = reporte.elaboradoPor || 'RomaApp';
  libro.created = new Date(reporte.generado);
  libro.title = `${reporte.titulo}. ${reporte.periodo.nombre}`;
  const p = paleta(colores);
  const usados = new Set();
  // El archivo de un vendedor es para él: trae solo su hoja y se abre en ella.
  const varios = reporte.vendedores.length > 1;
  if (varios) hojaResumen(libro, p, reporte, usados);
  for (const v of reporte.vendedores) hojaVendedor(libro, p, reporte, v, usados);
  if (varios) {
    hojaVentas(libro, p, reporte, usados, 'Todas las ventas', 'detalle');
    if (reporte.vendedores.some((v) => v.excluidas.length)) hojaVentas(libro, p, reporte, usados, 'Ventas excluidas', 'excluidas');
  }
  const buffer = await libro.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
