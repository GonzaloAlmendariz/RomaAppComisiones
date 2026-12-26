// Configuración de reglas de un periodo. Son datos, no código: se ajustan aquí o desde
// la pantalla Reglas, sin tocar el cálculo.

/**
 * Tipos de concepto de la liquidación:
 *   comisiones  suma de la comisión de las líneas del vendedor
 *   monto       monto por vendedor que se ingresa en el periodo (signo +1 suma, −1 resta)
 *   sobreprecio lo que cada compra vendió por debajo del precio real y no compensó (compras.js)
 *   subtotal    muestra lo acumulado; es la base de los porcentajes que siguen
 *   porcentaje  porcentaje del último subtotal (signo −1 para retenciones)
 *   total       resultado final
 */
export const CONCEPTOS_PREDETERMINADOS = Object.freeze([
  { codigo: 'COMISIONES', nombre: 'Comisiones', tipo: 'comisiones', etiquetaExcel: 'TOTAL' },
  // Comisión de las ventas Provis: se deposita en una tarjeta de consumo, hasta S/ 500, y por eso sale de lo que
  // se paga antes de la retención. Sin un monto escrito, es la suma de las ventas Provis (calcularLiquidacion).
  { codigo: 'PROVISION_DEPOSITO', nombre: 'Tarjeta Provis', tipo: 'monto', signo: -1, maximo: 50000, etiquetaExcel: 'PROVIS-DPST' },
  // Lo que se pagó de menos en un periodo ya cerrado. Lleva la retención, como cualquier comisión.
  { codigo: 'CORRECCION_ANTERIOR', nombre: 'Comisión pendiente de otro periodo', tipo: 'monto', signo: 1 },
  { codigo: 'SUBTOTAL', nombre: 'Subtotal', tipo: 'subtotal', etiquetaExcel: 'SUB TOTAL' },
  { codigo: 'RETENCION', nombre: 'Retención', tipo: 'porcentaje', porcentaje: 50, signo: -1, etiquetaExcel: 'RET 50 %' },
  // El sobreprecio negativo de unas ventas se compensa con el positivo de otras de la misma compra; lo que falta se descuenta.
  { codigo: 'SOBREPRECIO', nombre: 'Sobreprecio sin compensar', tipo: 'sobreprecio', signo: -1, etiquetaExcel: 'SOBREPRECIO' },
  { codigo: 'CELULAR', nombre: 'Descuento por celular', tipo: 'monto', signo: -1, etiquetaExcel: 'CELULAR' },
  { codigo: 'ANULADOS', nombre: 'Facturas anuladas', tipo: 'monto', signo: -1, etiquetaExcel: 'ANULADO' },
  { codigo: 'PRESTAMO', nombre: 'Préstamo u otros gastos', tipo: 'monto', signo: -1, etiquetaExcel: 'PRESTAMO' },
  // Un total en contra se descuenta en el periodo siguiente. Va después de la retención porque ya la llevó.
  { codigo: 'SALDO_ANTERIOR', nombre: 'Saldo en contra del periodo anterior', tipo: 'monto', signo: -1 },
  { codigo: 'TOTAL_A_PAGAR', nombre: 'Total a pagar', tipo: 'total', etiquetaExcel: 'TOTAL A PAGAR' },
]);

/**
 * Montos del Excel de comisiones que no salen de sus ventas ni de sus descuentos, como un total escrito a mano. Solo
 * están en la liquidación si se elige usarlos (eleccionExcel.js). antesDe: tipo del concepto al que preceden.
 */
export const AJUSTES = Object.freeze([
  { codigo: 'AJUSTE_COMISIONES', nombre: 'Ajuste de comisiones según el Excel', tipo: 'monto', signo: 1, conSigno: true, antesDe: 'subtotal' },
  { codigo: 'AJUSTE_TOTAL', nombre: 'Ajuste del total según el Excel', tipo: 'monto', signo: 1, conSigno: true, antesDe: 'total' },
]);
const CODIGOS_DE_AJUSTE = new Set(AJUSTES.map((a) => a.codigo));
/** Los conceptos con que empieza otro periodo: un ajuste es del periodo en que se eligió. */
export const sinAjustes = (conceptos = []) => conceptos.filter((c) => !CODIGOS_DE_AJUSTE.has(c.codigo));
export const esAjuste = (codigo) => CODIGOS_DE_AJUSTE.has(codigo);

/** Concepto que se llena solo con la comisión de las ventas Provis. */
export const CONCEPTO_PROVIS = 'PROVISION_DEPOSITO';

/** El código es el inicio de la columna FPago de SIEERP: «T TARJETA», «CC CALIDDA». */
export const RECARGOS_PREDETERMINADOS = Object.freeze([
  { formaPago: 'T', nombre: 'tarjeta', porcentaje: 5 },
  { formaPago: 'CC', nombre: 'crédito Cálidda', porcentaje: 5 },
]);

/** «T TARJETA» → «T»: SIEERP escribe el código y luego el nombre. */
export const codigoFormaPago = (forma) => String(forma ?? '').trim().split(/\s+/)[0].toUpperCase();

/** Porcentaje de recargo que corresponde a la forma de pago de una venta (0 si no tiene). */
export function recargoDe(formaPago, recargos = []) {
  const codigo = codigoFormaPago(formaPago);
  return recargos.find((r) => r.formaPago.toUpperCase() === codigo)?.porcentaje ?? 0;
}

/**
 * Nivel de cuota con que se paga la comisión de un producto:
 *   nivel 0  no alcanzó la cuota 1: no hay comisión, solo el sueldo base
 *   nivel 1  Comisión 1
 *   nivel 2  Comisión 2; si el producto no tiene, la Comisión 1
 * Un producto que solo tiene Comisión 2 no paga nada en el nivel 1.
 */
export function comisionSegunNivel(comision1, comision2, nivel) {
  if (nivel >= 2) return comision2 ?? comision1 ?? 0;
  if (nivel === 1) return comision1 ?? 0;
  return 0;
}

/** Agrega a unos conceptos los de arrastre entre periodos que les falten, cada uno en su lugar. */
export function conArrastre(conceptos = []) {
  const agregar = (lista, codigo, tipoSiguiente) => {
    const i = lista.findIndex((c) => c.tipo === tipoSiguiente);
    if (i < 0 || lista.some((c) => c.codigo === codigo)) return lista;
    return lista.toSpliced(i, 0, { ...CONCEPTOS_PREDETERMINADOS.find((c) => c.codigo === codigo) });
  };
  return agregar(agregar(conceptos, 'CORRECCION_ANTERIOR', 'subtotal'), 'SALDO_ANTERIOR', 'total');
}

export function configPredeterminada() {
  return {
    // Hasta que se confirme la lectura del cuestionario, todo monto se anuncia como provisional.
    porConfirmar: true,
    // Recargo sobre el precio de lista cuando el cliente paga con tarjeta o con crédito Cálidda.
    // Cambia con el tiempo (Cálidda llegó a ser 8 %), por eso es un porcentaje por forma de pago.
    recargos: RECARGOS_PREDETERMINADOS.map((r) => ({ ...r })),
    // Códigos de observación que no deben marcar la línea como «Por revisar».
    observacionesIgnoradas: [],
    // { [codigoVendedor]: [cuotaNivel1, cuotaNivel2] } en céntimos
    cuotas: {},
    conceptos: CONCEPTOS_PREDETERMINADOS.map((c) => ({ ...c })),
  };
}

/**
 * Configuración guardada antes de las respuestas del cuestionario → reglas vigentes. Conserva las
 * cuotas, la retención, los montos y el porcentaje de recargo. Como el cálculo cambia, el periodo
 * vuelve a quedar por confirmar, también si estaba cerrado.
 * @param montos montos del periodo por vendedor: la Cuota Celima solo se conserva si se usó
 */
export function migrarReglas(config, montos = {}) {
  if (config.recargos) return config;
  const { factorPrecioReal, formasConRecargo: _, comisionSegun: __, precioBaseDe: ___, ...resto } = config;
  const porcentaje = Number.isFinite(factorPrecioReal) ? Math.round((factorPrecioReal - 1) * 10000) / 100 : null;
  const antes = new Map((config.conceptos ?? []).map((c) => [c.codigo, c]));
  const conceptos = CONCEPTOS_PREDETERMINADOS.map((c) => (
    c.tipo === 'porcentaje' && antes.has(c.codigo) ? { ...c, porcentaje: antes.get(c.codigo).porcentaje } : { ...c }));
  if (antes.has('CUOTA_CELIMA') && Object.values(montos).some((m) => m?.CUOTA_CELIMA)) {
    conceptos.splice(conceptos.findIndex((c) => c.tipo === 'subtotal'), 0, { ...antes.get('CUOTA_CELIMA') });
  }
  return {
    ...resto,
    conceptos,
    recargos: RECARGOS_PREDETERMINADOS.map((r) => ({ ...r, porcentaje: porcentaje ?? r.porcentaje })),
    porConfirmar: true,
  };
}
