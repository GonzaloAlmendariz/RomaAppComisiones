// Clientes cuyas ventas se excluyeron antes: trabajadores, transferencias entre almacenes. La app no los
// excluye por su cuenta: señala su venta siguiente y pregunta si cuenta. Funciones puras.

const porPeriodo = new WeakMap();

/** Motivos de una exclusión que se deben al cliente y no a esa venta: con uno basta para preguntar por la siguiente. */
import { MOTIVO_NO_ESTA } from './eleccionExcel.js';

export const MOTIVOS_DEL_CLIENTE = ['Compra de trabajador', 'Transferencia'];
/** Motivos que son de esa venta: no dicen nada del cliente. */
export const MOTIVOS_DE_LA_VENTA = ['Documento equivocado', 'Venta de otro periodo'];
/** Sin motivo escrito no se sabe si fue por el cliente: se espera a que se repita. */
const MINIMO_SIN_MOTIVO = 2;

/** El código que reúne a muchos compradores sin identificar no dice quién compró. */
export const esClientePropio = (l) => {
  const codigo = String(l.codigoCliente ?? '').trim();
  return codigo !== '' && !/^(.)\1*$/.test(codigo) && !/\bvarios\b|p[uú]blico en general/i.test(l.cliente ?? '');
};

/** «ausente»: la excluyó una carga porque el documento dejó de figurar. «descartada»: valió otra versión de la misma venta. */
const excluidaPorCliente = (l) => l.excluida === true && !l.ausente && !l.version?.descartada && l.tipoDoc !== 'NC' && esClientePropio(l) && l.motivoDecision?.motivo !== MOTIVO_NO_ESTA && !MOTIVOS_DE_LA_VENTA.includes(l.motivoDecision?.motivo);

/** Exclusiones hechas a mano y clientes confirmados de un periodo. Los datos no se modifican en su lugar: se lee una vez. */
function resumenDe(periodo) {
  if (!porPeriodo.has(periodo)) {
    const excluidas = new Map();
    const confirmados = new Set();
    for (const l of periodo.lineas ?? []) {
      if (l.clienteCuenta) confirmados.add(l.codigoCliente);
      if (!excluidaPorCliente(l)) continue;
      const r = excluidas.get(l.codigoCliente) ?? { cantidad: 0, delCliente: false, ultima: '' };
      excluidas.set(l.codigoCliente, {
        cantidad: r.cantidad + 1, delCliente: r.delCliente || MOTIVOS_DEL_CLIENTE.includes(l.motivoDecision?.motivo), ultima: l.fecha > r.ultima ? l.fecha : r.ultima,
      });
    }
    porPeriodo.set(periodo, { excluidas, confirmados });
  }
  return porPeriodo.get(periodo);
}

/** Ventas de un cliente excluidas a mano en este periodo o en los anteriores, de la más reciente a la más antigua: [{ linea, periodo: id }]. */
export const ventasExcluidasDe = (datos, periodo, codigoCliente) => (datos.periodos ?? [])
  .filter((p) => p.id === periodo.id || p.desde < periodo.desde)
  .flatMap((p) => p.lineas.filter((l) => l.codigoCliente === codigoCliente && excluidaPorCliente(l)).map((linea) => ({ linea, periodo: p.id })))
  .sort((a, b) => b.linea.fecha.localeCompare(a.linea.fecha));

/**
 * Clientes por los que hay que preguntar en un periodo, según lo decidido en él y en los anteriores.
 * @returns Map(código de cliente → { cantidad: ventas excluidas, ultima: fecha de la más reciente })
 */
export function clientesPorConfirmar(datos, periodo) {
  const suma = new Map();
  const confirmados = new Set();
  for (const p of [...(datos.periodos ?? []).filter((x) => x.id !== periodo.id && x.desde < periodo.desde), periodo]) {
    const r = resumenDe(p);
    r.confirmados.forEach((c) => confirmados.add(c));
    for (const [codigo, e] of r.excluidas) {
      const previo = suma.get(codigo) ?? { cantidad: 0, delCliente: false, ultima: '' };
      suma.set(codigo, { cantidad: previo.cantidad + e.cantidad, delCliente: previo.delCliente || e.delCliente, ultima: e.ultima > previo.ultima ? e.ultima : previo.ultima });
    }
  }
  return new Map([...suma].filter(([codigo, e]) => !confirmados.has(codigo) && (e.delCliente || e.cantidad >= MINIMO_SIN_MOTIVO))
    .map(([codigo, { cantidad, ultima }]) => [codigo, { cantidad, ultima }]));
}
