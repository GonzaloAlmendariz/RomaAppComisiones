// La compra de un cliente: lo que un vendedor le vendió en un día, en uno o varios documentos. Es la unidad con que se
// revisa y dentro de la que se compensa el sobreprecio. Funciones puras.

import { esClientePropio } from './clientes.js';
import { porCantidad, redondear, sumar } from './dinero.js';
import { sinCeros } from './sieerp.js';

const vigente = (l) => l.estado !== 'excluida';
const partes = (vendedor, empresa, tipo, serie, numero) => [vendedor, empresa ?? '', tipo, serie, sinCeros(numero ?? '')].join('|');

/** Documento de una venta. Dos empresas pueden usar la misma serie y número. */
export const claveDeDocumento = (l) => partes(l.codigoVendedor, l.empresa, l.tipoDoc, l.serie, l.numero);

/** Sin un cliente identificado no se sabe si dos documentos son de la misma persona: cada uno es una compra. */
const compraHabitual = (l) => (esClientePropio(l) && l.tipoDoc !== 'NC' ? `${l.codigoVendedor}|${l.fecha}|${String(l.codigoCliente).trim()}` : claveDeDocumento(l));

/**
 * Compra de cada venta de un periodo, por identificador de venta. Vale lo que se unió o separó a mano
 * (periodo.compras). Una devolución va con la compra que devuelve, si está en el periodo.
 * @returns Map(id → clave)
 */
export function comprasDelPeriodo({ lineas, compras = {} }) {
  const porDocumento = new Map();
  for (const l of lineas) if (l.tipoDoc !== 'NC') porDocumento.set(claveDeDocumento(l), compras[claveDeDocumento(l)]?.grupo ?? compraHabitual(l));
  return new Map(lineas.map((l) => {
    const documento = claveDeDocumento(l);
    const devuelta = l.tipoDoc === 'NC' && l.refNumero ? porDocumento.get(partes(l.codigoVendedor, l.empresa, l.refTipoDoc, l.refSerie, l.refNumero)) : null;
    return [l.id, compras[documento]?.grupo ?? devuelta ?? porDocumento.get(documento) ?? compraHabitual(l)];
  }));
}

/** Los periodos cerrados antes de que existieran las compras no la guardaron: se agrupan como de costumbre. */
export const compraDe = (l) => l.compra ?? compraHabitual(l);

/** Ventas repartidas por compra, en el orden en que aparecen: Map(clave → ventas). */
export function porCompra(lineas, claveDe = compraDe) {
  const m = new Map();
  for (const l of lineas) { const k = claveDe(l); if (m.has(k)) m.get(k).push(l); else m.set(k, [l]); }
  return m;
}

/**
 * Lo vendido por debajo del precio real que la misma compra no compensa, en céntimos y en positivo. Una devolución
 * sin su venta en el periodo no descuenta: el sobreprecio que devuelve nunca se le pagó al vendedor.
 */
export const sinCubrir = (ventas) => (ventas.every((l) => l.tipoDoc === 'NC') ? 0 : Math.max(0, -sumar(ventas.map((l) => l.sobreprecio))));

/**
 * La parte de lo que no se compensa que asume la empresa, porque la encargada ajustó el descuento de la compra
 * (periodo.descuentos). Si después falta más, lo nuevo se descuenta; si falta menos, no se asume más de lo que falta.
 */
export const asumidoPorLaEmpresa = (ventas) => Math.min(ventas[0]?.descuentoCompra?.asume ?? 0, sinCubrir(ventas));

/** Lo que se descuenta al vendedor por la compra. */
export const faltaPorCompensar = (ventas) => sinCubrir(ventas) - asumidoPorLaEmpresa(ventas);

/** Una venta sin precio real, o a precio cero, no dice cuánto se dejó de cobrar. */
const sinPrecioReal = (l) => l.precioReal === null || l.precioReal === undefined;

/** Resumen de las ventas de una compra. Las excluidas se ven y no cuentan. */
export function resumirCompra(clave, ventas) {
  const cuentan = ventas.filter(vigente);
  const montos = cuentan.map((l) => l.sobreprecio ?? 0);
  const aFavor = sumar(montos.filter((m) => m > 0));
  const enContra = -sumar(montos.filter((m) => m < 0)) + 0;
  const primera = ventas.find((l) => l.tipoDoc !== 'NC') ?? ventas[0];
  return {
    clave, ventas, primera,
    fecha: primera.fecha,
    documentos: [...porCompra(ventas, claveDeDocumento)].map(([documento, suyas]) => ({ clave: documento, ventas: suyas })),
    clientes: [...new Map(ventas.map((l) => [l.codigoCliente, l.cliente]).filter(([, nombre]) => nombre)).values()],
    total: sumar(cuentan.map((l) => l.total)),
    comision: sumar(cuentan.map((l) => l.comision)),
    aFavor, enContra, resultado: aFavor - enContra,
    falta: faltaPorCompensar(cuentan),
    sinCubrir: sinCubrir(cuentan), asumido: asumidoPorLaEmpresa(cuentan), descuento: ventas[0].descuentoCompra ?? null,
    compensacion: !enContra ? 'nada' : aFavor >= enContra ? 'completa' : aFavor ? 'parcial' : 'ninguna',
    sinComparar: cuentan.filter(sinPrecioReal),
  };
}

/** La compra a la que pertenece una venta. */
export function compraCompleta(lineas, linea) {
  const clave = compraDe(linea);
  return resumirCompra(clave, lineas.filter((l) => compraDe(l) === clave));
}

/**
 * Compras del mismo vendedor con las que se puede unir una: primero las del mismo cliente, después las del mismo
 * día y al final las demás que tienen sobreprecio a favor.
 * @returns [{ ...resumen, mismoCliente, mismoDia }]
 */
export function comprasParaUnir(lineas, compra) {
  const { primera, clave } = compra;
  const cliente = esClientePropio(primera) ? primera.codigoCliente : null;
  return [...porCompra(lineas.filter((l) => l.codigoVendedor === primera.codigoVendedor))]
    .filter(([k, ventas]) => k !== clave && ventas.some((l) => vigente(l) && l.tipoDoc !== 'NC'))
    .map(([k, ventas]) => {
      const r = resumirCompra(k, ventas);
      return { ...r, mismoCliente: cliente !== null && ventas.some((l) => l.codigoCliente === cliente), mismoDia: r.fecha === compra.fecha };
    })
    .filter((c) => c.mismoCliente || c.mismoDia || c.resultado > 0)
    .sort((a, b) => b.mismoCliente - a.mismoCliente || b.mismoDia - a.mismoDia || a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave));
}

/** Ventas de otros vendedores en los mismos documentos: se señalan y no cuentan en la compra. */
export function deOtrosVendedores(lineas, compra) {
  const sinVendedor = (l) => claveDeDocumento({ ...l, codigoVendedor: '' });
  const documentos = new Set(compra.ventas.map(sinVendedor));
  return lineas.filter((l) => l.codigoVendedor !== compra.primera.codigoVendedor && documentos.has(sinVendedor(l)));
}

/**
 * Un producto entregado a precio cero que podría registrarse como obsequio: con su precio de lista como precio real,
 * lo cubre el sobreprecio de la compra y conserva su comisión.
 * @returns null si no corresponde; si no, { precioReal, valor, alcanza } en céntimos
 */
export function obsequioPosible(linea, compra) {
  if (linea.precioVenta !== 0 || linea.precioReal !== null || linea.provis || linea.tipoDoc === 'NC' || !vigente(linea) || !linea.precioPublico) return null;
  const precioReal = redondear(linea.precioPublico * (1 + linea.recargo / 100));
  const valor = porCantidad(precioReal, linea.cantidad);
  return { precioReal, valor, alcanza: compra.resultado >= valor };
}

export const liquidacionDe = (calculo, linea) => calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor);

/** Cómo se decide lo que falta compensar: en la compra, por el monto del Excel o, en periodos cerrados antes de esta regla, entre todas las ventas. */
export function reglaDe(liq) {
  if (liq?.filas.some((f) => f.tipo === 'sobreprecio' && f.elegido)) return 'excel';
  return liq && liq.sinCompensar === undefined ? 'vendedor' : 'compra';
}

/** Vendidos con un precio que todavía no se puede comparar. A precio cero se decide aparte, como obsequio o Provis. */
export const sinPrecio = (compra) => compra.sinComparar.filter((l) => l.precioVenta > 0 && l.tipoDoc !== 'NC' && l.estado === 'por-revisar');

/** Si la encargada puede ajustar lo que se descuenta: con el monto del Excel o un precio por completar, la compra no lo decide. */
export const seAjusta = (compra, calculo) => compra.sinCubrir > 0 && !sinPrecio(compra).length && reglaDe(liquidacionDe(calculo, compra.primera)) === 'compra';
