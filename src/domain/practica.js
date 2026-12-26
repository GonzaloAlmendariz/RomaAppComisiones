// Mes de práctica de la guía de uso: datos de ejemplo, completo y más corto que uno real. Quedan por revisar pocas ventas,
// una de cada motivo, para que se pueda terminar. Vive solo en la memoria: nunca se guarda ni va en las copias.

import { AVANCE, avancePorVendedor } from './avanceVentas.js';
import { calcularPeriodo, ESTADO_LINEA, faltaRevisar } from './calculo.js';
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
const soloPor = (l, motivo) => l.observaciones.length === 1 && l.observaciones[0] === motivo;
const tiene = (l, motivos) => l.observaciones.some((o) => motivos.includes(o));

/** Una venta por cada motivo. La primera que tiene solo ese, si la hay. */
function elegidas(pendientes) {
  const ids = new Set();
  for (const motivo of PRACTICADOS) {
    const con = pendientes.filter((l) => !ids.has(l.id) && l.observaciones.includes(motivo));
    // Las dos ventas bajo el precio real son de un mismo vendedor: así se practica aceptarlas juntas.
    const pareja = motivo === OBS.SOBREPRECIO_NEGATIVO && (con.find((l) => pendientes.some((x) => ids.has(x.id) && x.codigoVendedor === l.codigoVendedor && soloPor(x, motivo)) && soloPor(l, motivo))
      ?? con.find((l) => soloPor(l, motivo) && con.some((x) => x.id !== l.id && x.codigoVendedor === l.codigoVendedor && soloPor(x, motivo))));
    const venta = pareja || (con.find((l) => l.observaciones.length === 1) ?? con[0]);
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

/** La devolución que queda por revisar corresponde a una venta del mes, del mismo vendedor. */
function conDevolucion(lineas) {
  return lineas.map((l) => {
    if (l.tipoDoc !== 'NC') return l;
    const suyas = lineas.filter((v) => v.tipoDoc !== 'NC' && v.codigoVendedor === l.codigoVendedor && v.precioVenta > 0);
    const venta = suyas.find((v) => v.codigoProducto === l.codigoProducto) ?? suyas.find((v) => v.fecha <= l.fecha);
    if (!venta) return l;
    const cantidad = Math.min(venta.cantidad, Math.abs(l.cantidad));
    const { codigoProducto, descripcion, unidad, precioVenta, codigoCliente, cliente } = venta;
    return {
      ...l, codigoProducto, descripcion, unidad, precioVenta, codigoCliente, cliente, cantidad: -cantidad, total: -Math.round(precioVenta * cantidad),
      refTipoDoc: venta.tipoDoc, refSerie: venta.serie, refNumero: venta.numero,
    };
  });
}

/** Producto que en el periodo anterior se vendió casi siempre como Provis y que tiene pocas ventas en este. */
const PRODUCTO_PROVIS = '9100012';
/** Cliente con dos compras excluidas en el periodo anterior y una nueva en este. */
const TRABAJADOR = { codigoCliente: '40000001', cliente: 'TRABAJADOR DE DEMOSTRACIÓN' };

/** El periodo anterior con las decisiones que dan antecedentes: ventas Provis y compras de un trabajador excluidas. */
function conDecisiones(periodo) {
  let provis = 0;
  const excluidas = new Set(periodo.lineas.filter((l) => l.tipoDoc !== 'NC' && l.codigoProducto !== PRODUCTO_PROVIS).slice(3, 5).map((l) => l.id));
  return {
    ...periodo,
    lineas: periodo.lineas.map((l) => {
      if (excluidas.has(l.id)) return { ...l, ...TRABAJADOR, excluida: true, motivoDecision: { motivo: 'Compra de trabajador', persona: 'Práctica', fecha: instante(l.fecha) } };
      if (l.tipoDoc === 'NC' || l.codigoProducto !== PRODUCTO_PROVIS) return l;
      provis += 1;
      return provis % 7 ? { ...l, provis: true } : l;
    }),
  };
}

/** Una venta sin nada por revisar pasa a ser del trabajador. */
function conTrabajador(lineas, calculadas) {
  const i = calculadas.findIndex((l) => l.estado === ESTADO_LINEA.CALCULADA && l.tipoDoc !== 'NC' && l.comision > 0 && !l.provis);
  return lineas.map((l, n) => (n === i ? { ...l, ...TRABAJADOR } : l));
}

/** De las ventas sin observaciones quedan dos por revisar y las demás ya se revisaron, para que la práctica sea corta. */
const SIN_OBSERVACION = 2;
function casiRevisadas(lineas, calculadas) {
  let quedan = SIN_OBSERVACION;
  return lineas.map((l, i) => {
    if (porRevisar(calculadas[i]) || !faltaRevisar(calculadas[i])) return l;
    quedan -= 1;
    return quedan >= 0 ? l : { ...l, revisada: true };
  });
}

const instante = (fecha) => `${fecha}T15:00:00.000Z`;

/** Datos de la práctica en el momento pedido del mes. */
export function datosPractica(momento = MOMENTO.REVISION) {
  const demo = datosDemo();
  const datos = { ...demo, periodos: [...demo.periodos.slice(0, -2), conDecisiones(demo.periodos.at(-2)), demo.periodos.at(-1)] };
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

  const previo = conPeriodo({ lineas: conDevolucion(mesPorRevisar(datos, actual)) });
  const conTodo = conPeriodo({ lineas: conTrabajador(previo.periodos.at(-1).lineas, calcularPeriodo(previo, previo.periodos.at(-1)).lineas) });
  const enRevision = conPeriodo({ lineas: casiRevisadas(conTodo.periodos.at(-1).lineas, calcularPeriodo(conTodo, conTodo.periodos.at(-1)).lineas) });
  if (momento === MOMENTO.REVISION) return enRevision;

  const { lineas } = calcularPeriodo(enRevision, enRevision.periodos.at(-1));
  const revisadas = enRevision.periodos.at(-1).lineas.flatMap((l, i) => {
    if (!porRevisar(lineas[i])) return [faltaRevisar(lineas[i]) ? { ...l, revisada: true } : l];
    return tiene(lineas[i], SIN_MONTO) ? [] : [{ ...l, revisada: true, ...(tiene(lineas[i], [OBS.CLIENTE_EXCLUIDO]) ? { clienteCuenta: true } : {}) }];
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
