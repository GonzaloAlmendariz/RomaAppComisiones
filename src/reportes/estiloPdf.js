// Estilos del PDF de liquidación. Las medidas van en puntos de impresión (A4 = 595 × 842),
// no en píxeles de pantalla; los colores vienen de identity.json a través de los tokens.
//
// Criterio: el de un estado financiero. Mucho aire, una sola familia de color (el azul de la
// marca con sus tintes), títulos y cifras grandes en serifa, el resto en Roboto, montos
// alineados a la derecha y la liquidación con raya simple en el subtotal y doble en el total.

import { Font, StyleSheet } from '@react-pdf/renderer';

export const SERIF = 'Source Serif';
export const SANS = 'Roboto';

let registradas = false;

/** fuentes: { sans: { 400, 500, 700 }, serif: { 400, 600, '400i' } } con la ruta o URL de cada archivo. */
export function registrarFuentes(fuentes) {
  if (registradas) return;
  const variantes = (lista) => Object.entries(lista).map(([peso, src]) => ({
    src, fontWeight: Number.parseInt(peso, 10), fontStyle: peso.endsWith('i') ? 'italic' : 'normal',
  }));
  Font.register({ family: SANS, fonts: variantes(fuentes.sans) });
  Font.register({ family: SERIF, fonts: variantes(fuentes.serif) });
  // Sin guiones de corte: los nombres de productos y personas se leen enteros.
  Font.registerHyphenationCallback((palabra) => [palabra]);
  registradas = true;
}

export const MEDIDA = {
  margenX: 50,
  margenArriba: 76,
  margenAbajo: 64,
  franja: 5,
  marca: 16,
  marcaPortada: 34,
  avatar: 44,
  firma: 150,
  bandaPortada: 360,
};

export function crearEstilos(c) {
  const fila = { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.4, borderBottomColor: c.borde, paddingVertical: 4 };
  const etiqueta = { fontSize: 6.5, fontWeight: 500, color: c['tinta-3'], letterSpacing: 1.1, textTransform: 'uppercase' };
  const pastilla = { fontSize: 6.8, fontWeight: 500, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 7, alignSelf: 'flex-start' };
  return StyleSheet.create({
    pagina: {
      fontFamily: SANS, fontSize: 8.8, color: c['tinta-1'], lineHeight: 1.4,
      paddingTop: MEDIDA.margenArriba, paddingBottom: MEDIDA.margenAbajo, paddingHorizontal: MEDIDA.margenX,
    },
    etiqueta,

    // ───── Portada ─────
    portada: { fontFamily: SANS, fontSize: 9, color: c['tinta-1'], lineHeight: 1.4 },
    portadaBanda: {
      height: MEDIDA.bandaPortada, backgroundColor: c.primario, paddingHorizontal: 56, paddingTop: 56, paddingBottom: 40,
      justifyContent: 'space-between',
    },
    portadaMarca: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    portadaMarcaTexto: { fontSize: 8, fontWeight: 500, letterSpacing: 2.2, textTransform: 'uppercase', color: c['sobre-primario'] },
    portadaAntetitulo: { fontSize: 8, fontWeight: 500, letterSpacing: 2.2, textTransform: 'uppercase', color: c['sobre-primario-suave'], marginBottom: 10 },
    portadaTitulo: { fontFamily: SERIF, fontWeight: 600, fontSize: 38, lineHeight: 1.12, color: c['sobre-primario'] },
    portadaPeriodo: { fontFamily: SERIF, fontStyle: 'italic', fontWeight: 400, fontSize: 15, lineHeight: 1.3, color: c['sobre-primario-suave'], marginTop: 10 },
    portadaFilete: { width: 48, height: 2, backgroundColor: c['sobre-primario-suave'], marginTop: 22 },
    portadaCuerpo: { paddingHorizontal: 56, paddingTop: 34 },
    portadaTotal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingBottom: 18, borderBottomWidth: 0.6, borderBottomColor: c['borde-fuerte'] },
    portadaTotalValor: { fontFamily: SERIF, fontWeight: 600, fontSize: 30, lineHeight: 1.3, color: c.primario, marginTop: 4 },
    portadaDatos: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 18 },
    portadaDato: { width: '33.33%', marginBottom: 14, paddingRight: 10 },
    portadaDatoValor: { fontSize: 10, marginTop: 3, color: c['tinta-1'] },
    indice: { marginTop: 8 },
    indiceFila: { flexDirection: 'row', alignItems: 'baseline', paddingVertical: 6, borderBottomWidth: 0.4, borderBottomColor: c.borde },
    indiceNumero: { width: 22, fontFamily: SERIF, fontWeight: 600, fontSize: 11, lineHeight: 1.3, color: c.primario },
    indiceTexto: { flex: 1, fontSize: 9.5 },
    indiceDetalle: { fontSize: 8, color: c['tinta-3'] },
    portadaPie: {
      position: 'absolute', bottom: 34, left: 56, right: 56, flexDirection: 'row', justifyContent: 'space-between',
      fontSize: 7, color: c['tinta-3'], paddingTop: 8, borderTopWidth: 0.4, borderTopColor: c.borde,
    },

    // ───── Marco de cada hoja ─────
    franja: { position: 'absolute', top: 0, left: 0, right: 0, height: MEDIDA.franja, backgroundColor: c.primario },
    encabezado: {
      position: 'absolute', top: 30, left: MEDIDA.margenX, right: MEDIDA.margenX,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingBottom: 9, borderBottomWidth: 0.5, borderBottomColor: c['borde-fuerte'],
    },
    marcaGrupo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    marcaNombre: { fontSize: 7, fontWeight: 700, letterSpacing: 1.4, textTransform: 'uppercase', color: c.primario },
    encabezadoDerecha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    encabezadoTexto: { fontSize: 7.5, color: c['tinta-3'] },
    pie: {
      position: 'absolute', bottom: 28, left: MEDIDA.margenX, right: MEDIDA.margenX,
      flexDirection: 'row', justifyContent: 'space-between', fontSize: 6.8, color: c['tinta-3'],
    },
    marcaAgua: {
      position: 'absolute', top: '44%', left: 0, right: 0, textAlign: 'center', fontFamily: SERIF, fontWeight: 600,
      fontSize: 92, color: c.advertencia, opacity: 0.055, transform: 'rotate(-32deg)', letterSpacing: 8,
    },

    // ───── Títulos ─────
    antetitulo: { ...etiqueta, color: c.primario, marginBottom: 5 },
    titulo: { fontFamily: SERIF, fontWeight: 600, fontSize: 21, color: c['tinta-1'], lineHeight: 1.3 },
    subtitulo: { fontSize: 9, color: c['tinta-3'], marginTop: 2 },
    seccion: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 13, marginBottom: 6 },
    seccionNumero: { fontFamily: SERIF, fontWeight: 600, fontSize: 10, lineHeight: 1.3, color: c['primario-borde'] },
    seccionTitulo: { fontFamily: SERIF, fontWeight: 600, fontSize: 12.5, lineHeight: 1.3, color: c.primario },
    seccionLinea: { flex: 1, height: 0.5, backgroundColor: c.borde, marginLeft: 4 },

    avisos: {
      gap: 3, marginTop: 12, paddingVertical: 7, paddingHorizontal: 10,
      borderRadius: 4, backgroundColor: c['advertencia-fondo'], fontSize: 8, color: c['advertencia-texto'],
    },
    aviso: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    avisoPunto: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: c.advertencia },

    // ───── Tarjetas de cifras ─────
    cifras: { flexDirection: 'row', gap: 8, marginTop: 16 },
    cifra: { flex: 1, paddingVertical: 9, paddingHorizontal: 11, borderRadius: 4, backgroundColor: c['superficie-2'] },
    cifraPrincipal: { flex: 1.25, backgroundColor: c.primario },
    cifraEtiqueta: etiqueta,
    cifraEtiquetaInversa: { ...etiqueta, color: c['sobre-primario-suave'] },
    cifraValor: { fontFamily: SERIF, fontWeight: 600, fontSize: 14, lineHeight: 1.35, marginTop: 4, color: c['tinta-1'] },
    cifraValorInverso: { fontFamily: SERIF, fontWeight: 600, fontSize: 18, lineHeight: 1.35, marginTop: 2, color: c['sobre-primario'] },
    cifraValorGrande: { fontSize: 21 },
    cifraDetalle: { fontSize: 7, color: c['tinta-3'], marginTop: 2 },
    cifraDetalleInverso: { fontSize: 7, color: c['sobre-primario-suave'], marginTop: 2 },

    // ───── Tablas ─────
    tablaEncabezado: {
      flexDirection: 'row', alignItems: 'flex-end', paddingVertical: 5, borderBottomWidth: 0.9, borderBottomColor: c.primario,
      ...etiqueta, fontWeight: 700, color: c['tinta-2'],
    },
    tablaEncabezadoBanda: {
      flexDirection: 'row', alignItems: 'center', paddingVertical: 5.5, backgroundColor: c.primario, borderRadius: 2,
      ...etiqueta, letterSpacing: 0.6, lineHeight: 1.25, fontWeight: 700, color: c['sobre-primario'],
    },
    fila,
    filaCebra: { ...fila, backgroundColor: c['superficie-2'] },
    filaTotal: {
      flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 0.9, borderTopColor: c['tinta-1'], fontWeight: 700,
    },
    // Doble raya contable bajo un total: dos filetes finos.
    dobleRaya: { height: 2.6, borderTopWidth: 0.7, borderBottomWidth: 0.7, borderColor: c['tinta-1'] },
    filaExcluida: { color: c['tinta-3'] },
    celda: { paddingHorizontal: 5 },
    fin: { textAlign: 'right' },
    fuerte: { fontWeight: 700 },
    nota: { fontSize: 7, color: c['tinta-3'] },
    negativo: { color: c.peligro },
    tablaCompacta: { fontSize: 7.4 },
    filaCompacta: { paddingVertical: 2.6 },
    unaLinea: { maxLines: 1, textOverflow: 'ellipsis' },

    // Mini barra de avance dentro de una celda.
    miniBarra: { height: 3, marginTop: 2.5, backgroundColor: c['zona-base'], borderRadius: 1.5 },
    miniRelleno: { height: 3, backgroundColor: c['dato-total'], borderRadius: 1.5 },

    // Pastillas de nivel.
    pastilla,
    pastillaNivel2: { ...pastilla, backgroundColor: c['exito-fondo'], color: c['exito-texto'] },
    pastillaNivel1: { ...pastilla, backgroundColor: c['info-fondo'], color: c['info-texto'] },
    pastillaBajo: { ...pastilla, backgroundColor: c['neutro-fondo'], color: c['neutro-texto'] },
    pastillaConcedido: { ...pastilla, backgroundColor: c['corregido-fondo'], color: c['corregido-texto'] },
    pastillaBorrador: { ...pastilla, backgroundColor: c['advertencia-fondo'], color: c['advertencia-texto'], letterSpacing: 1, textTransform: 'uppercase' },

    reparto: { flexDirection: 'row', height: 8, marginTop: 9, borderRadius: 4, overflow: 'hidden' },
    leyenda: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    leyendaPunto: { width: 6, height: 6, borderRadius: 3 },
    leyendaLista: { marginTop: 8 },
    bloque: { marginTop: 22 },
    alFinal: { alignItems: 'flex-end' },
    notaSeparada: { fontSize: 7, color: c['tinta-3'], marginTop: 4 },
    cabeceraDetalle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 },
    tituloDetalle: { fontSize: 16 },

    // ───── Estado de la liquidación ─────
    concepto: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.1 },
    conceptoResta: { paddingLeft: 10 },
    conceptoSubtotal: {
      flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3.4, marginTop: 1, marginBottom: 1,
      borderTopWidth: 0.6, borderTopColor: c['tinta-2'], fontWeight: 700,
    },
    conceptoTotal: {
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5, marginTop: 4,
      borderTopWidth: 0.9, borderTopColor: c['tinta-1'],
    },
    conceptoTotalNombre: { fontWeight: 700, fontSize: 10 },
    conceptoTotalValor: { fontFamily: SERIF, fontWeight: 600, fontSize: 13, lineHeight: 1.3, color: c.primario },
    conceptoCero: { color: c['tinta-3'] },
    sobreprecio: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },

    // ───── Página del vendedor ─────
    cabeceraVendedor: { flexDirection: 'row', alignItems: 'stretch', gap: 16, marginBottom: 4 },
    identidad: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatar: {
      width: MEDIDA.avatar, height: MEDIDA.avatar, borderRadius: MEDIDA.avatar / 2, backgroundColor: c['primario-suave'],
      alignItems: 'center', justifyContent: 'center',
    },
    avatarTexto: { fontFamily: SERIF, fontWeight: 600, fontSize: 15, lineHeight: 1.3, color: c.primario },
    pastillas: { flexDirection: 'row', gap: 5, marginTop: 5 },
    totalVendedor: { width: 175, borderRadius: 4, backgroundColor: c.primario, paddingVertical: 11, paddingHorizontal: 14, justifyContent: 'center' },
    columnas: { flexDirection: 'row', gap: 22 },
    columna: { flex: 1 },
    panel: { borderRadius: 4, backgroundColor: c['superficie-2'], paddingVertical: 10, paddingHorizontal: 12 },
    dato: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.4, borderBottomWidth: 0.4, borderBottomColor: c.borde },
    datoUltimo: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3.4 },
    datoEtiqueta: { color: c['tinta-3'], fontSize: 8 },
    datoValor: { textAlign: 'right' },
    datoDerecha: { alignItems: 'flex-end', maxWidth: '62%' },
    pista: { height: 7, marginTop: 10, backgroundColor: c['zona-base'], borderRadius: 3.5, position: 'relative' },
    pistaRelleno: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: c['dato-total'], borderRadius: 3.5 },
    pistaMarca: { position: 'absolute', top: -2.5, bottom: -2.5, width: 1.2, backgroundColor: c['tinta-1'] },
    pistaRotulos: { position: 'relative', height: 10, marginTop: 3 },
    pistaRotulo: { position: 'absolute', top: 0, width: 24, marginLeft: -12, textAlign: 'center', fontSize: 6.5, fontWeight: 500, color: c['tinta-2'] },
    pistaPie: { fontSize: 7, color: c['tinta-3'], marginTop: 3 },
    calculoTexto: { color: c['tinta-2'], marginBottom: 2 },
    cuentas: { marginTop: 4 },
    cuenta: { marginBottom: 6 },
    cuentaFila: { flexDirection: 'row', paddingVertical: 0.7, fontSize: 8, lineHeight: 1.3 },
    cuentaSigno: { width: 12, color: c.primario, fontWeight: 700 },
    cuentaNombre: { flex: 1, color: c['tinta-2'] },
    cuentaResultado: { fontWeight: 700, marginTop: 1, paddingTop: 2, borderTopWidth: 0.6, borderTopColor: c['tinta-2'] },
    cuentaFinal: { color: c.primario, borderTopWidth: 0.9, borderTopColor: c['tinta-1'] },
    paso: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 2.5 },
    pasoCirculo: {
      width: 13, height: 13, borderRadius: 6.5, marginRight: 8, backgroundColor: c['primario-suave'],
      alignItems: 'center', justifyContent: 'center',
    },
    pasoNumero: { color: c.primario, fontSize: 6.8, fontWeight: 700, lineHeight: 1 },
    pasoTexto: { flex: 1, color: c['tinta-2'] },

    // ───── Firmas ─────
    firmas: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
    firma: { width: MEDIDA.firma },
    firmaEspacio: { height: 28, borderBottomWidth: 0.7, borderBottomColor: c['tinta-2'] },
    firmaRol: { ...etiqueta, marginTop: 5 },
    firmaNombre: { fontSize: 8.5, marginTop: 2 },
    firmaFecha: { fontSize: 7, color: c['tinta-3'], marginTop: 6 },
  });
}
