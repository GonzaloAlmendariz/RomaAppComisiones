// Cuotas que conviene confirmar antes de calcular: las copiadas del periodo anterior, las de quien vendió sin
// cuota y las de quien pudo ingresar a mitad del periodo. Ninguna cuota cambia sin la respuesta de la persona.

import { estaExcluida } from './calculo.js';
import { estaConfirmado } from './confirmados.js';
import { ajustesDe } from './cuotas.js';
import { diasEntre } from './periodo.js';

/** Días sin ventas al inicio del periodo desde los que se pregunta si el vendedor ingresó después. */
const DIAS_PARA_PREGUNTAR = 7;

export const CASO_CUOTA = Object.freeze({ COPIADAS: 'copiadas', SIN_CUOTA: 'sin-cuota', INGRESO: 'ingreso' });

/** Primera venta de cada vendedor en el periodo, sin las excluidas. */
function primerasVentas(periodo) {
  const m = new Map();
  for (const l of periodo.lineas) if (!estaExcluida(l) && !(m.get(l.codigoVendedor) <= l.fecha)) m.set(l.codigoVendedor, l.fecha);
  return m;
}

/**
 * @returns [{ tipo, clave, valor, codigo?, nombre?, de?, cantidad?, primeraVenta? }]
 *   clave y valor  con qué se guarda la respuesta (confirmados.js)
 *   copiadas   de: periodo del que vienen, cantidad: vendedores con cuota copiada
 *   sin-cuota  el periodo anterior vendió sin cuota y en este no tiene ninguna
 *   ingreso    no tiene fecha de ingreso y su primera venta, primeraVenta, es de varios días después del inicio
 */
export function cuotasPorConfirmar(datos, periodo) {
  if (periodo.estado === 'cerrado') return [];
  const cuotas = periodo.config.cuotas ?? {};
  const casos = [];
  const conCuota = Object.keys(cuotas).filter((c) => cuotas[c]?.length);
  if (periodo.cuotasDe && conCuota.length && !estaConfirmado(periodo, 'cuotas', periodo.cuotasDe)) {
    const activos = conCuota.filter((c) => datos.vendedores.some((v) => v.codigo === c && v.estado !== 'retirado'));
    if (activos.length) casos.push({ tipo: CASO_CUOTA.COPIADAS, clave: 'cuotas', valor: periodo.cuotasDe, de: periodo.cuotasDe, cantidad: activos.length });
  }

  const anteriores = datos.periodos.filter((p) => p.desde < periodo.desde).sort((a, b) => b.desde.localeCompare(a.desde));
  const primeras = primerasVentas(periodo);
  for (const v of datos.vendedores) {
    const { codigo, nombre } = v;
    const primeraVenta = primeras.get(codigo);
    if (!primeraVenta) continue;
    const ajustes = ajustesDe(periodo, codigo);
    if (!cuotas[codigo]?.length) {
      const previo = anteriores[0];
      if (!ajustes.sinCuota && previo && ajustesDe(previo, codigo).sinCuota && !previo.config.cuotas?.[codigo]?.length) casos.push({ tipo: CASO_CUOTA.SIN_CUOTA, codigo, nombre });
    } else if (!v.fechaIngreso && ajustes.dias === undefined && diasEntre(periodo.desde, primeraVenta) >= DIAS_PARA_PREGUNTAR
      && !anteriores.some((p) => p.lineas.some((l) => l.codigoVendedor === codigo)) && !estaConfirmado(periodo, `ingreso|${codigo}`, primeraVenta)) {
      casos.push({ tipo: CASO_CUOTA.INGRESO, clave: `ingreso|${codigo}`, valor: primeraVenta, codigo, nombre, primeraVenta });
    }
  }
  return casos;
}

/** Vendedores con ventas y sin una cuota registrada ni la indicación de que venden sin cuota. */
export const cuotasPendientes = (periodo, calculo) => (periodo.estado === 'cerrado' ? [] : calculo.liquidaciones)
  .filter((l) => !l.vendedor.desconocido && l.lineas > 0 && !periodo.config.cuotas?.[l.codigoVendedor]?.length && !ajustesDe(periodo, l.codigoVendedor).sinCuota)
  .map((l) => ({ codigo: l.codigoVendedor, nombre: l.vendedor.nombre }));
