// Preguntas de "qué pasa si" sobre una compra. El cambio se calcula con las mismas reglas del periodo y no se guarda.

import { compraCompleta, liquidacionDe, seAjusta } from '../domain/compras.js';
import { leerMonto, porCantidad } from '../domain/dinero.js';
import { compararEfecto } from '../domain/registro.js';
import { nombrePropio, soles } from '../lib/formato.js';
import { ajustarDescuento, corregirLinea, excluirLinea, fijarAjusteCuota, marcarProvis } from '../store/mutators.js';
import { cuenta, primerNombre, vendida } from './piezasRespuesta.js';

const NOTA = 'Es solo un cálculo. No se guarda ningún cambio.';
const signo = (n) => n < 0;

/** Lo que cambia en la compra y en el pago del vendedor: [nombre, ahora, con el cambio, si queda en contra]. */
function comparar({ datos, periodo, calculo, compra, linea }, cambio) {
  const e = compararEfecto(datos, periodo.id, calculo, cambio);
  const despues = compraCompleta([...e.lineas.values()], e.lineas.get(linea.id));
  const pago = e.vendedores.get(linea.codigoVendedor) ?? { antes: 0, despues: 0 };
  return [
    ['Sobreprecio de la compra', compra.resultado, despues.resultado],
    ['Sin compensar', compra.falta, despues.falta],
    ['Comisión de la compra', compra.comision, despues.comision],
    [`Pago de ${primerNombre(linea)} en el periodo`, pago.antes, pago.despues],
  ].filter(([, a, d]) => a || d).map(([nombre, a, d]) => ({ nombre, antes: soles(a), despues: soles(d), negativo: signo(d), igual: a === d }));
}

const conPrecioDeVenta = (idPeriodo, precios) => (datos) => ({
  ...datos,
  periodos: datos.periodos.map((p) => (p.id !== idPeriodo ? p : { ...p, lineas: p.lineas.map((l) => (precios.has(l.id) ? { ...l, precioVenta: precios.get(l.id), total: porCantidad(precios.get(l.id), l.cantidad) } : l)) })),
});

/** El último monto escrito. Las medidas de un producto, como 60x60, no lo son. */
export function montoEscrito(texto) {
  const hallados = [...String(texto).matchAll(/(?<![\p{L}\d.,])\d+(?:[.,]\d{1,2})?(?![\p{L}\d]|[.,]\d)/gu)].map((m) => m[0]);
  return hallados.length ? leerMonto(hallados.at(-1)) : null;
}

const SI = '\\b(si|cuando)\\b';
const RESUMEN = (c, titulo, texto, cambio) => (c.periodo.estado === 'cerrado'
  ? { titulo, texto: 'El periodo está cerrado y sus montos ya no cambian.' }
  : { titulo, texto, comparacion: comparar(c, cambio), nota: NOTA });

export const SUPUESTOS = [
  {
    id: 'si-precio', grupo: 'cambio', patron: /\b(si|fuera|fuese|hubiera|cambi\w+|corrij\w+|corrig\w+)\b.*\b\d+/, si: ({ texto, t }) => montoEscrito(texto) !== null && /precio|vend|\breal\b|cobr/.test(t),
    responder: (c) => {
      const monto = montoEscrito(c.texto);
      const real = /\breal\b|precio de lista/.test(c.t) || !/vend|venta\b|cobr/.test(c.t.replace(/\b(est[ea]|la) venta\b/g, ''));
      const { linea: l } = c;
      return RESUMEN(c, `${real ? 'Precio real' : 'Precio de venta'} de ${soles(monto)} en ${l.descripcion}`,
        real ? `Hoy el precio real es ${l.precioReal === null ? 'un dato que falta' : soles(l.precioReal)} y se vendió a ${soles(l.precioVenta)}.` : `Se vendió a ${soles(l.precioVenta)}${l.precioReal === null ? '' : ` y el precio real es ${soles(l.precioReal)}`}.`,
        real ? corregirLinea(c.periodo.id, l.id, { precioReal: monto }) : conPrecioDeVenta(c.periodo.id, new Map([[l.id, monto]])));
    },
  },
  {
    id: 'si-precio-justo', grupo: 'cambio', patron: new RegExp(`${SI}.*(vend|cobr)\\w+.*(precio (real|de lista|correcto|publico)|\\bbien\\b)|(precio real).*${SI}.*vend`),
    responder: (c) => {
      const bajas = c.ventas.filter((l) => vendida(l) && l.sobreprecio < 0);
      if (!bajas.length) return { titulo: 'Venta al precio real', texto: 'Ningún producto se vendió bajo el precio real. El resultado sería el mismo.' };
      return RESUMEN(c, 'Venta al precio real', `Con ${bajas.length === 1 ? bajas[0].descripcion : `los ${bajas.length} productos que se vendieron por debajo`} a su precio real.`,
        conPrecioDeVenta(c.periodo.id, new Map(bajas.map((l) => [l.id, l.precioReal]))));
    },
  },
  {
    id: 'si-no-descuento', grupo: 'cambio', patron: new RegExp(`${SI}.*\\bno\\b.*(descuent|descont|cobr)|${SI}.*(empresa|gerencia|roma)\\b.*(asum|cubr|pag)|${SI}.*(perdon|asum)\\w+|\\bperdon\\w+.*(descuent|diferencia)`),
    responder: (c) => {
      const { compra, calculo } = c;
      if (!compra.sinCubrir) return { titulo: 'Nada por descontar', texto: 'La compra no tiene montos sin compensar.' };
      if (!compra.falta) return { titulo: 'Nada por descontar', texto: `La empresa ya asume los ${soles(compra.asumido)} que faltaban.` };
      if (!seAjusta(compra, calculo)) return { titulo: 'El descuento no se puede ajustar todavía', texto: 'Falta el precio real de un producto o el descuento del vendedor se tomó del Excel de comisiones.' };
      return RESUMEN(c, `La empresa asume ${soles(compra.falta)}`, `Los ${soles(compra.falta)} no se descuentan a ${primerNombre(c.linea)}. Para aplicarlo se usa "Ajustar el descuento", con un motivo.`,
        ajustarDescuento(c.periodo.id, compra.clave, { descontar: 0, faltaba: compra.sinCubrir }));
    },
  },
  {
    id: 'si-provis', grupo: 'cambio', patron: new RegExp(`${SI}.*\\bprovis\\b`),
    responder: (c) => {
      const quitar = /\bno\b.*\bprovis\b|\bsin\b.*\bprovis\b|\b(quit|sac|desmarc)\w+|dej(a|o|ara|aba) de ser/.test(c.t);
      if (quitar !== Boolean(c.linea.provis)) return { titulo: quitar ? 'No es una venta Provis' : 'Ya es una venta Provis', texto: `${c.linea.descripcion} ${quitar ? 'no está' : 'ya está'} marcado como Provis. El pago se calcula así.` };
      return RESUMEN(c, `${c.linea.descripcion} ${quitar ? 'sin la marca Provis' : 'como venta Provis'}`, quitar ? 'Su comisión pasaría a depender de la cuota.' : 'Su comisión va aparte de la cuota.', marcarProvis(c.periodo.id, c.linea.id, !quitar));
    },
  },
  {
    id: 'si-cuota', grupo: 'cambio', patron: new RegExp(`${SI}.*(cuota|nivel|\\bmeta\\b)|(${SI}|\\bseria|\\bcon la\\b).*comision (1|2)\\b`),
    responder: (c) => {
      const liq = liquidacionDe(c.calculo, c.linea);
      const nombre = nombrePropio(c.linea.nombreVendedor);
      if (!liq?.cuotas?.length) return { titulo: 'Sin cuota registrada', texto: `${nombre} no tiene cuota en el periodo.` };
      const pedido = Number(c.t.match(/(?:comision|nivel|cuota) ([12])\b/)?.[1]) || Math.min(liq.nivelCuota + 1, liq.cuotas.length);
      if (pedido <= liq.nivelCuota) return { titulo: `El nivel ${pedido} ya se alcanzó`, texto: `${nombre} tiene el nivel ${liq.nivelCuota} de la cuota.`, dibujo: { tipo: 'cuota' } };
      return RESUMEN(c, `Pago con el nivel ${pedido} de la cuota`, `Hoy tiene ${liq.nivelCuota ? `el nivel ${liq.nivelCuota}` : 'menos del nivel 1'}. El nivel vale para todas sus ventas del periodo.`,
        fijarAjusteCuota(c.periodo.id, c.linea.codigoVendedor, { nivel: pedido }));
    },
  },
  {
    id: 'si-devuelve', grupo: 'cambio', patron: new RegExp(`\\bsi\\b.*(devuelv|devolv|devolu)\\w*`),
    responder: (c) => RESUMEN(c, `Devolución de ${c.linea.descripcion}`, 'La devolución llega como nota de crédito y resta la comisión que pagó la venta. Este es el efecto si llega en el mismo periodo.', excluirLinea(c.periodo.id, c.linea.id)),
  },
  {
    id: 'excluir', grupo: 'cambio', patron: /\b(si|cuando) (la |lo |le |se |me |te )*(exclu\w+|quit\w+|sac\w+|elimin\w+|borr\w+|anul\w+|inclu\w+)|\bsi no (la |lo |se )*(cuent\w+|inclu\w+|consider\w+)/,
    responder: ({ linea }) => ({ titulo: `Efecto de ${cuenta(linea) ? 'excluir' : 'incluir'} ${linea.descripcion}`, efecto: linea }),
  },
];
