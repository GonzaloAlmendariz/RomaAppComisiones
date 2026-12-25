// Pagos que conviene confirmar antes del cierre. Se comparan con los periodos cerrados del mismo vendedor, así que
// sin periodos cerrados no hay avisos. Ninguno impide cerrar: se corrige o se da por bueno (confirmados.js).

import { calcularPeriodo } from './calculo.js';
import { estaConfirmado } from './confirmados.js';
import { vecesInusual } from './registro.js';
import { CONCEPTO_PROVIS } from './reglas.js';

export const AVISO_PAGO = Object.freeze({
  MONTO: 'monto', VENTAS_DE_MAS: 'ventas-de-mas', VENTAS_DE_MENOS: 'ventas-de-menos', COMISION: 'comision', NEGATIVO: 'negativo', PROVIS: 'provis', SALDO: 'saldo',
});

/** Con cuántos periodos cerrados se compara. También los que debe tener con Provis para que extrañe no tener ninguna. */
const PERIODOS = 3;
/** La comisión por sol vendido varía poco: basta el triple. Subir un nivel de cuota la puede duplicar. */
const VECES_COMISION = 3;
/** Una diferencia menor que S/ 50 no se señala, aunque sea de varias veces. */
const DIFERENCIA_MINIMA = 5000;
/** Conceptos que por su naturaleza cambian de un periodo a otro. */
const OCASIONALES = new Set([CONCEPTO_PROVIS, 'CORRECCION_ANTERIOR', 'SALDO_ANTERIOR']);

const cerradosAntes = (datos, periodo) => datos.periodos.filter((p) => p.desde < periodo.desde).sort((a, b) => b.desde.localeCompare(a.desde));
const montoDe = (liq, codigo) => Math.abs(liq.filas.find((f) => f.codigo === codigo)?.monto ?? 0);
/** Bajo la cuota solo cobra sus ventas Provis: su comisión no se compara con la de un periodo en que sí la alcanzó. */
const bajoLaCuota = (liq) => liq.cuotas?.length > 0 && liq.nivelCuota === 0;
const huboProvis = (liq) => liq.provis?.cantidad > 0 || montoDe(liq, CONCEPTO_PROVIS) > 0;

/** Lo que cambió tanto que conviene mirarlo, del mismo vendedor: { tipo, valor, antes, ...}. */
function senalesDe(liq, previas, conceptos) {
  const senales = [];
  for (const c of conceptos.filter((x) => x.tipo === 'monto' && !OCASIONALES.has(x.codigo))) {
    const ahora = montoDe(liq, c.codigo);
    const antes = previas.map((l) => montoDe(l, c.codigo)).filter((m) => m > 0);
    if (!antes.length) continue;
    const referencia = Math.max(...antes);
    if (vecesInusual(ahora, referencia)?.mayor && ahora - referencia >= DIFERENCIA_MINIMA) {
      senales.push({ tipo: AVISO_PAGO.MONTO, concepto: c.codigo, nombreConcepto: c.nombre, valor: ahora, antes: antes[0], peso: ahora - referencia });
    }
  }

  const ventas = previas.map((l) => l.ventas).filter((v) => v > 0);
  const [mayor, menor] = [Math.max(...ventas), Math.min(...ventas)];
  const subio = ventas.length && vecesInusual(liq.ventas, mayor)?.mayor;
  // Con días trabajados de menos, vender poco es lo esperable.
  const bajo = ventas.length && !liq.cuota?.proporcional && liq.ventas * 5 <= menor;
  if (subio) senales.push({ tipo: AVISO_PAGO.VENTAS_DE_MAS, valor: liq.ventas, antes: ventas[0], peso: liq.ventas - mayor });
  else if (bajo) senales.push({ tipo: AVISO_PAGO.VENTAS_DE_MENOS, valor: liq.ventas, antes: ventas[0], peso: menor - liq.ventas });
  else if (liq.ventas > 0 && liq.comisiones > 0 && !bajoLaCuota(liq)) {
    const porSol = previas.filter((l) => l.ventas > 0 && l.comisiones > 0 && !bajoLaCuota(l)).map((l) => l.comisiones / l.ventas);
    const referencia = Math.max(...porSol) * liq.ventas;
    if (porSol.length && liq.comisiones >= referencia * VECES_COMISION && liq.comisiones - referencia >= DIFERENCIA_MINIMA) {
      senales.push({ tipo: AVISO_PAGO.COMISION, valor: liq.comisiones, antes: Math.round(porSol[0] * liq.ventas), peso: liq.comisiones - referencia });
    }
  }

  if (!senales.length && liq.totalAPagar <= -DIFERENCIA_MINIMA && previas.every((l) => l.totalAPagar >= 0)) {
    const causa = liq.filas.filter((f) => f.monto < 0 && !['subtotal', 'total'].includes(f.tipo)).sort((a, b) => a.monto - b.monto)[0];
    senales.push({ tipo: AVISO_PAGO.NEGATIVO, valor: liq.totalAPagar, causa: causa && { nombre: causa.nombre, monto: -causa.monto }, peso: -liq.totalAPagar });
  }
  return senales;
}

/** Totales en contra del periodo anterior, ya cerrado, que en este todavía no se descuentan. */
export function saldosPorDescontar(datos, periodo) {
  const previo = cerradosAntes(datos, periodo)[0];
  if (periodo.estado === 'cerrado' || previo?.estado !== 'cerrado') return [];
  return calcularPeriodo(datos, previo).liquidaciones
    .filter((l) => l.totalAPagar < 0 && !(periodo.montos?.[l.codigoVendedor]?.SALDO_ANTERIOR > 0))
    .map((l) => ({
      tipo: AVISO_PAGO.SALDO, codigo: l.codigoVendedor, nombre: datos.vendedores.find((v) => v.codigo === l.codigoVendedor)?.nombre ?? l.vendedor.nombre,
      valor: -l.totalAPagar, de: previo.id, clave: `saldo|${l.codigoVendedor}`,
    }))
    .filter((a) => !estaConfirmado(periodo, a.clave, a.valor));
}

/**
 * Pagos por confirmar del periodo, primero los saldos en contra y después los demás, del cambio más grande al menor.
 * @returns [{ tipo, clave, valor, codigo, nombre, total, antes?, concepto?, nombreConcepto?, causa?, de? }]
 *   antes  el mismo dato en el periodo cerrado más reciente
 *   total  lo que se le paga ahora, o null si no tiene liquidación
 */
export function pagosPorConfirmar(datos, periodo, calculo) {
  if (periodo.estado === 'cerrado') return [];
  const total = (codigo) => calculo.liquidaciones.find((l) => l.codigoVendedor === codigo)?.totalAPagar ?? null;
  const cerrados = cerradosAntes(datos, periodo).filter((p) => p.estado === 'cerrado').slice(0, PERIODOS).map((p) => calcularPeriodo(datos, p));
  const cambios = calculo.liquidaciones.flatMap((liq) => {
    const previas = cerrados.map((c) => c.liquidaciones.find((l) => l.codigoVendedor === liq.codigoVendedor)).filter(Boolean);
    if (!previas.length) return [];
    const senales = senalesDe(liq, previas, periodo.config.conceptos);
    if (previas.length === PERIODOS && previas.every(huboProvis) && !huboProvis(liq)) senales.push({ tipo: AVISO_PAGO.PROVIS, valor: 0, peso: 0 });
    return senales.map((s) => ({ ...s, codigo: liq.codigoVendedor, nombre: liq.vendedor.nombre, clave: ['pago', liq.codigoVendedor, s.tipo, s.concepto].filter(Boolean).join('|') }));
  }).filter((a) => !estaConfirmado(periodo, a.clave, a.valor)).sort((a, b) => b.peso - a.peso);
  return [...saldosPorDescontar(datos, periodo), ...cambios].map(({ peso: _, ...a }) => ({ ...a, total: total(a.codigo) }));
}
