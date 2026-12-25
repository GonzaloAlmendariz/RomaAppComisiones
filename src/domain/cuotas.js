// Cuota de cada vendedor en un periodo: proporcional a los días que trabajó y con la
// posibilidad de concederle un nivel que no alcanzó, cuando se acercó y se decide tenerle
// consideración. Ambos ajustes viven en periodo.ajustesCuota y no pasan al periodo siguiente.

import { diasEntre } from './periodo.js';

/**
 * Desde qué avance del siguiente nivel se considera que el vendedor quedó cerca
 * (pregunta P18 del cuestionario: falta confirmar el porcentaje).
 */
export const UMBRAL_CERCA = 0.9;

/** Comisión que gana un vendedor sin cuota por cada venta: no tiene un nivel 2 que alcanzar. */
export const NIVEL_SIN_CUOTA = 1;

/** Días de calendario del periodo, contando el primero y el último (30 o 31, según el mes). */
export function diasDelPeriodo(periodo) {
  return diasEntre(periodo.desde, periodo.hasta) + 1;
}

/**
 * Días del periodo en que el vendedor estuvo en la empresa, según su fecha de ingreso y de salida.
 * Las vacaciones no se ven en esas fechas: se indican a mano en los ajustes de la cuota.
 */
export function diasSegunFechas(vendedor, periodo) {
  const desde = vendedor?.fechaIngreso && vendedor.fechaIngreso > periodo.desde ? vendedor.fechaIngreso : periodo.desde;
  const hasta = vendedor?.fechaSalida && vendedor.fechaSalida < periodo.hasta ? vendedor.fechaSalida : periodo.hasta;
  if (hasta < desde) return 0;
  return diasEntre(desde, hasta) + 1;
}

/** Días laborables del periodo, de lunes a sábado. Los feriados se descuentan a mano. */
export function diasLaborables(periodo) {
  const total = Math.max(0, diasDelPeriodo(periodo));
  const inicio = new Date(`${periodo.desde}T00:00:00Z`).getUTCDay();
  return Array.from({ length: total }, (_, i) => (inicio + i) % 7).filter((d) => d !== 0).length;
}

/**
 * Ajustes de la cuota de un vendedor en el periodo: { dias?, diasBase?, motivoDias?, nivel?, motivoNivel?, autorizadoPor?, sinCuota? }.
 * sinCuota: vende sin una meta que alcanzar. No es lo mismo que tener la cuota pendiente de registrar.
 * diasBase: total de días contra el que se cuentan los trabajados; sin él, los de calendario.
 */
export function ajustesDe(periodo, codigo) {
  return periodo?.ajustesCuota?.[codigo] ?? {};
}

/** Los días laborables en que el vendedor estuvo en la empresa, según sus fechas. */
export function laborablesSegunFechas(vendedor, periodo) {
  const desde = vendedor?.fechaIngreso > periodo.desde ? vendedor.fechaIngreso : periodo.desde;
  const hasta = vendedor?.fechaSalida && vendedor.fechaSalida < periodo.hasta ? vendedor.fechaSalida : periodo.hasta;
  return hasta < desde ? 0 : diasLaborables({ desde, hasta });
}

/** Días trabajados que se usan para la cuota: los indicados a mano o, si no hay, los que salen de las fechas. */
export function diasTrabajados(periodo, vendedor, codigo = vendedor?.codigo) {
  const manual = ajustesDe(periodo, codigo).dias;
  if (manual !== null && manual !== undefined) return manual;
  return vendedor ? diasSegunFechas(vendedor, periodo) : diasDelPeriodo(periodo);
}

/** Con qué comisión se paga a quien no tiene cuota en el periodo, y por qué. */
export const textoSinCuota = (cuota) => (cuota?.sinCuota
  ? 'Vende sin cuota, así que cada venta lleva la Comisión 1.'
  : 'No tiene cuota registrada. Hasta que la tenga, sus ventas llevan la Comisión 1.');

/** Cuota proporcional: 100 000 en un periodo de 31 días, con 20 trabajados, queda en 64 516,13. */
export function cuotaProporcional(cuota, dias, diasPeriodo) {
  if (cuota === null || cuota === undefined) return cuota;
  if (dias >= diasPeriodo) return cuota;
  return Math.round((cuota * Math.max(0, dias)) / diasPeriodo);
}

/**
 * Cuota que se usa en la liquidación de un vendedor.
 * @returns {{ cuotas: number[], completas: number[], dias: number, diasPeriodo: number, proporcional: boolean,
 *             nivelConcedido: number|null, motivoNivel: string|null, autorizadoPor: string|null, motivoDias: string|null }}
 */
export function cuotaDelVendedor(periodo, codigo, vendedor) {
  const completas = periodo.config.cuotas?.[codigo] ?? [];
  const ajustes = ajustesDe(periodo, codigo);
  const diasPeriodo = ajustes.diasBase ?? diasDelPeriodo(periodo);
  const dias = Math.min(diasPeriodo, diasTrabajados(periodo, vendedor, codigo));
  const nivel = completas.length && ajustes.nivel ? Math.min(ajustes.nivel, completas.length) : null;
  return {
    completas,
    cuotas: completas.map((c) => cuotaProporcional(c, dias, diasPeriodo)),
    dias,
    diasPeriodo,
    proporcional: completas.length > 0 && dias < diasPeriodo,
    nivelConcedido: nivel,
    motivoNivel: nivel ? ajustes.motivoNivel ?? null : null,
    autorizadoPor: nivel ? ajustes.autorizadoPor ?? null : null,
    // Una cuota registrada manda: si se la asignan después, deja de estar sin cuota.
    sinCuota: Boolean(ajustes.sinCuota) && !completas.length,
    laborables: Boolean(ajustes.diasBase),
    motivoDias: ajustes.motivoDias ?? null,
  };
}
