// Liquidación en Excel: una hoja de resumen, una por vendedor y una con todas las ventas.
// Los montos calculados van como fórmulas y con su resultado guardado: de la comisión de cada venta al total
// a pagar, y de la hoja de cada vendedor al resumen. Cada hoja queda lista para imprimir en A4 horizontal. Las ventas excluidas van en una tabla aparte,
// para que la suma de "Total de la venta" sea siempre la cifra de ventas de la liquidación.
//
// La hoja del vendedor sigue el orden del Excel que la encargada armaba a mano: las ventas con sus columnas de
// cálculo y, al pie, la cuota y la liquidación.
//
// Presentación: membrete azul con el título, encabezados agrupados, nivel de cuota como etiqueta de
// color, avance con barra dentro de la celda y totales con raya simple arriba y doble abajo, como en
// un estado financiero. El resumen lleva además tarjetas con las cifras principales.

import { BAJO_LA_CUOTA, notasDelReporte } from '../domain/reporte.js';
import { OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { fecha, nombreUnidad, soles } from '../lib/formato.js';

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

/**
 * Celda con fórmula. El resultado guardado es siempre el monto de la app: la vista protegida de Excel y las
 * vistas previas del correo o del teléfono no calculan y, sin él, muestran la celda vacía.
 */
const conFormula = (formula, result) => ({ formula, result });
/** Céntimos que da ROUND(x,2) en Excel, que trabaja con 15 cifras y aleja los medios céntimos del cero. */
const redondeoDeExcel = (soles) => Math.sign(soles) * Math.round(Number((Math.abs(soles) * 100).toPrecision(15)));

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
  const base = texto.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31).replace(/^'+|'+$/g, '');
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

/** Estado del periodo, fecha de emisión y quién lo elaboró. */
const datosDeEmision = (reporte) => `Estado del periodo: ${reporte.periodo.estadoNombre}.   Emitido el ${fecha(reporte.generado.slice(0, 10), 0)} a las ${horaDe(reporte.generado)}.${reporte.elaboradoPor ? `   Elaborado por ${reporte.elaboradoPor}.` : ''}`;

/** Un renglón amarillo por cada motivo para no tomar los montos como definitivos. */
function renglonesDeAviso(hoja, p, avisos, columnas) {
  for (const aviso of avisos) {
    const r = hoja.addRow([]);
    r.height = 20;
    bloque(hoja, r.number, 1, columnas, aviso,
      { fill: p.aviso, font: p.letra(p.c['advertencia-texto'], { size: 9, bold: true }), alignment: { vertical: 'middle', horizontal: 'left', indent: 1 } });
  }
}

/** Membrete azul con el título, los datos del documento y un renglón por aviso. */
function membrete(hoja, p, reporte, { titulo, subtitulo }, columnas) {
  const { c } = p;
  const fila = (alto) => { const r = hoja.addRow([]); r.height = alto; return r.number; };
  const izquierda = { vertical: 'middle', horizontal: 'left', indent: 1 };
  bloque(hoja, fila(8), 1, columnas, null, { fill: p.azul });
  bloque(hoja, fila(18), 1, columnas, 'Comisiones de ventas', { fill: p.azul, font: p.letra(c['sobre-primario-suave'], { size: 8, bold: true }), alignment: izquierda });
  bloque(hoja, fila(30), 1, columnas, titulo, { fill: p.azul, font: p.letra(c['sobre-primario'], { size: 20, bold: true }), alignment: izquierda });
  bloque(hoja, fila(20), 1, columnas, subtitulo, { fill: p.azul, font: p.letra(c['sobre-primario-suave'], { size: 11, italic: true }), alignment: { ...izquierda, vertical: 'top' } });
  bloque(hoja, fila(6), 1, columnas, null, { fill: p.azul });
  bloque(hoja, fila(20), 1, columnas, `${datosDeEmision(reporte)}   Montos en soles.`,
    { fill: p.gris, font: p.letra(c['tinta-3'], { size: 9 }), alignment: izquierda });
  renglonesDeAviso(hoja, p, reporte.avisos, columnas);
  fila(10);
}

/** Membrete breve de la hoja de un vendedor: queda fijo al bajar por las ventas. Lo demás va al pie. */
function membreteBreve(hoja, p, { titulo, subtitulo, avisos }, columnas) {
  const { c } = p;
  const fila = (alto) => { const r = hoja.addRow([]); r.height = alto; return r.number; };
  bloque(hoja, fila(28), 1, columnas, titulo, { fill: p.azul, font: p.letra(c['sobre-primario'], { size: 16, bold: true }), alignment: { vertical: 'bottom', horizontal: 'left', indent: 1 } });
  bloque(hoja, fila(20), 1, columnas, subtitulo, { fill: p.azul, font: p.letra(c['sobre-primario-suave'], { size: 10 }), alignment: { vertical: 'top', horizontal: 'left', indent: 1 } });
  renglonesDeAviso(hoja, p, avisos, columnas);
  fila(6);
}

/**
 * Tarjetas con cifras: [etiqueta, valor, formato, [desde, hasta]]. La primera va en azul.
 * Ocupan dos filas (etiqueta y valor) más una de aire. Devuelve la celda de cada valor.
 */
function tarjetas(hoja, p, cifras) {
  const { c } = p;
  const rEtq = hoja.addRow([]); rEtq.height = 18;
  const rVal = hoja.addRow([]); rVal.height = 28;
  const celdas = cifras.map(([etq, valor, formato, [desde, hasta]], i) => {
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
    return celda;
  });
  hoja.addRow([]).height = 12;
  return celdas;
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
 * columna y fila de totales con fórmulas. Una columna con «formula» la recibe con ref(id), que da la celda de otra
 * columna en la misma fila; si devuelve null, va el valor.
 * «banda» dice qué filas llevan fondo; sin ella, una sí y una no. Una fórmula recibe también todas(id): la columna entera.
 * Devuelve la fila del encabezado, las filas de datos y rango(id), que da las celdas de una columna.
 */
function tabla(hoja, p, columnas, filas, { totales = {}, grupos = null, filtro = true, alto = 18, banda = null } = {}) {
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
  const letras = Object.fromEntries(columnas.map((col, i) => [col.id, hoja.getColumn(i + 1).letter]));
  filas.forEach((f, i) => {
    const n = primera + i;
    const r = hoja.addRow(columnas.map((col) => {
      const formula = col.formula?.(f, (id) => `${letras[id]}${n}`, (id) => `$${letras[id]}$${primera}:$${letras[id]}$${primera + filas.length - 1}`);
      return formula ? conFormula(formula, col.valor(f)) : col.valor(f);
    }));
    r.height = alto;
    columnas.forEach((col, j) => {
      const celda = r.getCell(j + 1);
      if (col.formato) celda.numFmt = col.formato;
      celda.font = p.letra(c['tinta-1'], { bold: Boolean(col.fuerte) });
      celda.alignment = { vertical: 'middle', horizontal: col.centro ? 'center' : col.numero ? 'right' : 'left', indent: col.numero || col.centro ? 0 : 1, shrinkToFit: Boolean(col.encoger) };
      celda.border = { bottom: p.linea(c.borde, 'hair') };
      if (banda ? banda(f) : i % 2 === 1) celda.fill = p.gris;
      col.estilo?.(celda, f);
    });
  });
  const ultima = hoja.lastRow.number;
  if (filas.length && Object.keys(totales).length) {
    const r = hoja.addRow(columnas.map((col, i) => {
      if (i === 0) return 'Total';
      if (!totales[col.id]) return null;
      const letra = letras[col.id];
      const centimos = filas.reduce((a, f) => a + Math.round((col.valor(f) ?? 0) * 100), 0);
      return conFormula(`SUBTOTAL(9,${letra}${primera}:${letra}${ultima})`, centimos / 100);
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
  return { encabezado: enc.number, primera, ultima, rango: (id) => `${letras[id]}${primera}:${letras[id]}${ultima}` };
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

/** Por qué las comisiones no son la suma de la columna: parte de la comisión Provis no se paga o se escribió a mano. */
const notaDeProvis = (f) => (f.elegido ? 'Monto elegido según el Excel de comisiones' : f.exceso ? `Bajo la cuota, no se pagan ${soles(f.exceso)} de comisión Provis`
  : f.agregado ? `Incluye ${soles(f.agregado)} de comisión Provis escritos a mano` : null);

/** Estado de la liquidación: raya en el subtotal y doble raya en el total. */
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
      alignment: { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true },
    });
    const monto = hoja.getCell(n, colMonto);
    monto.value = aSoles(f.monto);
    monto.numFmt = FORMATO_MONTO;
    monto.font = p.letra(f.tipo === 'total' ? c.primario : color, { bold: fuerte, size: f.tipo === 'total' ? 12 : 10 });
    monto.alignment = { vertical: 'middle', horizontal: 'right' };
    const borde = f.tipo === 'total' ? { top: p.linea(c['tinta-1']), bottom: p.linea(c['tinta-1'], 'double') }
      : f.tipo === 'subtotal' ? { top: p.linea(c['tinta-2']) } : { bottom: p.linea(c.borde, 'hair') };
    for (let col = colEtq; col <= colMonto; col += 1) hoja.getCell(n, col).border = borde;
    // El motivo de un descuento o pago, si se anotó, va al lado de su monto.
    const nota = f.nota || notaDeProvis(f);
    if (nota) bloque(hoja, n, colMonto + 1, colMonto + 2, nota, { font: p.letra(c['tinta-3'], { size: 9, italic: true }), alignment: { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true } });
    if (f.tipo === 'total') { etq.fill = p.azulSuave; monto.fill = p.azulSuave; for (let col = colEtq; col <= colMonto; col += 1) hoja.getCell(n, col).fill = p.azulSuave; }
  });
  return fila0 + filas.length;
}

/**
 * Fórmula de cada concepto de la liquidación de un vendedor, o null si es un monto ingresado.
 * Se suma con SUM y no con SUBTOTAL: filtrar las ventas no cambia lo que se paga. Cada resta y cada suma se
 * redondea antes de seguir: el sobrante de los decimales de la computadora puede cambiar un medio céntimo.
 * celdas: las de los montos, en el orden de las filas. rango: el de una columna de la tabla de ventas.
 */
function formulasDeConceptos(filas, celdas, rango, porCompra) {
  let inicio = 0; // desde dónde se suma: la primera fila o el último subtotal
  let base = null; // las comisiones o el último subtotal
  return filas.map((f, i) => {
    if (f.tipo === 'comisiones') { base = i; return `ROUND(SUM(${rango('com')})${f.exceso ? `-${f.exceso / 100}` : ''}${f.agregado ? `+${f.agregado / 100}` : ''},2)`; }
    if (f.tipo === 'sobreprecio') return f.elegido ? null : (porCompra ? `ROUND(SUM(${rango('sc')}),2)` : `MIN(0,ROUND(SUM(${rango('sp')}),2))`);
    if (f.tipo === 'monto') return f.maximo && f.ingresado > f.maximo ? `${f.monto < 0 ? '-' : ''}MIN(${f.ingresado / 100},${f.maximo / 100})` : null;
    if (f.tipo === 'porcentaje') {
      if (base === null || filas[base].monto !== f.base + (f.descontado ?? 0)) return null;
      // Antes de retener se resta el sobreprecio sin compensar, que está en su propia fila. Un periodo cerrado con la
      // regla anterior conserva la suya: se retuvo sobre todo el subtotal.
      const sobre = filas.findIndex((x) => x.tipo === 'sobreprecio');
      if (porCompra && filas[sobre] && !filas[sobre].elegido && filas[base].monto > 0) return `-ROUND(MAX(0,${celdas[base]}+${celdas[sobre]})*${f.porcentaje}%,2)`;
      return `${f.monto * f.base > 0 ? '' : '-'}ROUND(${celdas[base]}*${f.porcentaje}%,2)`;
    }
    const suma = i > inicio ? `ROUND(SUM(${celdas[inicio]}:${celdas[i - 1]}),2)` : null;
    inicio = i; base = i;
    return suma;
  });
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
    // El mismo margen derecho que los montos, para que cifras y textos terminen en la misma vertical.
    v.numFmt = formato ?? '@_ ';
    for (let col = colEtq; col <= colFinVal; col += 1) hoja.getCell(n, col).border = { bottom: p.linea(c.borde, 'hair') };
  });
  return fila0 + datos.length;
}

const moneda = (id, titulo, valor, extra = {}) => ({ id, titulo, valor, numero: true, formato: FORMATO_MONTO, ancho: 11, ...extra });

const ANCHO_PRODUCTO = 38;

/** Fórmula de un monto por cantidad. Una venta excluida suma cero, así que lleva el valor. */
const porCantidad = (monto, porUnidad, d, operacion) => (redondeoDeExcel((porUnidad / 100) * d.cantidad) === monto ? `ROUND(${operacion},2)` : null);

/** Lo que la encargada escribe en su columna de observaciones: PR en una venta Provis y, si hay dudas, que falta revisarla. */
function observacionesDe(d, callar = []) {
  // Que una venta Provis vaya a precio cero es lo habitual: la marca PR ya lo explica.
  const notas = d.observaciones.filter((o) => !callar.includes(o) && !(d.provis && o === TEXTO_OBS[OBS.PRECIO_CERO].nombre)).map((o) => (o === 'Venta Provis' ? 'PR' : o));
  if (d.asumido) notas.push(`La empresa asume ${soles(d.asumido)} de la compra. Motivo: ${d.motivoDescuento}`);
  return `${d.porRevisar ? 'Con observación: ' : ''}${notas.join('. ')}`;
}
const senalarPorRevisar = (p) => (celda, d) => { if (d.porRevisar) { celda.fill = p.aviso; celda.font = p.letra(p.c['advertencia-texto']); } };

/** Columnas de una venta en la hoja con todas las ventas, con lo que no cabe en la hoja del vendedor. */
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
  moneda('com', 'Comisión', (d) => aSoles(d.comision), { fuerte: true, formula: (d, ref) => porCantidad(d.comision, d.comisionUnidad, d, `${ref('cu')}*${ref('cantidad')}`) }),
  moneda('sp', 'Sobreprecio', (d) => aSoles(d.sobreprecio), { ancho: 12,
    formula: (d, ref) => (d.precioReal === null ? null : porCantidad(d.sobreprecio, d.precioVenta - d.precioReal, d, `ROUND(${ref('pv')}-${ref('pr')},2)*${ref('cantidad')}`)) }),
  moneda('total', 'Total de la venta', (d) => aSoles(d.total), { ancho: 12 }),
  { id: 'estado', titulo: 'Estado', valor: (d) => d.estado, ancho: 12 },
  { id: 'obs', titulo: 'Observaciones', valor: (d) => observacionesDe(d), ancho: 50, encoger: true },
];

/**
 * Comisión 1 y 2 de una venta como van en su hoja, y de cuál sale lo que se paga. Una venta Provis no depende del
 * nivel: su comisión ocupa la Comisión 1.
 */
function comisionesDe(d) {
  if (d.provis) return { c1: d.comisionUnidad, c2: null, usa: 'c1', rebaja: 0 };
  const base = d.comisionUnidad + d.rebaja;
  const usa = d.nivelComision >= 2 && d.comision2 === base ? 'c2' : d.comision1 === base ? 'c1' : null;
  return { c1: d.comision1, c2: d.comision2, usa, rebaja: d.rebaja };
}

const columnaVenta = (id, cambios = {}) => ({ ...COLUMNAS_VENTA.find((c) => c.id === id), ...cambios });

/** Columnas de la hoja de un vendedor: lo que viene de SIEERP, el cálculo y las observaciones. */
const columnasDelVendedor = (p) => [
  columnaVenta('fecha'), columnaVenta('documento', { ancho: 25 }), columnaVenta('codigo', { ancho: 13 }), columnaVenta('producto'), columnaVenta('cantidad'), columnaVenta('pv'),
  columnaVenta('total', { ancho: 14, formula: (d, ref) => porCantidad(d.total, d.precioVenta, d, `${ref('pv')}*${ref('cantidad')}`) }),
  columnaVenta('pr', { ancho: 12 }),
  moneda('c1', 'Comisión 1', (d) => aSoles(comisionesDe(d).c1), { ancho: 12 }),
  moneda('c2', 'Comisión 2', (d) => aSoles(comisionesDe(d).c2), { ancho: 12 }),
  columnaVenta('com', { ancho: 14, formula: (d, ref) => {
    const { usa, rebaja } = comisionesDe(d);
    if (!usa || !d.comisionUnidad) return null;
    return porCantidad(d.comision, d.comisionUnidad, d, `${rebaja ? `(${ref(usa)}-${rebaja / 100})` : ref(usa)}*${ref('cantidad')}`);
  } }),
  columnaVenta('sp'),
  // La compra reúne lo que un cliente llevó en un día. El sobreprecio se compensa dentro de ella, y lo que falta va en su primera fila.
  { id: 'compra', titulo: 'Compra', valor: (d) => d.compra, centro: true, ancho: 9 },
  moneda('sc', 'Sobreprecio sin compensar', (d) => aSoles(d.sinCompensar), { ancho: 13,
    formula: (d, ref, todas) => (d.sinCompensar ? `MIN(0,ROUND(SUMIF(${todas('compra')},${ref('compra')},${todas('sp')})${d.asumido ? `+${d.asumido / 100}` : ''},2))` : null) }),
  // Si no llegó a la cuota, lo dice el pie: repetirlo en cada venta taparía lo que sí hay que mirar.
  columnaVenta('obs', { ancho: 42, valor: (d) => observacionesDe(d, [BAJO_LA_CUOTA]), estilo: senalarPorRevisar(p) }),
];
const GRUPOS_VENDEDOR = [['Datos de SIEERP', 1, 7], ['Cálculo', 8, 12], ['Compensación', 13, 14], ['Anotaciones', 15, 15]];
const TOTALES_VENTA = { com: true, sp: true, total: true };
const TOTALES_DEL_VENDEDOR = { ...TOTALES_VENTA, sc: true };

/** «celdas» da, por código de vendedor, las celdas de su hoja: así cada cifra del resumen lleva a su origen. */
function hojaResumen(hoja, p, reporte, celdas) {
  const conceptos = reporte.conceptos;
  const deSuHoja = (dato) => (v) => celdas.get(v.codigo)[dato] ?? null;
  const columnas = [
    { id: 'codigo', titulo: 'Código', valor: (v) => v.codigo, ancho: 8, centro: true },
    { id: 'vendedor', titulo: 'Vendedor', valor: (v) => v.nombre + (v.retirado ? ' (retirado)' : v.desconocido ? ' (sin registrar)' : ''), ancho: 38, fuerte: true },
    { id: 'dias', titulo: 'Días trabajados', valor: (v) => v.cuota?.dias ?? null, formula: deSuHoja('dias'), numero: true, centro: true, ancho: 10 },
    moneda('c1', 'Cuota nivel 1', (v) => aSoles(v.cuotas[0]), { formula: deSuHoja('c1') }),
    moneda('c2', 'Cuota nivel 2', (v) => aSoles(v.cuotas[1]), { formula: deSuHoja('c2') }),
    moneda('ventas', 'Ventas', (v) => aSoles(v.ventas), { ancho: 12, formula: deSuHoja('ventas') }),
    { id: 'avance', titulo: 'Avance de cuota', valor: (v) => v.avance, formula: deSuHoja('avance'), numero: true, formato: FORMATO_PORCENTAJE, ancho: 10, estilo: (celda, v) => { celda.numFmt = formatoAvance(v.avance); } },
    { id: 'nivel', titulo: 'Nivel', valor: (v) => v.nivel, ancho: 17, centro: true, estilo: (celda, v) => aplicarNivel(celda, p, v) },
    ...conceptos.map((k, i) => moneda(`k${i}`, k.nombre, (v) => aSoles(v.filas[i].monto), {
      fuerte: k.tipo === 'total' || k.tipo === 'subtotal', ancho: 12, formula: deSuHoja(`k${i}`),
      estilo: k.tipo === 'total' ? (celda) => { celda.font = p.letra(p.c.primario, { bold: true }); } : undefined,
    })),
    moneda('sobreprecio', 'Saldo de sobreprecio', (v) => aSoles(v.sobreprecio), { ancho: 12, formula: deSuHoja('sobreprecio') }),
  ];
  const n = columnas.length;
  membrete(hoja, p, reporte, { titulo: reporte.titulo, subtitulo: reporte.periodo.nombre }, n);
  const [total, comisiones, ventas] = tarjetas(hoja, p, [
    [reporte.nombreTotal, aSoles(reporte.totales.totalAPagar), FORMATO_SOLES, [1, 2]],
    ['Comisiones', aSoles(reporte.totales.comisiones), FORMATO_SOLES, [3, 5]],
    ['Ventas del periodo', aSoles(reporte.totales.ventas), FORMATO_SOLES, [6, 8]],
    ['Vendedores', reporte.vendedores.length, null, [9, 10]],
  ]);
  const primerConcepto = 9;
  const totales = Object.fromEntries(columnas.filter((col) => col.formato === FORMATO_MONTO && !['c1', 'c2'].includes(col.id)).map((col) => [col.id, true]));
  const { encabezado, primera, ultima, rango } = tabla(hoja, p, columnas, reporte.vendedores, {
    totales, alto: 20,
    grupos: [['Vendedor', 1, 2], ['Cuota', 3, 8], ['Liquidación', primerConcepto, primerConcepto + conceptos.length - 1], ['Control', n, n]],
  });
  const columnaDe = (tipo) => `k${conceptos.findIndex((k) => k.tipo === tipo)}`;
  total.value = conFormula(`SUM(${rango(columnaDe('total'))})`, total.value);
  comisiones.value = conFormula(`SUM(${rango(columnaDe('comisiones'))})`, comisiones.value);
  ventas.value = conFormula(`SUM(${rango('ventas')})`, ventas.value);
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

/**
 * Hoja de un vendedor: sus ventas y, al pie, la cuota a la izquierda y la liquidación bajo la columna «Comisión».
 * Devuelve las celdas que usa el resumen: { ventas, dias, c1, c2, avance, k0…, sobreprecio }.
 */
function hojaVendedor(libro, p, reporte, v, usados) {
  const { c } = p;
  const columnas = columnasDelVendedor(p);
  const hoja = libro.addWorksheet(nombreHoja(`${v.codigo} ${v.nombre}`, usados), { properties: { tabColor: { argb: argb(c['primario-borde']) } } });
  membreteBreve(hoja, p, { titulo: v.nombre, subtitulo: `Código ${v.codigo}. ${reporte.periodo.nombre}. Montos en soles.`, avisos: v.avisos }, columnas.length);
  const { encabezado, rango } = tabla(hoja, p, columnas, v.detalle, { totales: TOTALES_DEL_VENDEDOR, grupos: GRUPOS_VENDEDOR, banda: (d) => d.compra % 2 === 0 });
  hoja.views = [{ state: 'frozen', ySplit: encabezado, showGridLines: false }];
  hoja.addRow([]).height = 12;

  const fila0 = hoja.lastRow.number + 1;
  const cuota = v.cuota;
  const concedido = v.nivelCuota > v.nivelAlcanzado;
  const conDias = cuota?.proporcional || cuota?.motivoDias;
  // [id, etiqueta, valor, formato, fórmula]. La fórmula recibe la celda de cada dato y el rango de una columna de ventas.
  const datos = [
    ['ventas', 'Ventas', aSoles(v.ventas), FORMATO_MONTO, (_, col) => `SUM(${col('total')})`],
    ...(conDias ? [['dias', 'Días trabajados', cuota.dias, '0_ '], ['diasPeriodo', 'Días del periodo', cuota.diasPeriodo, '0_ ']] : []),
    ...(cuota?.motivoDias ? [['motivoDias', 'Motivo de los días', cuota.motivoDias]] : []),
    ...(cuota?.proporcional ? v.cuotas.map((_, i) => [`completa${i + 1}`, `Cuota nivel ${i + 1} completa`, aSoles(cuota.completas[i]), FORMATO_MONTO]) : []),
    ...v.cuotas.map((q, i) => [`c${i + 1}`, `Cuota nivel ${i + 1}${cuota?.proporcional ? ' (proporcional)' : ''}`, aSoles(q), FORMATO_MONTO,
      cuota?.proporcional && redondeoDeExcel((cuota.completas[i] / 100) * cuota.dias / cuota.diasPeriodo) === q
        ? (celda) => `ROUND(${celda[`completa${i + 1}`]}*${celda.dias}/${celda.diasPeriodo},2)` : null]),
    ...(v.avance === null ? [] : [['avance', 'Avance de cuota', v.avance, `${formatoAvance(v.avance)}_ `, (celda) => `${celda.ventas}/${celda.c1}`]]),
    ['nivel', 'Nivel', v.nivel],
    ...(concedido ? [['motivoNivel', 'Motivo del nivel', cuota.motivoNivel ?? ''], ['autorizadoPor', 'Confirmado por', cuota.autorizadoPor ?? '']] : []),
    ...(v.provis?.deposito ? [['provis', 'Depósito en tarjeta Provis', aSoles(v.provis.deposito), FORMATO_MONTO]] : []),
    ['sobreprecio', 'Saldo de sobreprecio', aSoles(v.sobreprecio), FORMATO_MONTO, (_, col) => `ROUND(SUM(${col('sp')}),2)`],
  ];
  const finCuota = listaDeDatos(hoja, p, 'Cuota', datos.map(([, ...dato]) => dato), fila0, [1, 4, 4], 3);
  const finLiquidacion = estadoLiquidacion(hoja, p, v.filas, fila0, [8, 10, 11]);
  while (hoja.lastRow.number < Math.max(finCuota, finLiquidacion)) hoja.addRow([]);

  const conceptos = v.filas.map((_, i) => `K${fila0 + 1 + i}`);
  const celda = Object.fromEntries(datos.map(([id], i) => [id, `D${fila0 + 1 + i}`]));
  const poner = (donde, formula) => { if (formula) hoja.getCell(donde).value = conFormula(formula, hoja.getCell(donde).value); };
  if (v.detalle.length) {
    formulasDeConceptos(v.filas, conceptos, rango, v.porCompra).forEach((formula, i) => poner(conceptos[i], formula));
    datos.forEach(([id, , , , formula]) => poner(celda[id], formula?.(celda, rango)));
  }
  if (v.excluidas.length) {
    hoja.addRow([]).height = 14;
    bloque(hoja, hoja.addRow([]).number, 1, columnas.length, `Ventas excluidas (${v.excluidas.length}). No suman en las ventas, la cuota ni la comisión.`, { font: p.letra(c.primario, { size: 12, bold: true }) });
    tabla(hoja, p, columnas, v.excluidas, { filtro: false });
  }
  hoja.addRow([]).height = 10;
  bloque(hoja, hoja.addRow([]).number, 1, columnas.length, datosDeEmision(reporte), { font: p.letra(c['tinta-3'], { size: 9 }), alignment: { vertical: 'middle', horizontal: 'left', indent: 1 } });
  prepararImpresion(hoja, `${v.nombre}. ${reporte.periodo.nombre}`, encabezado);

  // Referencias fijas: si se ordena el resumen, cada fila conserva las cifras de su vendedor.
  const deEstaHoja = (direccion) => `'${hoja.name.replace(/'/g, "''")}'!$${direccion[0]}$${direccion.slice(1)}`;
  const visibles = { ventas: celda.ventas, dias: celda.dias, c1: celda.c1, c2: celda.c2, avance: celda.avance, sobreprecio: celda.sobreprecio };
  return Object.fromEntries([...Object.entries(visibles), ...conceptos.map((k, i) => [`k${i}`, k])].filter(([, d]) => d).map(([id, d]) => [id, deEstaHoja(d)]));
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
  // El resumen va primero en el libro, pero se llena al final: sus cifras vienen de la hoja de cada vendedor.
  const resumen = varios && libro.addWorksheet(nombreHoja('Resumen', usados), { properties: { tabColor: { argb: argb(p.c.primario) } }, views: [{ showGridLines: false }] });
  const celdas = new Map(reporte.vendedores.map((v) => [v.codigo, hojaVendedor(libro, p, reporte, v, usados)]));
  if (varios) {
    hojaResumen(resumen, p, reporte, celdas);
    hojaVentas(libro, p, reporte, usados, 'Todas las ventas', 'detalle');
    if (reporte.vendedores.some((v) => v.excluidas.length)) hojaVentas(libro, p, reporte, usados, 'Ventas excluidas', 'excluidas');
  }
  const buffer = await libro.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
