// Todos los montos del cálculo se guardan en céntimos enteros para evitar
// errores de redondeo como 0.1 + 0.2 = 0.30000000000000004.

/**
 * Redondea al entero más cercano; los .5 se alejan del cero (−0,5 → −1). El margen cubre los .5 que la
 * computadora guarda un poco por debajo: 50 × 2,01 queda en 100,49999999999999 y es 100,5.
 */
export function redondear(valor) {
  return Math.sign(valor) * Math.round(Math.abs(valor) + 1e-6);
}

/** Convierte soles (número o texto «27.9») a céntimos enteros. */
export function aCentimos(soles) {
  if (soles === null || soles === undefined || soles === '') return null;
  const n = typeof soles === 'number' ? soles : Number(String(soles).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return redondear(n * 100);
}

/** Monto por unidad (céntimos) × cantidad (puede tener decimales: 8,64 m²). */
export function porCantidad(centimosPorUnidad, cantidad) {
  return redondear(centimosPorUnidad * cantidad);
}

/** Porcentaje de un monto: porcentaje(1175001, 50) → 587501. */
export function porcentaje(centimos, pct) {
  return redondear((centimos * pct) / 100);
}

export function sumar(montos) {
  return montos.reduce((acc, m) => acc + (m ?? 0), 0);
}

const MILES_CON_PUNTO = /^-?[1-9]\d{0,2}(\.\d{3})+$/;
const MILES_CON_COMA = /^-?[1-9]\d{0,2}(,\d{3})+$/;

/**
 * Lecturas posibles de un número escrito como texto en un Excel. Con coma y punto, el último separa los
 * decimales. «1,250» puede ser mil doscientos cincuenta o uno con veinticinco: devuelve las dos.
 * @returns {number[]} vacío si no hay dato, [NaN] si no es un número
 */
export function lecturasDeNumero(v) {
  if (typeof v === 'number') return [Number.isFinite(v) ? v : NaN];
  let t = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace('−', '-').replace(/^(-?)S\/\.?/i, '$1');
  // Miles con apóstrofo, como se escribe a mano en el Perú: «1'250.50».
  if (/^-?\d{1,3}(['’´]\d{3})+([.,]\d{1,2})?$/.test(t)) t = t.replace(/['’´]/g, '').replace(',', '.');
  if (t === '') return [];
  t = t.replace(/^\((.+)\)$/, '-$1').replace(/^([^-].*)-$/, '-$1');
  if (/^-?\d+$/.test(t)) return [Number(t)];
  if (t.includes(',') && t.includes('.')) {
    const [miles, decimal] = t.lastIndexOf(',') > t.lastIndexOf('.') ? ['.', ','] : [',', '.'];
    const partes = t.split(decimal);
    const entero = partes[0].split(miles);
    const bien = partes.length === 2 && /^\d+$/.test(partes[1]) && /^-?\d{1,3}$/.test(entero[0]) && entero.slice(1).every((g) => /^\d{3}$/.test(g));
    return [bien ? Number(`${entero.join('')}.${partes[1]}`) : NaN];
  }
  const sinMiles = Number(t.replace(/[.,]/g, ''));
  if (/[.,].*[.,]/.test(t)) return [MILES_CON_COMA.test(t) || MILES_CON_PUNTO.test(t) ? sinMiles : NaN];
  const conDecimales = /^-?\d*[.,]\d+$/.test(t) ? Number(t.replace(',', '.')) : NaN;
  return MILES_CON_COMA.test(t) || MILES_CON_PUNTO.test(t) ? [conDecimales, sinMiles] : [conDecimales];
}

/**
 * Lee un monto escrito por una persona o copiado de Excel: «40,95», «1 200,50», «1.200,50», «1,200.50» o
 * «1200.5». Un grupo final de tres cifras son miles: «170,000» y «170.000» son ciento setenta mil.
 * Devuelve céntimos, null si está vacío, o NaN si no se entiende.
 */
export function leerMonto(texto) {
  const lecturas = lecturasDeNumero(texto);
  if (!lecturas.length) return null;
  const n = lecturas.at(-1);
  return Number.isNaN(n) ? NaN : aCentimos(n);
}
