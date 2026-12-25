// Columnas del Excel de ventas con un nombre que la app no conoce. Se busca por su contenido qué dato traen, se
// pregunta una vez y la respuesta se recuerda para los archivos siguientes. Funciones puras.
//
// datos.columnasVentas  { [encabezado sin tildes ni espacios]: { nombre, campo } }

import { simple } from './formatos.js';
import { aFechaIso, sinCeros, TIPOS_DOC } from './sieerp.js';

/** Filas que se miran para reconocer una columna. */
const FILAS_DE_MUESTRA = 200;
/** Parte de las celdas que debe parecerse al dato para proponerlo. */
const PARTE_PARA_PROPONER = 0.8;

const texto = (v) => String(v ?? '').trim();
const numero = (v) => (typeof v === 'number' ? v : /^-?\d+(\.\d+)?$/.test(texto(v)) ? Number(v) : NaN);

/** Cómo se reconoce cada dato en una celda. Los montos se reconocen entre sí: cantidad por precio da el total. */
const PARECE = {
  Tdoc: (v) => Boolean(TIPOS_DOC[texto(v).toUpperCase()]),
  Serie: (v) => /^[BF][A-Z0-9]{2,3}$/i.test(texto(v)),
  NroDoc: (v) => /^\d{5,}$/.test(texto(v)),
  Fecha: (v) => Boolean(aFechaIso(v)) && (typeof v !== 'number' || Number.isInteger(v)),
  Est: (v) => /^(ok|anulad[oa]|an)$/i.test(texto(v)),
  FPago: (v) => /contado|tarjeta|credito|crédito|calidda|cálidda|transferencia|yape|deposito|depósito/i.test(texto(v)),
};
const MONTOS = ['Cantidad', 'Precio', 'Total'];

/**
 * Propone qué columna trae cada dato que falta.
 * @param {unknown[][]} filas      filas de ventas, sin el encabezado
 * @param {(string|null)[]} campos dato que ya se reconoció en cada columna
 * @param {number[]} libres        columnas sin reconocer
 * @param {{ vendedores?: string[], productos?: string[] }} conocidos códigos registrados en la app
 * @returns {Record<string, number>} dato → número de columna. Solo si hay una única columna que se le parece
 */
export function proponerColumnas(filas, campos, libres, faltan, { vendedores = [], productos = [] } = {}) {
  const muestra = filas.filter((f) => f?.some((c) => texto(c))).slice(0, FILAS_DE_MUESTRA);
  if (!muestra.length) return {};
  const [deVendedor, deProducto] = [vendedores, productos].map((cs) => new Set(cs.map(sinCeros)));
  const pruebas = {
    ...PARECE,
    cdVend: (v) => deVendedor.has(sinCeros(v)),
    Codigo: (v) => deProducto.has(sinCeros(v)),
  };
  const parte = (i, cumple) => muestra.filter((f) => cumple(f[i], f)).length / muestra.length;
  const valorDe = (f, dato, propuesta) => numero(f[propuesta[dato] ?? campos.indexOf(dato)]);
  const r = {};
  for (const dato of faltan) {
    const montoSolo = MONTOS.includes(dato) && MONTOS.filter((m) => m !== dato).every((m) => campos.includes(m));
    const cumple = montoSolo
      ? (v, f) => {
        const x = (m) => (m === dato ? numero(v) : valorDe(f, m, r));
        return Math.abs(x('Cantidad') * x('Precio') - x('Total')) <= 0.05;
      } : pruebas[dato];
    if (!cumple) continue;
    const parecidas = libres.filter((i) => !Object.values(r).includes(i) && parte(i, cumple) >= PARTE_PARA_PROPONER);
    if (parecidas.length === 1) [r[dato]] = parecidas;
  }
  return r;
}

/** Nombres recordados, para el lector: [encabezado simple, dato]. */
export const columnasRecordadas = (datos) => Object.fromEntries(Object.entries(datos.columnasVentas ?? {}).map(([k, c]) => [k, c.campo]));

/** Recuerda los nombres elegidos. Un dato tiene un solo nombre propio: el último que se eligió. */
export const recordarColumnas = (elegidas) => (datos) => {
  const nuevas = Object.entries(elegidas);
  if (!nuevas.length || nuevas.every(([nombre, campo]) => datos.columnasVentas?.[simple(nombre)]?.campo === campo)) return datos;
  const campos = new Set(nuevas.map(([, campo]) => campo));
  return {
    ...datos,
    columnasVentas: {
      ...Object.fromEntries(Object.entries(datos.columnasVentas ?? {}).filter(([, c]) => !campos.has(c.campo))),
      ...Object.fromEntries(nuevas.map(([nombre, campo]) => [simple(nombre), { nombre, campo }])),
    },
  };
};
