// Si la carga del periodo está completa. Una venta basta para que haya ventas, pero SIEERP se descarga por vendedor
// y por semana: pueden faltar un vendedor (avanceVentas.js) o los últimos días.

import { AVANCE, avancePorVendedor } from './avanceVentas.js';
import { estaConfirmado } from './confirmados.js';
import { diasEntre, hoyIso } from './periodo.js';

/** Las ventas se cargan cada semana: con más días que estos sin ventas, conviene comprobar si falta un archivo. */
const DIAS_DE_CARGA = 7;

/**
 * @returns {{ hasta: string|null, faltan: object[], terminado, alDia, completa }}
 *   faltan     vendedores por confirmar
 *   terminado  si el último día del periodo ya pasó
 *   alDia      si no falta nadie y las ventas llegan hasta esta semana o, si terminó, hasta sus últimos días
 *   completa   si está al día y el periodo terminó
 */
export function situacionDeLaCarga(datos, periodo, hoy = hoyIso()) {
  const { hasta, vendedores } = avancePorVendedor(datos, periodo);
  // Un código sin registrar ya tiene su propia tarea.
  const registrados = new Set(datos.vendedores.map((v) => v.codigo));
  const faltan = vendedores.filter((v) => v.situacion === AVANCE.POR_CONFIRMAR && registrados.has(v.codigo));
  const terminado = hoy > periodo.hasta;
  const limite = terminado ? periodo.hasta : hoy;
  const alDia = Boolean(hasta) && !faltan.length && (diasEntre(hasta, limite) <= DIAS_DE_CARGA || (terminado && estaConfirmado(periodo, 'carga', hasta)));
  return { hasta, faltan, terminado, alDia, completa: alDia && terminado };
}
