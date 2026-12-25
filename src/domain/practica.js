// Mes de práctica de la guía de uso: datos de ejemplo, completo y más corto que uno real. Quedan por revisar pocas ventas,
// una de cada motivo, para que se pueda terminar. Vive solo en la memoria: nunca se guarda ni va en las copias.

import { AVANCE, avancePorVendedor } from './avanceVentas.js';
import { calcularPeriodo, ESTADO_LINEA } from './calculo.js';
import { situacionDelCierre, RESPUESTA } from './cierre.js';
import { datosDemo } from './demo.js';
import { OBS } from './observaciones.js';

/** En qué momento del mes empieza la práctica. */
export const MOMENTO = Object.freeze({ REVISION: 'revision', REVISADO: 'revisado', RESPONDIDO: 'respondido' });

const PRACTICADOS = [
  OBS.SIN_PRECIO_REAL, OBS.SIN_COMISION_CONFIGURADA, OBS.VENDEDOR_DESCONOCIDO, OBS.BAJO_PRECIO_MINIMO, OBS.SOBREPRECIO_NEGATIVO,
  OBS.SOBREPRECIO_NEGATIVO, OBS.PRECIO_CERO, OBS.NOTA_DE_CREDITO, OBS.POSTERIOR_A_SALIDA,
];
/** Motivos que dejan una venta sin monto: al adelantar el mes, esas ventas se quitan en lugar de darlas por revisadas. */
const SIN_MONTO = [OBS.SIN_PRECIO_REAL, OBS.SIN_COMISION_CONFIGURADA, OBS.VENDEDOR_DESCONOCIDO, OBS.POSTERIOR_A_SALIDA];

/** Cuotas acordes con las ventas inventadas: hay niveles 1 y 2, y un vendedor que quedó cerca del primero. */
const CUOTAS = { '02': [6500000, 8000000], '05': [7500000, 9500000], '09': [4500000, 6500000], 14: [6800000, 8500000] };
/** Las del periodo cerrado: casi todos alcanzaron el nivel 1. Luis no, y dejó un saldo por descontar. */
const CUOTAS_ANTERIORES = { '02': [9000000, 12000000], '09': [10000000, 13000000] };
const CON_SALDO = '05';
const RETIRADO = '30';

const porRevisar = (l) => l.estado === ESTADO_LINEA.POR_REVISAR;
const tiene = (l, motivos) => l.observaciones.some((o) => motivos.includes(o));

/** Una venta por cada motivo. La primera que tiene solo ese, si la hay. */
function elegidas(pendientes) {
  const ids = new Set();
  for (const motivo of PRACTICADOS) {
    const con = pendientes.filter((l) => !ids.has(l.id) && l.observaciones.includes(motivo));
    const venta = con.find((l) => l.observaciones.length === 1) ?? con[0];
    if (venta) ids.add(venta.id);
  }
  return ids;
}

function mesPorRevisar(datos, periodo) {
  const { lineas } = calcularPeriodo(datos, periodo);
  const quedan = elegidas(lineas.filter(porRevisar));
  return periodo.lineas.flatMap((l, i) => {
    const c = lineas[i];
    if (!porRevisar(c) || quedan.has(l.id)) return [l];
    // Las demás se venden al precio real, así que ya no hay nada que revisar en ellas.
    if (tiene(c, [OBS.CAMBIO_DE_PRECIO]) || c.precioReal === null || !tiene(c, [OBS.SOBREPRECIO_NEGATIVO, OBS.BAJO_PRECIO_MINIMO, OBS.PRECIO_CERO]) || tiene(c, [...SIN_MONTO, OBS.NOTA_DE_CREDITO])) return [];
    return [{ ...l, precioVenta: c.precioReal, total: Math.round(c.precioReal * l.cantidad) }];
  });
}

const instante = (fecha) => `${fecha}T15:00:00.000Z`;

/** Datos de la práctica en el momento pedido del mes. */
export function datosPractica(momento = MOMENTO.REVISION) {
  const datos = datosDemo();
  const actual = datos.periodos.at(-1);
  const persona = 'Práctica';
  const [cerrado] = datos.periodos;
  const anterior = {
    ...cerrado, config: { ...cerrado.config, cuotas: { ...cerrado.config.cuotas, ...CUOTAS_ANTERIORES } }, montos: { ...cerrado.montos, [RETIRADO]: {} },
  };
  const conPeriodo = (cambios) => ({
    ...datos,
    practica: true,
    periodos: [anterior, {
      ...actual, config: { ...actual.config, porConfirmar: false, cuotas: { ...actual.config.cuotas, ...CUOTAS } }, montos: { ...actual.montos, [RETIRADO]: {} }, cuotasDe: cerrado.id, ...cambios,
    }],
    historial: [
      { fecha: instante(actual.desde), accion: 'confirmar-reglas', periodo: actual.id, persona },
      ...Object.entries(actual.ajustesCuota).map(([vendedor, a]) => ({
        fecha: instante(actual.hasta), accion: 'ajustar-cuota', periodo: actual.id, vendedor, persona, motivoDias: a.motivoDias, cambios: [{ dato: 'dias', antes: null, ahora: a.dias }],
      })),
    ],
  });

  const enRevision = conPeriodo({ lineas: mesPorRevisar(datos, actual) });
  if (momento === MOMENTO.REVISION) return enRevision;

  const { lineas } = calcularPeriodo(enRevision, enRevision.periodos.at(-1));
  const revisadas = enRevision.periodos.at(-1).lineas.flatMap((l, i) => {
    if (!porRevisar(lineas[i])) return [l];
    return tiene(lineas[i], SIN_MONTO) ? [] : [{ ...l, revisada: true }];
  });
  // Al terminar el mes ya se comprobó que quienes dejaron de vender antes no tienen ventas por cargar.
  const { hasta, vendedores } = avancePorVendedor(datos, { ...actual, lineas: revisadas });
  const sinVentas = Object.fromEntries(vendedores.filter((v) => v.situacion === AVANCE.POR_CONFIRMAR).map((v) => [v.codigo, { ultima: v.ultima, hasta }]));
  // Y ya se decidió no descontar el saldo del periodo anterior.
  const saldo = calcularPeriodo(datos, anterior).liquidaciones.find((l) => l.codigoVendedor === CON_SALDO).totalAPagar;
  const comprobado = { lineas: revisadas, sinVentas, confirmados: { cuotas: cerrado.id, [`saldo|${CON_SALDO}`]: -saldo } };
  const revisado = conPeriodo(comprobado);
  if (momento === MOMENTO.REVISADO) return revisado;

  const periodo = revisado.periodos.at(-1);
  const { respuestas } = situacionDelCierre(periodo, calcularPeriodo(revisado, periodo));
  const vistosBuenos = Object.fromEntries(respuestas.map((r) => [r.codigo, { estado: RESPUESTA.RECIBIDO, fecha: periodo.hasta, persona, total: r.total }]));
  return conPeriodo({ ...comprobado, estado: 'en-visto-bueno', vistosBuenos });
}
