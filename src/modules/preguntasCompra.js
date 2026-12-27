// Responde preguntas sobre una compra con sus propios datos: precio real, comisión, compensación, boletas, otras compras
// del cliente y qué falta decidir. Son reglas fijas, sin IA ni conexión. Para que responda algo nuevo se agrega una
// entrada a TEMAS: qué palabras lo piden y qué se contesta. No decide montos: todos vienen del cálculo.

import { casosParecidos } from '../domain/antecedentes.js';
import { faltaRevisar } from '../domain/calculo.js';
import { compraCompleta, comprasParaUnir, obsequioPosible } from '../domain/compras.js';
import { contextoDeVenta, ventaDevuelta } from '../domain/contexto.js';
import { sumar } from '../domain/dinero.js';
import { explicarVenta } from '../domain/explicacion.js';
import { TEXTO_OBS } from '../domain/observaciones.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { casiIguales, entender, sinTildes } from '../lib/buscarGuia.js';
import { cantidad, enLista, fecha, nombrePropio, plural, soles } from '../lib/formato.js';
import { coberturaDe, enRegla } from './dibujosCompra.js';
import { cobertura, explicarMotivo, porUnidad, recomendar, resumenDeVenta } from './textosCaso.js';

const TOPE = 8;
const cuenta = (l) => l.estado !== 'excluida';
const vendida = (l) => cuenta(l) && l.tipoDoc !== 'NC';
const documento = (l) => `${TIPOS_DOC[l.tipoDoc]} ${l.serie}-${l.numero}`;
const oracion = (...partes) => partes.filter(Boolean).join(' ');
const paso = (l, id) => explicarVenta(l).find((p) => p.id === id);
const primerNombre = (l) => nombrePropio(l.nombreVendedor).split(' ').slice(0, 2).join(' ') || 'el vendedor';

/** Una fila por producto. «valor» null: no hay monto que mostrar. */
const fila = (l, valor, texto) => ({ id: l.id, titulo: l.descripcion, valor: valor === null ? null : typeof valor === 'string' ? valor : soles(valor), negativo: valor < 0, texto });
const porProducto = (ventas, valor, texto) => ventas.slice(0, TOPE).map((l) => fila(l, valor(l), texto(l)));
/** El mismo producto con su dibujo: { tipo, ... }, ver dibujosCompra.js. */
const conDibujo = (filas, ventas, dibujo) => filas.map((f, i) => ({ ...f, dibujo: dibujo(ventas[i]) }));
const comparable = (l) => vendida(l) && l.precioReal > 0;
const enPrecioReal = (l) => (comparable(l) ? { tipo: 'regla', marcas: enRegla(l.precioReal, l.precioVenta), centro: { nombre: 'Precio real', valor: l.precioReal }, precio: { nombre: 'Se vendió a', valor: l.precioVenta } } : null);
const cubierto = (l, compra) => { const datos = coberturaDe(l, compra); return datos && { tipo: 'cobertura', datos }; };
const quedan = (ventas) => (ventas.length > TOPE ? `Y ${ventas.length - TOPE} más. Escribe el nombre del producto para verlo.` : undefined);

/** Cada fila con su monto como una barra desde el centro, todas en la misma escala. */
const enBalance = (filas) => { const maximo = Math.max(...filas.map((f) => Math.abs(f.monto))); return filas.map((f) => ({ ...f, dibujo: filas.length > 1 && maximo ? { tipo: 'balance', monto: f.monto, maximo } : null })); };

const delCliente = ({ calculo, compra }) => comprasParaUnir(calculo.lineas, compra).filter((c) => c.mismoCliente);

/**
 * El orden importa: responde el primero que calza, salvo «porque», que vale si no hay otro.
 * responder({ calculo, periodo, datos, compra, linea, ventas, producto }) → { titulo, texto, filas, nota, cifras, compras, ... }
 *   ventas    los productos por los que se pregunta: uno, o todos los de la compra
 *   producto  true si se preguntó por uno solo
 * «dibujo» acompaña a la respuesta o a una fila cuando hay montos que comparar. Una fecha o una decisión anterior no llevan.
 */
const TEMAS = [
  {
    id: 'excluir', patron: /\b(si|cuando) (la |lo |se )?(exclu\w+|quit\w+|sac\w+|elimin\w+)|\bpasa si\b/,
    responder: ({ linea }) => ({ titulo: `Efecto de excluir ${linea.descripcion}`, efecto: linea }),
  },
  {
    id: 'decidido', patron: /\b(antes|anterior(es|mente)?|otras veces|la vez pasada|siempre|decisiones|parecid\w+)\b/,
    responder: ({ datos, periodo, linea }) => (casosParecidos(datos, periodo, linea)
      ? { titulo: `Decisiones anteriores sobre ${linea.descripcion}`, antecedentes: linea }
      : { titulo: 'Sin decisiones anteriores', texto: `No hay casos parecidos de ${linea.descripcion} que ya se hayan decidido.` }),
  },
  {
    id: 'pendiente', patron: /\b(que|cual\w*|cuant\w*)( \w+)? falta\w*( (por|de|para))?( revis\w+| resolv\w+| decid\w+)?\b|pendientes?|por resolver|\bque (hago|debo|conviene|recomiend\w+|me sugier\w+)|recomenda\w+|observa\w+|\bpor ?que (la |lo |me )?(tengo que |debo |pide |hay que )?revis\w+|amarill\w+/, excepto: /compens|precio real/,
    responder: ({ compra, ventas, periodo, datos, calculo }) => {
      const faltan = ventas.filter(faltaRevisar);
      if (!faltan.length) return { titulo: 'No falta revisar nada', texto: ventas.length === 1 ? `${ventas[0].descripcion} ya está revisado.` : 'Todos los productos de la compra ya están revisados.' };
      const motivos = (l) => l.observaciones.filter((o) => TEXTO_OBS[o]);
      const contexto = (l) => ({ periodo, vendedor: datos.vendedores.find((v) => v.codigo === l.codigoVendedor), saldo: compra.resultado, devuelta: ventaDevuelta(datos.periodos, l), delProducto: calculo.lineas.filter((x) => x.codigoProducto === l.codigoProducto).length });
      const orden = [...faltan].sort((a, b) => Boolean(motivos(b).length) - Boolean(motivos(a).length));
      return {
        titulo: `${plural(faltan.length, 'producto por revisar', 'productos por revisar')}`,
        dibujo: ventas.length > 1 ? { tipo: 'piezas', hechas: ventas.length - faltan.length, faltan: faltan.length } : null,
        filas: porProducto(orden, (l) => (motivos(l).length ? enLista(motivos(l).map((o) => TEXTO_OBS[o].nombre)) : 'Sin observaciones'),
          (l) => (motivos(l).length ? motivos(l).map((o) => oracion(o === 'SOBREPRECIO_NEGATIVO' ? resumenDeVenta(l, compra) : explicarMotivo(o, l, contexto(l)), o === 'EN_CONSULTA' ? '' : recomendar(o, compra, l))).join(' ') : 'Mira su precio y su sobreprecio. Si son correctos, haz clic en "Está bien".')),
        nota: quedan(orden),
      };
    },
  },
  {
    id: 'obsequio', patron: /regal\w+|obsequi\w+|gratis|\bprovis\b|precio cero|\b(a|en) cero\b|sin cobrar/,
    responder: ({ ventas, compra }) => {
      const suyas = ventas.filter((l) => l.tipoDoc !== 'NC' && (l.precioVenta === 0 || l.provis));
      if (!suyas.length) return { titulo: 'Sin obsequios ni ventas Provis', texto: ventas.length === 1 ? `${ventas[0].descripcion} se vendió a ${soles(ventas[0].precioVenta)}.` : 'Todos los productos de la compra se cobraron y ninguno está marcado como Provis.' };
      return {
        titulo: plural(suyas.length, 'producto a precio cero o Provis', 'productos a precio cero o Provis'),
        filas: conDibujo(porProducto(suyas, () => null, (l) => {
          const o = obsequioPosible(l, compra);
          return oracion(resumenDeVenta(l, compra), o && (o.alcanza ? `Como obsequio vale ${soles(o.valor)} y el sobreprecio de la compra alcanza para cubrirlo.` : `Como obsequio vale ${soles(o.valor)} y el sobreprecio de la compra no alcanza para cubrirlo.`));
        }), suyas, (l) => {
          const o = obsequioPosible(l, compra);
          if (!o) return cubierto(l, compra);
          const cubre = Math.max(0, Math.min(o.valor, compra.resultado));
          return { tipo: 'cobertura', titulo: 'Valor del obsequio', datos: { total: o.valor, falta: o.valor - cubre, partes: cubre ? [{ id: 'compra', nombre: 'Lo cubre el sobreprecio de la compra', monto: cubre }] : [] } };
        }),
        nota: quedan(suyas),
      };
    },
  },
  {
    id: 'otras-compras', patron: /\botr[oa]s? (compras?|dias?|boletas?|facturas?|ventas? (del?|al) cliente)\b|\bmas compras\b|compr\w+ (mas|antes|despues|otro)|\bcon (cual|que)( otra)? (compra )?(se )?(un|junt|compens)\w+|\b(unir|juntar)/,
    responder: (c) => {
      const suyas = delCliente(c);
      const nombre = nombrePropio(c.compra.primera.cliente) || 'El cliente';
      if (!suyas.length) return { titulo: 'Sin otras compras del cliente', texto: `${nombre} no tiene más compras con ${primerNombre(c.linea)} en el periodo.` };
      return {
        titulo: `${plural(suyas.length, 'compra más', 'compras más')} de ${nombre}`,
        texto: c.compra.falta ? `A esta compra le faltan ${soles(c.compra.falta)} por compensar.` : undefined,
        compras: suyas.map((x) => ({ ...x, halladas: x.ventas })),
        porCubrir: c.compra.falta,
      };
    },
  },
  {
    id: 'otros-precios', patron: /\botr[oa]s? (precios?|ventas?|vendedor\w*|clientes?)\b|\b(a como|a cuanto|a que precio) (se |lo |la )?(vend|suel|est)\w+|normalmente|\bsuele\w*|\bpromedio|mas barat\w+ (a|en) otr\w+/,
    responder: ({ calculo, linea, ventas, producto }) => {
      const elegidas = producto ? ventas : [linea];
      const filas = porProducto(elegidas, (l) => l.precioVenta, (l) => {
        const { ventas: otras, minimo, maximo } = contextoDeVenta(calculo.lineas, l).producto;
        if (!otras.length) return 'No hay otra venta de este producto en el periodo.';
        return `${otras.length === 1 ? 'La otra venta del periodo fue' : `Las otras ${otras.length} ventas del periodo fueron`} ${minimo === maximo ? `a ${soles(minimo)}` : `entre ${soles(minimo)} y ${soles(maximo)}`} ${porUnidad(l)}. ${otras.length > 1 ? 'Las más cercanas: ' : ''}${otras.slice(0, 3).map((o) => `${soles(o.precioVenta)} el ${fecha(o.fecha)}, de ${primerNombre(o)}`).join('. ')}.`;
      });
      return { titulo: 'Precio en otras ventas', filas: conDibujo(filas, elegidas, (l) => {
        const otras = contextoDeVenta(calculo.lineas, l).producto.ventas.map((o) => o.precioVenta);
        return l.precioVenta > 0 && otras.length ? { tipo: 'regla', marcas: enRegla(l.precioVenta, l.precioVenta, otras), centro: { nombre: 'Esta venta', valor: l.precioVenta }, puntos: otras.length === 1 ? 'La otra venta' : 'Las otras ventas' } : null;
      }) };
    },
  },
  {
    id: 'boletas', patron: /boletas?|facturas?|documentos?|notas? de credito|devol\w+|devuel\w+/,
    responder: ({ compra }) => ({
      titulo: compra.documentos.length === 1 ? 'Un solo documento' : `${compra.documentos.length} documentos en la compra`,
      filas: enBalance(compra.documentos.map(({ clave, ventas }) => {
        const s = sumar(ventas.filter(cuenta).map((l) => l.sobreprecio ?? 0));
        return { id: clave, titulo: documento(ventas[0]), monto: s, valor: soles(s), negativo: s < 0, texto: `Del ${fecha(ventas[0].fecha)}, con ${plural(ventas.length, 'producto', 'productos')}: ${enLista(ventas.slice(0, 3).map((l) => l.descripcion).concat(ventas.length > 3 ? [`${ventas.length - 3} más`] : []))}.` };
      })),
      nota: compra.documentos.length > 1 ? 'El monto es el sobreprecio que suma o resta cada documento.' : 'El monto es el sobreprecio del documento.',
    }),
  },
  {
    id: 'comision', patron: /comisi\w+|\bcuota\b|\bnivel\b/,
    responder: ({ ventas, compra, producto }) => ({
      titulo: producto ? 'Comisión del producto' : `Comisión de la compra: ${soles(compra.comision)}`,
      dibujo: { tipo: 'cuota' },
      filas: porProducto(ventas, (l) => l.comision, (l) => {
        const u = paso(l, 'comision-unidad');
        return cuenta(l) ? oracion(u.texto, l.comision && `Son ${soles(l.comisionUnidad)} ${porUnidad(l)} por ${cantidad(l.cantidad, l.unidad).replace(/\.$/, '')}.`) : 'Está excluido y no lleva comisión.';
      }),
      nota: quedan(ventas),
    }),
  },
  {
    id: 'compensa', patron: /compens\w+|cubr\w+|\bsobra\w*|falta\w*|descuent\w*|descont\w+|alcanz\w+/, excepto: /precios? real/,
    responder: ({ compra, ventas, producto, ...c }) => {
      const debajo = ventas.filter((l) => vendida(l) && l.sobreprecio < 0);
      const mejores = compra.falta ? delCliente({ compra, ...c }).filter((x) => x.resultado > 0) : [];
      return {
        titulo: null, veredicto: !producto, dibujo: producto ? null : { tipo: 'comparacion' },
        ...(producto && !debajo.length ? { titulo: ventas[0].descripcion, texto: resumenDeVenta(ventas[0], compra) } : {}),
        filas: conDibujo(porProducto(debajo, (l) => l.sobreprecio, (l) => cobertura(l, compra)), debajo, (l) => cubierto(l, compra)),
        nota: quedan(debajo),
        ...(mejores.length ? { tituloCompras: 'Otras compras del cliente con sobreprecio a favor', compras: mejores.map((x) => ({ ...x, halladas: x.ventas })), porCubrir: compra.falta } : {}),
      };
    },
  },
  {
    id: 'bajo', patron: /debajo|\bmenos\b|\bbajo\b|barat\w+|en contra|negativ\w+|perd\w+/,
    responder: ({ ventas, compra }) => {
      const suyas = ventas.filter((l) => vendida(l) && l.sobreprecio < 0);
      return suyas.length ? { titulo: plural(suyas.length, 'producto bajo el precio real', 'productos bajo el precio real'), filas: conDibujo(porProducto(suyas, (l) => l.sobreprecio, (l) => resumenDeVenta(l, compra)), suyas, enPrecioReal), nota: quedan(suyas) }
        : { titulo: 'Ninguno bajo el precio real', texto: compra.sinComparar.some((l) => l.precioVenta > 0) ? 'Falta el precio real de algún producto, y de ese no se puede saber.' : 'Todo se vendió al precio real o por encima.' };
    },
  },
  {
    id: 'encima', patron: /encima|\bmas car\w+|a favor|sobreprecio/,
    responder: ({ ventas, compra }) => {
      const suyas = ventas.filter((l) => vendida(l) && l.sobreprecio > 0);
      return suyas.length ? { titulo: plural(suyas.length, 'producto sobre el precio real', 'productos sobre el precio real'), filas: conDibujo(porProducto(suyas, (l) => l.sobreprecio, (l) => resumenDeVenta(l, compra)), suyas, enPrecioReal), nota: quedan(suyas) }
        : { titulo: 'Ninguno sobre el precio real', texto: 'Ningún producto de la compra deja sobreprecio a favor.' };
    },
  },
  {
    id: 'precio-real', patron: /precios? real(es)?|\breal\b|\blista\b|precio (minimo|publico|de tienda)|\bp[123]\b|de donde sale|con que (precio )?(se )?compar\w+/,
    responder: ({ ventas }) => ({
      titulo: ventas.length === 1 ? 'Precio real del producto' : 'Precio real de cada producto',
      filas: conDibujo(porProducto(ventas, (l) => (l.precioReal === null ? 'Sin dato' : l.precioReal), (l) => {
        const lista = [['Precio público', l.precioPublico], ['Precio de tienda', l.precioTienda], ['Precio mínimo', l.precioMinimo]].filter(([, v]) => v !== null && v !== undefined);
        const origen = l.listaPrecio ? `Lista: ${l.listaPrecio.lista ?? 'sin nombre'}, vigente desde el ${fecha(l.listaPrecio.desde)}.` : '';
        return oracion(paso(l, 'precio-real').texto, lista.length > 0 && `${lista.map(([n, v], i) => `${i ? n.toLowerCase() : n}: ${soles(v)}`).join(', ')}.`, origen);
      }), ventas, enPrecioReal),
      nota: quedan(ventas),
    }),
  },
  {
    id: 'pago', patron: /\b(gan|cobr|recib|pag)(a|an|ar|ara|e|en|o|ir|ira|io)\b(?! con)|le toca|le queda|le deja/, excepto: /como (se )?pag|forma de pago/,
    responder: ({ linea, producto, ventas, compra }) => (producto && compra.ventas.length > 1
      ? { titulo: `Comisión de ${ventas[0].descripcion}`, filas: porProducto(ventas, (l) => l.comision, (l) => paso(l, 'comision-unidad').texto) }
      : { titulo: null, pago: true, texto: vendida(linea) && !compra.comision ? paso(linea, 'comision-unidad').texto : undefined }),
  },
  {
    id: 'datos', patron: /como (se )?pag\w+|forma de pago|tarjeta|contado|credito|recargo|punto de venta|tienda|local|\bcuando\b|\bfecha\b|\bdia\b|\bquien\b|vendedor\w*|\bcliente\b|\bmarca\b|\bcodigo\b/,
    responder: ({ linea: l, compra }) => ({
      titulo: 'Datos de la compra',
      cifras: [['Cliente', nombrePropio(l.cliente) || 'Sin nombre'], ['Vendedor', nombrePropio(l.nombreVendedor) || l.codigoVendedor], ['Fecha', fecha(compra.fecha)], ['Forma de pago', l.formaPago?.trim()], ['Punto de venta', l.puntoVenta && nombrePropio(l.puntoVenta)], ['Marca del producto', l.marca], ['Código del producto', l.codigoProducto]].filter(([, v]) => v),
      texto: l.recargo > 0 ? `Por la forma de pago, los precios de la lista suben ${String(l.recargo).replace('.', ',')} %.` : undefined,
    }),
  },
  {
    id: 'total', patron: /\bcuant[oa]s?\b|\btotal\b|cantidad|\bque (compr|llev|vend)\w+|productos?/,
    responder: ({ ventas, compra, producto }) => ({
      titulo: producto ? ventas[0].descripcion : `${plural(compra.ventas.length, 'producto', 'productos')} por ${soles(compra.total)}`,
      filas: conDibujo(porProducto(ventas, (l) => l.total, (l) => `${cantidad(l.cantidad, l.unidad)} a ${soles(l.precioVenta)} ${porUnidad(l)}.`), ventas,
        (l) => (ventas.length > 1 && l.total > 0 ? { tipo: 'monto', parte: l.total / Math.max(...ventas.map((v) => v.total)) } : null)), nota: quedan(ventas),
    }),
  },
  {
    id: 'porque', patron: /por ?que|motivo|razon|explic\w+|resum\w+|que paso|como queda/,
    responder: ({ ventas, compra, producto }) => ({
      titulo: producto ? 'Qué pasó con el producto' : null, veredicto: !producto, dibujo: producto ? null : { tipo: 'comparacion' },
      filas: conDibujo(porProducto(ventas, (l) => (!cuenta(l) ? 'No cuenta' : l.precioReal === null ? 'Sin comparar' : l.sobreprecio), (l) => resumenDeVenta(l, compra)), ventas, enPrecioReal),
      nota: quedan(ventas), pago: !producto,
    }),
  },
];

const VACIAS = new Set('otra otras otro otros compras cliente tiene puede para pero como este esta esto ese esa eso producto productos venta ventas compra precio real vendio vendido cuanto cuando donde porque'.split(' '));
const palabras = (t) => sinTildes(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Productos de la compra que nombra la pregunta. Gana el que reúne más palabras. */
function nombrados(texto, ventas) {
  const dichas = palabras(texto).filter((p) => p.length > 3 && !VACIAS.has(p));
  const puntos = ventas.map((l) => {
    const suyas = palabras(`${l.descripcion} ${l.codigoProducto}`);
    return dichas.filter((p) => suyas.some((q) => q.startsWith(p.length > 4 ? p.replace(/s$/, '') : p) || (p.length > 4 && casiIguales(p, q)))).length;
  });
  const mayor = Math.max(0, ...puntos);
  return mayor ? ventas.filter((_, i) => puntos[i] === mayor) : [];
}

const delPeriodo = new WeakMap();
/** Palabras de la pregunta que nombran un producto del periodo que no está en la compra. «Obsequio» puede estar en un nombre y ser también lo que se pregunta. */
function fueraDeLaCompra(texto, lineas) {
  if (!delPeriodo.has(lineas)) delPeriodo.set(lineas, new Set([...new Set(lineas.map((l) => l.descripcion))].flatMap(palabras)));
  const todas = delPeriodo.get(lineas);
  return palabras(texto).filter((p) => p.length > 4 && !VACIAS.has(p) && (todas.has(p) || todas.has(p.replace(/s$/, ''))) && !TEMAS.some((x) => x.patron.test(` ${p} `)));
}

/**
 * @returns { tipo: 'vacio'|'nada'|'respuesta', tema, respuesta, tareas, fuera }
 *   fuera      palabras que nombran productos que no están en la compra
 *   respuesta  { titulo, texto, filas: [{ id, titulo, valor, negativo, texto, dibujo }], dibujo, cifras, compras, porCubrir, nota, veredicto, pago, efecto, antecedentes }
 *   tareas     pasos de la guía de uso, si se pregunta cómo hacer algo
 */
export function preguntarPorCompra(texto, { calculo, periodo, datos, linea }) {
  const t = ` ${sinTildes(texto).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  if (!t.trim()) return { tipo: 'vacio', tareas: [] };
  const compra = compraCompleta(calculo.lineas, linea);
  const guia = entender(texto);
  const comoHacer = /^ (como (se |puedo |hago |le |lo |la )?\w+(r|go|o) |donde |puedo |quiero |se puede )/.test(t) && !/como se (pago|calculo|cobro|vendio) /.test(t);
  if (comoHacer && ['clara', 'duda'].includes(guia.tipo) && guia.tareas.length) return { tipo: 'nada', tareas: guia.tareas };
  const elegidos = nombrados(texto, compra.ventas);
  const fuera = elegidos.length ? [] : fueraDeLaCompra(texto, calculo.lineas);
  if (fuera.length) return { tipo: 'nada', tareas: [], fuera };
  const este = /\b(est[ea]|es[ea]) (producto|venta|articulo)\b/.test(t);
  // «Este producto» es el abierto, aunque la compra tenga varios.
  const ventas = elegidos.length ? elegidos : este ? [linea] : [linea, ...compra.ventas.filter((l) => l !== linea)];
  const producto = elegidos.length === 1 || (este && !elegidos.length) || compra.ventas.length === 1;
  const tema = TEMAS.find((x) => x.patron.test(t) && !x.excepto?.test(t)) ?? (elegidos.length ? TEMAS.at(-1) : null);
  if (!tema) return { tipo: 'nada', tareas: guia.tipo === 'clara' ? guia.tareas : [] };
  return { tipo: 'respuesta', tema: tema.id, tareas: [], respuesta: tema.responder({ calculo, periodo, datos, compra, linea: elegidos[0] ?? linea, ventas, producto }) };
}

/** Preguntas que tienen sentido en esta compra, según lo que hay en ella. */
export function preguntasDeLaCompra({ calculo, linea }) {
  const compra = compraCompleta(calculo.lineas, linea);
  const hay = (f) => compra.ventas.some(f);
  return [
    compra.falta ? `¿Por qué faltan ${soles(compra.falta)} por compensar?` : '¿Por qué queda así?',
    `¿Cuánto recibe ${primerNombre(linea)}?`,
    hay((l) => faltaRevisar(l) && l.observaciones.length) && '¿Qué falta resolver?',
    hay((l) => vendida(l) && l.sobreprecio < 0) && '¿Qué se vendió bajo el precio real?',
    '¿De dónde sale el precio real?',
    hay((l) => vendida(l) && !l.comision) ? '¿Por qué la comisión es cero?' : '¿Cómo se calculó la comisión?',
    `¿A cuánto se vendió ${linea.descripcion} en otras ventas?`,
    compra.documentos.length > 1 && '¿Cuánto suma cada boleta?',
    hay((l) => l.tipoDoc !== 'NC' && l.precioVenta === 0) && '¿Puede ser un obsequio?',
    delCliente({ calculo, compra }).length > 0 && '¿Tiene otras compras el cliente?',
    linea.formaPago && '¿Cómo se pagó?',
    `¿Qué pasa si se excluye ${linea.descripcion}?`,
  ].filter(Boolean);
}
