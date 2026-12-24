// Apoyo al registro de datos: qué cambia con lo que se está escribiendo, qué valores
// conviene confirmar y cómo se lee lo que se pega desde Excel. Funciones puras.

import { calcularPeriodo, ESTADO_LINEA } from './calculo.js';
import { leerMonto, redondear, sumar } from './dinero.js';
import { recargoDe } from './reglas.js';

/**
 * Compara el periodo antes y después de un cambio que todavía no se guarda.
 * @param calculo el cálculo vigente del periodo
 * @param cambio  mutador (datos) => datos
 * @returns { ventas, porRevisar, comisiones, total, vendedores: Map(código → { antes, despues }), lineas: Map }
 *          «ventas» cuenta las que cambian de comisión o de estado; el resto son { antes, despues }.
 */
export function compararEfecto(datos, idPeriodo, calculo, cambio) {
  const nuevos = cambio(datos);
  const despues = calcularPeriodo(nuevos, nuevos.periodos.find((p) => p.id === idPeriodo));
  const previas = new Map(calculo.lineas.map((l) => [l.id, l]));
  const totales = (c) => new Map(c.liquidaciones.map((l) => [l.codigoVendedor, l.totalAPagar]));
  const [ta, td] = [totales(calculo), totales(despues)];
  const par = (f) => ({ antes: f(calculo), despues: f(despues) });
  return {
    ventas: despues.lineas.filter((l) => { const a = previas.get(l.id); return a && (a.comision !== l.comision || a.estado !== l.estado); }).length,
    porRevisar: par((c) => c.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length),
    comisiones: par((c) => sumar(c.liquidaciones.map((l) => l.comisiones))),
    total: par((c) => sumar(c.liquidaciones.map((l) => l.totalAPagar))),
    vendedores: new Map([...td].map(([codigo, monto]) => [codigo, { antes: ta.get(codigo) ?? 0, despues: monto }])),
    lineas: new Map(despues.lineas.map((l) => [l.id, l])),
  };
}

/**
 * Lo que un cambio movió en los pagos, para decirlo al guardar: el total del vendedor o, si no se indica
 * uno, el del periodo. null si no movió nada.
 * @param vendedor { codigo, nombre }
 */
export function efectoEnPagos({ vendedores, total }, { vendedor, nombreTotal }) {
  const par = vendedor ? vendedores.get(vendedor.codigo) : total;
  if (!par || par.antes === par.despues) return null;
  return { nombre: vendedor ? `Total de ${vendedor.nombre}` : nombreTotal, ...par };
}

const VECES_INUSUAL = 5;

/** Cuántas veces mayor o menor es un monto que su referencia, o null si es habitual o no hay con qué comparar. */
export function vecesInusual(monto, referencia) {
  if (!Number.isFinite(monto) || !Number.isFinite(referencia) || monto <= 0 || referencia <= 0) return null;
  const veces = monto > referencia ? monto / referencia : referencia / monto;
  return veces >= VECES_INUSUAL ? { veces, mayor: monto > referencia } : null;
}

const CAMPO_DE_ESCALON = { P2: 'precioTienda', P1: 'precioMinimo', BAJO_P1: 'precioMinimo' };

/**
 * Lo escrito en una venta, llevado a la lista de precios. El precio real se guarda sin el recargo de la
 * venta y en el precio al que se vendió: público, de tienda o mínimo.
 */
export function camposParaLista({ precioReal, ...comisiones }, config, linea) {
  if (precioReal === undefined || precioReal === null) return comisiones;
  const precio = redondear(precioReal / (1 + recargoDe(linea.formaPago, config.recargos) / 100));
  return { [CAMPO_DE_ESCALON[linea.escalon] ?? 'precioBase']: precio, ...comisiones };
}

/** Ventas por revisar que son la misma decisión: mismo producto, mismos motivos y mismos precios. */
export function ventasEquivalentes(lineas, linea) {
  const clave = (l) => [l.codigoProducto, l.precioVenta, l.precioReal, [...l.observaciones].sort().join()].join('|');
  const buscada = clave(linea);
  return lineas.filter((l) => l.id !== linea.id && l.estado === ESTADO_LINEA.POR_REVISAR && clave(l) === buscada);
}

const sinCeros = (codigo) => String(codigo).trim().toUpperCase().replace(/^0+(?=.)/, '');

/**
 * Lee un bloque copiado de Excel para una tabla de montos.
 * Si su primera columna trae el código de cada vendedor, cada fila va a su vendedor; si no, se
 * llena desde la celda elegida hacia abajo y hacia la derecha. Una celda vacía no borra nada.
 * @param filas    [{ codigo }] en el orden de la tabla
 * @param columnas [{ id, signo? }]
 * @param desde    { fila, columna } celda elegida
 * @returns { celdas: [{ codigo, columna, texto }], porCodigo, desconocidos: códigos que no están en la tabla,
 *            sobran: filas o datos sin lugar, error: motivo por el que no se pega nada, o null }
 */
export function leerPegado(texto, filas, columnas, desde) {
  const bloque = String(texto).replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((f) => f.split('\t'));
  const indice = new Map();
  filas.forEach((f, i) => { const c = sinCeros(f.codigo); indice.set(c, indice.has(c) ? null : i); });
  const conDatos = bloque.filter((f) => f.some((c) => c.trim() !== ''));
  const codigos = conDatos.map((f) => sinCeros(f[0]));
  const conocidos = codigos.filter((c) => typeof indice.get(c) === 'number').length;
  const distintos = new Set(codigos).size === codigos.length;
  // Un código con cero a la izquierda («01») no es un monto. Sin ceros, se reconoce si la mayoría está en la tabla.
  const porCodigo = conDatos.length > 1 && conDatos.every((f) => f.length > 1 && /^\s*[0-9A-Za-z]{1,6}\s*$/.test(f[0]))
    && (conDatos.some((f) => /^\s*0\d/.test(f[0])) || (distintos && conocidos >= codigos.length / 2));
  if (porCodigo && !distintos) return { celdas: [], porCodigo, desconocidos: [], sobran: 0, error: 'Hay un código repetido en los datos copiados. No se pegó ningún monto.' };
  const desconocidos = porCodigo ? codigos.map((c, i) => (typeof indice.get(c) === 'number' ? null : conDatos[i][0].trim())).filter(Boolean) : [];

  const celdas = [];
  let sobran = 0;
  (porCodigo ? conDatos : bloque).forEach((f, i) => {
    const fila = porCodigo ? indice.get(codigos[i]) : desde.fila + i;
    if (typeof fila !== 'number' || !filas[fila]) { if (!porCodigo && f.some((c) => c.trim() !== '')) sobran += 1; return; }
    (porCodigo ? f.slice(1) : f).forEach((crudo, j) => {
      const limpio = crudo.trim();
      if (!limpio) return;
      const columna = columnas[desde.columna + j];
      if (!columna) { sobran += 1; return; }
      // En el Excel los descuentos van en negativo; aquí la columna ya dice que restan.
      const texto = columna.signo === -1 ? limpio.replace(/^[-−]\s*/, '').replace(/^\((.*)\)$/, '$1') : limpio;
      celdas.push({ codigo: filas[fila].codigo, columna: columna.id, texto });
    });
  });
  return { celdas, porCodigo, desconocidos, sobran, error: null };
}

const noEsMonto = (v) => typeof v === 'number' && Number.isNaN(v);

/**
 * Revisa lo escrito en la fila de un vendedor.
 * @param textos { cuota1?, cuota2?, [concepto]? } solo lo que se escribió
 * @param actuales { cuota1, cuota2, [concepto] } en céntimos o null
 * @param maximos { [concepto]: tope en céntimos }
 * @returns { valores: lo que se puede guardar, errores: { [columna]: mensaje } }
 * Las dos cuotas se guardan juntas: si una no es válida, ninguna cambia.
 */
export function revisarFila(textos, actuales, maximos = {}) {
  const valores = {};
  const errores = {};
  for (const [columna, texto] of Object.entries(textos)) {
    const v = leerMonto(texto);
    if (noEsMonto(v)) errores[columna] = 'Escribe un monto, por ejemplo 42,00.';
    else if (v !== null && v < 0) errores[columna] = 'Escribe el monto sin signo.';
    else if (maximos[columna] && v > maximos[columna]) errores[columna] = `El máximo es S/ ${maximos[columna] / 100}.`;
    else valores[columna] = v;
  }
  const cuotas = ['cuota1', 'cuota2'];
  if (cuotas.some((c) => c in textos)) {
    const [c1, c2] = cuotas.map((c) => (c in valores ? valores[c] : actuales[c] ?? null));
    const escrita = 'cuota2' in textos ? 'cuota2' : 'cuota1';
    if (!cuotas.some((c) => errores[c])) {
      if (c1 === 0 || c2 === 0) errores[c1 === 0 ? 'cuota1' : 'cuota2'] = 'La cuota debe ser mayor que cero.';
      else if (c2 !== null && c1 === null) errores[escrita] = 'Falta el nivel 1.';
      else if (c1 !== null && c2 !== null && c2 <= c1) errores[escrita] = 'El nivel 2 debe ser mayor que el nivel 1.';
    }
    if (cuotas.some((c) => errores[c])) cuotas.forEach((c) => delete valores[c]);
  }
  return { valores, errores };
}
