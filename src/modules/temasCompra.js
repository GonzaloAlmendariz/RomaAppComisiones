// Los temas de "Preguntar sobre esta compra": qué palabras piden cada uno y qué se contesta. Son reglas fijas, sin IA ni
// conexión. Ningún monto se decide aquí: todos vienen del cálculo.

import { casosParecidos } from '../domain/antecedentes.js';
import { faltaRevisar } from '../domain/calculo.js';
import { claveDeDocumento, deOtrosVendedores, liquidacionDe, obsequioPosible, sinPrecio } from '../domain/compras.js';
import { contextoDeVenta, ventaDevuelta } from '../domain/contexto.js';
import { porCantidad, redondear, sumar } from '../domain/dinero.js';
import { cambiosDeLaCompra } from '../domain/historial.js';
import { promocionesDeLaVenta } from '../domain/listasAplicadas.js';
import { TEXTO_OBS } from '../domain/observaciones.js';
import { cantidad, enLista, fecha, fechaHora, nombrePropio, plural, porcentajeTexto, soles } from '../lib/formato.js';
import { enRegla } from './dibujosCompra.js';
import { comparable, conDibujo, cubierto, cuenta, delCliente, documento, enBalance, enPrecioReal, fila, oracion, paso, porProducto, primerNombre, quedan, vendida } from './piezasRespuesta.js';
import { SUPUESTOS } from './supuestosCompra.js';
import { cobertura, explicarMotivo, porUnidad, recomendar, resumenDeVenta } from './textosCaso.js';
import { textoCambio } from './textosCambio.js';

/** Con quién se compra al por qué de un motivo: lo que pide explicarMotivo. */
const contextoDelMotivo = ({ periodo, datos, compra, calculo }, l) => ({ periodo, vendedor: datos.vendedores.find((v) => v.codigo === l.codigoVendedor), saldo: compra.resultado, devuelta: ventaDevuelta(datos.periodos, l), delProducto: calculo.lineas.filter((x) => x.codigoProducto === l.codigoProducto).length });
const conRecargo = (l, precio) => redondear(precio * (1 + l.recargo / 100));
const retencionDe = (liq) => sumar((liq?.filas ?? []).filter((f) => f.tipo === 'porcentaje').map((f) => f.porcentaje));
const pct = (n) => `${String(n).replace('.', ',')} %`;
const bajoElMinimo = (l) => vendida(l) && l.precioVenta > 0 && (l.escalon === 'BAJO_P1' || l.observaciones.includes('BAJO_PRECIO_MINIMO'));

/**
 * Qué quiere decir un término. Va solo si se pregunta, con lo que vale en esta compra.
 * [palabras, nombre, definición, dato de la compra]
 */
const DEFINICIONES = [
  [/sobre ?precio/, 'Sobreprecio', 'Es el precio de venta menos el precio real, por la cantidad. Si es negativo, se vendió por debajo.', ({ compra }) => `En esta compra suma ${soles(compra.resultado)}.`],
  [/precio real/, 'Precio real', 'Es el precio con que se compara la venta. Sale de la lista vigente el día de la venta: precio público, de tienda o mínimo, según a cuánto se vendió.', ({ linea: l }) => (l.precioReal === null ? '' : `El de ${l.descripcion} es ${soles(l.precioReal)}.`)],
  [/p1\b|(precio )?minimo/, 'Precio mínimo (P1)', 'Es el más bajo de la lista. Vender por debajo requiere aprobación de gerencia, y esa venta no lleva comisión.', ({ linea: l }) => (l.precioMinimo ? `El de ${l.descripcion} es ${soles(l.precioMinimo)}.` : '')],
  [/p2\b|precio de tienda/, 'Precio de tienda (P2)', 'Es el intermedio de la lista. A la comisión se le resta la diferencia con el precio público.', ({ linea: l }) => (l.precioTienda ? `El de ${l.descripcion} es ${soles(l.precioTienda)}.` : '')],
  [/p3\b|precio publico/, 'Precio público (P3)', 'Es el más alto de la lista. Al venderse a ese precio o más, la comisión se paga completa.', ({ linea: l }) => (l.precioPublico ? `El de ${l.descripcion} es ${soles(l.precioPublico)}.` : '')],
  [/provis/, 'Venta Provis', 'Es una venta cuya comisión va aparte de la cuota y se deposita en la tarjeta Provis.', ({ compra }) => (compra.ventas.some((l) => l.provis) ? 'En esta compra hay al menos una.' : 'En esta compra no hay ninguna.')],
  [/compens\w+|compesa\w*/, 'Compensación', 'Lo que un producto se vendió de más cubre lo que otro se vendió de menos, dentro de la misma compra.', ({ compra }) => (compra.sinCubrir ? `En esta faltan ${soles(compra.sinCubrir)}.` : compra.enContra ? 'Esta compra se compensa.' : 'En esta no hay nada por compensar.')],
  [/comision (1|2)|\bc[12]\b/, 'Comisión 1 y Comisión 2', 'Son las dos comisiones de cada producto. Se paga una sola: la 1 si el vendedor alcanza el nivel 1 de la cuota y la 2 si alcanza el nivel 2.', ({ calculo, linea }) => { const n = liquidacionDe(calculo, linea)?.nivelCuota; return n ? `Hoy tiene el nivel ${n}.` : ''; }],
  [/cuota|nivel/, 'Cuota', 'Es lo que el vendedor debe vender en el periodo para ganar comisiones. Tiene dos niveles.', null],
  [/retencion/, 'Retención', 'Es la parte de la comisión que no se paga en el periodo.', ({ calculo, linea }) => `En este periodo es de ${pct(retencionDe(liquidacionDe(calculo, linea)))}.`],
  [/obsequio|regalo/, 'Obsequio', 'Es un producto que se entrega sin cobrar. Lleva precio real y comisión, y su valor lo cubre el sobreprecio de la compra.', null],
  [/(en )?consulta/, 'En consulta', 'Es una venta sobre la que se hizo una pregunta y que sigue por revisar hasta que se decida.', null],
  [/exclu\w+/, 'Venta excluida', 'Se ve en la compra, pero no suma a la cuota, la comisión ni el sobreprecio.', null],
  [/notas? de credito|\bnc\b/, 'Nota de crédito', 'Es el documento de una devolución. Resta la comisión que pagó la venta.', null],
  [/recargo/, 'Recargo', 'Es lo que sube el precio de la lista por la forma de pago.', ({ linea: l }) => (l.recargo ? `En esta compra es de ${pct(l.recargo)}.` : 'Esta compra no lo lleva.')],
  [/paquete|combo/, 'Paquete', 'Son productos que se venden juntos y pagan una sola comisión.', null],
  [/\bcompra\b/, 'Compra', 'Es lo que un vendedor le vendió a un cliente en un día, en uno o varios documentos.', null],
  [/por (revisar|resolver)|observacion\w*/, 'Por revisar', 'Es una venta que falta comprobar. Si además tiene una observación, falta un dato o hay algo por decidir.', null],
];
const PIDE_DEFINICION = /^ (que|cual) (es|son|significa\w*|quiere decir|quieren decir|viene a ser|seria) (eso de |esto de |lo de |estar |un |una |el |la |los |las )*/;
const definicionDe = (t) => { const pedido = t.match(PIDE_DEFINICION); return pedido && !/^ cual/.test(t) ? DEFINICIONES.find(([p]) => { const m = t.slice(pedido[0].length).match(p); return m?.index === 0; }) : null; };

/** Lo que la app no registra, para no contestar con otro dato. */
const SIN_DATO = [
  [/telefono|celular|\bcorreo\b|email|whatsapp/, 'el teléfono ni el correo del cliente'],
  [/direccion|donde vive|domicilio|distrito/, 'la dirección del cliente'],
  [/\bhoras?\b/, 'la hora de la venta', ({ compra }) => `Solo la fecha: ${fecha(compra.fecha)}.`],
  [/\bcostos?\b|\bmargen\b|utilidad|\bganancia\b|(gan\w+|perd\w+|pierde) (la )?(empresa|tienda|roma)\b/, 'el costo de los productos ni la ganancia de la empresa', ({ compra }) => (compra.resultado > 0 ? `De esta compra quedan ${soles(compra.resultado)} de sobreprecio para la empresa.` : compra.falta ? 'Esta compra no deja sobreprecio.' : '')],
  [/\bstock\b|almacen|inventario|quedan en tienda/, 'las existencias'],
  [/entreg(o|a|aron|ado|ada)\b(?! gratis)|despach\w+|recogi\w+/, 'la entrega de los productos'],
  [/garantia|reclam\w+/, 'garantías ni reclamos'],
];
const sinDatoDe = (t) => SIN_DATO.find(([p]) => p.test(t));

const punto = (id, titulo, bien, texto) => ({ id, titulo, valor: bien ? 'Correcto' : 'Por resolver', negativo: !bien, texto });

const PRIMEROS = [
  {
    id: 'que-es', grupo: 'resultado', patron: PIDE_DEFINICION, si: ({ t }) => Boolean(definicionDe(t)),
    responder: (c) => { const [, titulo, texto, dato] = definicionDe(c.t); return { titulo, texto: oracion(texto, dato?.(c)), dibujo: titulo === 'Cuota' ? { tipo: 'cuota' } : null }; },
  },
  {
    id: 'sin-dato', grupo: 'cliente', patron: /./, si: ({ t }) => Boolean(sinDatoDe(t)),
    responder: (c) => { const [, que, dato] = sinDatoDe(c.t); return { titulo: 'Dato que la app no tiene', texto: oracion(`El archivo de SIEERP no trae ${que}.`, dato?.(c)) }; },
  },
  ...SUPUESTOS,
  {
    id: 'pago', grupo: 'pago', patron: /\bpago\b.*negativ\w+|negativ\w+.*\bpago\b|\bpoco\b.*\b(gan|recib|pag)|\b(gan|recib|pag)\w+.*\bpoco\b/,
    responder: (c) => ({ titulo: null, pago: true, veredicto: Boolean(c.compra.falta) }),
  },
  {
    id: 'retencion', grupo: 'pago', patron: /reten\w+|retien\w+|\b(quitan?|descuentan?|pagan?) (solo )?(la mitad|el \d+ por ciento|el 50)/,
    responder: ({ calculo, linea, t }) => {
      const liq = liquidacionDe(calculo, linea);
      const n = retencionDe(liq);
      if (!n) return { titulo: 'Sin retención', texto: `${nombrePropio(linea.nombreVendedor)} no lleva retención en el periodo.` };
      return {
        titulo: `Retención de ${pct(n)}`, pago: true,
        texto: oracion('Se calcula sobre la comisión, después de restar lo que la compra no compensa.', /cuando|devuelv\w+|devolv\w+/.test(t) && 'La app no registra cuándo se paga lo retenido.'),
      };
    },
  },
  {
    id: 'cuota', grupo: 'pago', patron: /\bcuotas?\b|\bnivel(es)?\b|\bmeta\b|(vendi\w+|ventas?|lleva\w*) .*(en el|del|este) (mes|periodo)/, excepto: /\bprecios?\b|otros? vendedor/,
    responder: ({ calculo, linea, compra }) => {
      const liq = liquidacionDe(calculo, linea);
      const nombre = nombrePropio(linea.nombreVendedor) || 'El vendedor';
      if (!liq?.cuotas?.some((c) => c > 0)) return { titulo: 'Sin cuota registrada', texto: `${nombre} vendió ${soles(liq?.ventas ?? 0)} en el periodo y no tiene una cuota que alcanzar.` };
      const siguiente = liq.cuotas.findIndex((c) => liq.ventas < c);
      const concedido = liq.nivelCuota > liq.nivelAlcanzado;
      return {
        titulo: concedido ? `Nivel ${liq.nivelCuota} concedido` : liq.nivelAlcanzado ? `Nivel ${liq.nivelAlcanzado} alcanzado` : 'Cuota sin alcanzar',
        dibujo: { tipo: 'cuota' },
        texto: oracion(`${nombre} vendió ${soles(liq.ventas)} en el periodo, el ${porcentajeTexto(liq.avanceCuota)} del nivel 1.`, siguiente >= 0 ? `Le faltan ${soles(liq.cuotas[siguiente] - liq.ventas)} para el nivel ${siguiente + 1}.` : '', concedido && liq.cuota?.motivoNivel && `Motivo del nivel concedido: ${liq.cuota.motivoNivel.replace(/\.$/, '')}.`),
        cifras: [...liq.cuotas.map((c, i) => [`Nivel ${i + 1}`, soles(c)]), ['Suma de esta compra', soles(compra.total)], liq.cuota?.proporcional && ['Días trabajados', String(liq.cuota.dias)]].filter(Boolean),
      };
    },
  },
  {
    id: 'autorizacion', grupo: 'decision', patron: /gerencia|autoriz\w+|\bpermiso\b|\baprob(o|aron|ado|ada|acion)\b|(bajo|debajo|menos) (d?el )?(precio )?minimo|\bp1\b.*(bajo|debajo)|(bajo|debajo) (d?el )?p1\b/, excepto: /\b(respond|contest)\w+|\bdijo\b/,
    responder: (c) => {
      const suyas = c.ventas.filter(bajoElMinimo);
      const sinMinimo = c.ventas.filter((l) => comparable(l) && !l.precioMinimo && l.sobreprecio < 0 && !bajoElMinimo(l));
      const ajuste = c.compra.descuento;
      const registrado = ajuste && `El descuento de la compra lo ajustó ${ajuste.persona || 'alguien sin nombre'} el ${fecha(String(ajuste.fecha).slice(0, 10))}. Motivo: ${ajuste.motivo}`;
      if (!suyas.length) return { titulo: 'Sin ventas bajo el precio mínimo', texto: oracion(sinMinimo.length ? `La lista no tiene el precio mínimo de ${enLista(sinMinimo.map((l) => l.descripcion))}, así que no se puede saber si requiere aprobación.` : 'Ningún producto requiere aprobación de gerencia.', registrado) };
      return {
        titulo: `${plural(suyas.length, 'producto requiere', 'productos requieren')} aprobación de gerencia`,
        filas: conDibujo(porProducto(suyas, (l) => l.sobreprecio, (l) => oracion(explicarMotivo('BAJO_PRECIO_MINIMO', l, contextoDelMotivo(c, l)), l.consulta?.a === 'Gerencia' && `Se consultó a gerencia: "${l.consulta.pregunta}". ${l.consulta.respuesta ? `Respondió: "${l.consulta.respuesta}".` : 'Sin respuesta todavía.'}`)), suyas, enPrecioReal),
        nota: registrado || (suyas.some((l) => l.consulta?.a === 'Gerencia') ? quedan(suyas) : 'No figura una aprobación registrada en esta compra.'),
      };
    },
  },
  {
    id: 'recargo', grupo: 'precio', patron: /recargo|\bcon tarjeta\b|\btarjeta\b.*\b(sub\w+|cobr\w+|suma\w*|cuesta)|(sub\w+).*(forma de pago|tarjeta)/, excepto: /tarjeta provis/,
    responder: ({ ventas, linea, compra }) => {
      const suyas = compra.ventas.filter((l) => l.recargo > 0 && l.precioLista && l.precioReal && !l.correccion?.precioReal);
      if (!compra.ventas.some((l) => l.recargo > 0)) return { titulo: 'Sin recargo', texto: linea.formaPago?.trim() ? `La forma de pago es ${linea.formaPago.trim()} y no sube los precios de la lista.` : 'La venta no tiene una forma de pago con recargo.' };
      const pedidas = suyas.filter((l) => ventas.includes(l));
      return { titulo: `Recargo de ${pct(linea.recargo)}`, texto: `La forma de pago es ${linea.formaPago?.trim()}. El precio de la lista sube y con ese se compara la venta.`,
        filas: porProducto(pedidas, (l) => l.precioReal, (l) => `De ${soles(l.precioLista)} en la lista a ${soles(l.precioReal)} con el recargo.`), nota: quedan(pedidas) };
    },
  },
  {
    id: 'lista', grupo: 'precio', patron: /\b(que|cual|de que|con que) listas?\b|\blista\b.*(vigent\w+|rige|us\w+|aplic\w+|correct\w+)|(vigent\w+|rige).*(lista|precio)|desde cuando.*(precio|lista)|precios? .*\b(antes|antiguo|anterior|nuevo|viejo)\b|\b(antiguo|nuevo|viejo) precio|comunicado|(cambi(o|aron|a)|subi\w+|sube|baj(o|aron)) (de |el |los )?precios?|precios? (cambi\w+|subi\w+|baj(o|aron))/,
    responder: ({ ventas }) => ({
      titulo: ventas.length === 1 ? 'Lista de precios del producto' : 'Lista de precios de cada producto',
      filas: porProducto(ventas, (l) => (l.precioReal === null ? 'Sin dato' : l.precioReal), (l) => oracion(
        l.listaPrecio ? `${l.listaPrecio.lista ?? 'Lista sin nombre'}, vigente desde el ${fecha(l.listaPrecio.desde)}. Es la que rige el ${fecha(l.fecha)}, día de la venta.` : l.correccion?.precioReal !== undefined ? 'El precio real se corrigió a mano.' : l.precioReal === null ? 'Ninguna lista tiene el precio de este producto.' : 'Es el precio que tiene en el catálogo, sin una lista con fecha.',
        l.cambioDePrecio ? `El precio pasó de ${soles(l.cambioDePrecio.antes)} a ${soles(l.cambioDePrecio.despues)} ese mismo día y se usa el más bajo.` : '')),
      nota: quedan(ventas),
    }),
  },
  {
    id: 'promocion', grupo: 'precio', patron: /promoci\w+|\bpromo\b|\boferta\b|liquidacion de stock/,
    responder: ({ ventas, periodo }) => {
      const suyas = ventas.map((l) => [l, promocionesDeLaVenta(periodo, l, { factor: 1 + l.recargo / 100 })[0]]).filter(([, p]) => p);
      if (!suyas.length) return { titulo: 'Sin promoción', texto: periodo.promociones?.length ? 'Ningún precio de venta coincide con una promoción cargada.' : 'El periodo no tiene promociones cargadas.' };
      return { titulo: plural(suyas.length, 'producto con precio de promoción', 'productos con precio de promoción'), filas: suyas.map(([l, p]) => fila(l, p.precio, `Es su precio en "${p.titulo}", de ${p.lista}, desde el ${fecha(p.desde)}.`)), nota: 'Comprueba en el comunicado que la venta cumpla la promoción y si lleva comisión.' };
    },
  },
  {
    id: 'rebaja', grupo: 'precio', patron: /rebaja\w*|\bdescuento\b.*\b(cliente|precio|producto|tuvo|dieron|hicieron|lista|publico)\b|(porcentaje|que|cuanto) (de )?descuento|\b(dieron|dio|hicieron|hizo|tiene|tuvo|hubo|con) (un |algun )?descuento|(menos|barat\w+|debajo|bajo) (que |de |del )?(el )?(precio )?publico/, excepto: /vendedor|comision|compens/,
    responder: ({ ventas }) => {
      const suyas = ventas.filter((l) => vendida(l) && l.precioPublico && l.precioVenta > 0);
      if (!suyas.length) return { titulo: 'Sin precio público para comparar', texto: 'La lista no tiene el precio público de estos productos o se entregaron a precio cero.' };
      return {
        titulo: 'Venta frente al precio público',
        filas: conDibujo(porProducto(suyas, (l) => porCantidad(l.precioVenta - conRecargo(l, l.precioPublico), l.cantidad), (l) => {
          const publico = conRecargo(l, l.precioPublico);
          const d = publico - l.precioVenta;
          const base = `Se vendió a ${soles(l.precioVenta)} y el precio público${l.recargo ? ', con el recargo,' : ''} es ${soles(publico)}.`;
          return d > 0 ? `${base} Son ${soles(d)} menos ${porUnidad(l)}, un ${(100 * d / publico).toFixed(1).replace('.', ',')} %.` : d < 0 ? `${base} Son ${soles(-d)} más ${porUnidad(l)}.` : `${base} Es el mismo.`;
        }), suyas, (l) => ({ tipo: 'regla', marcas: enRegla(conRecargo(l, l.precioPublico), l.precioVenta), centro: { nombre: 'Precio público', valor: conRecargo(l, l.precioPublico) }, precio: { nombre: 'Se vendió a', valor: l.precioVenta } })),
        nota: quedan(suyas) ?? 'No es lo mismo que el sobreprecio, que se compara con el precio real.',
      };
    },
  },
  {
    id: 'consulta', grupo: 'decision', patron: /\bconsult\w+|\bpregunte\b|\bpregunto\b|\b(respond|contest)(io|ieron|o|aron|e|en|ido|ado)\b|que dijo\b|comentari\w+|\bnotas?\b(?! de)/,
    responder: ({ ventas }) => {
      const suyas = ventas.filter((l) => l.consulta);
      if (!suyas.length) return { titulo: 'Sin consultas', texto: 'No se ha dejado ninguna pregunta sobre estos productos.' };
      return { titulo: plural(suyas.length, 'consulta', 'consultas'), filas: porProducto(suyas, (l) => (l.consulta.cerrada ? 'Cerrada' : l.consulta.respuesta ? 'Con respuesta' : 'Sin respuesta'), (l) => oracion(`A ${l.consulta.a}${l.consulta.fecha ? `, el ${fecha(String(l.consulta.fecha).slice(0, 10))}` : ''}: "${l.consulta.pregunta}".`, l.consulta.respuesta && `Respuesta: "${l.consulta.respuesta}".`)) };
    },
  },
  {
    id: 'anulada', grupo: 'cliente', patron: /anulad\w+|exclu(id|y)\w+|no (se )?(cuenta|considera|suma)\b/,
    responder: (c) => {
      const suyas = c.ventas.filter((l) => !cuenta(l));
      if (!suyas.length) return { titulo: 'Todo cuenta', texto: c.ventas.length === 1 ? `${c.ventas[0].descripcion} no está anulado ni excluido.` : 'Ningún producto de la compra está anulado ni excluido.' };
      const cambios = cambiosDeLaCompra(c.datos, c.compra, c.periodo.id);
      return { titulo: plural(suyas.length, 'producto no cuenta', 'productos no cuentan'), filas: porProducto(suyas, () => 'No cuenta', (l) => {
        const x = cambios.find((f) => f.ventas.includes(l.id) && /exclu/i.test(f.titulo));
        return oracion(l.observaciones.includes('ANULADA') || l.excluida === undefined ? `SIEERP marca el documento con el estado "${l.estadoSieerp}".` : x ? `Lo excluyó ${x.persona || 'alguien sin nombre'} el ${fechaHora(x.fecha)}.` : 'Está excluido.', x?.motivo && `Motivo: ${x.motivo.texto}`, 'No suma a la cuota, la comisión ni el sobreprecio.');
      }) };
    },
  },
  {
    id: 'cambios', grupo: 'decision', patron: /\bcambios?\b(?! de precio)|correg\w+|corrig\w+|correcci\w+|modific\w+|\bajust\w+|\bedit\w+|historial|quien (lo |la )?(revis\w+|puso|coloco|escribio)\b|cuando (se |lo |la )*revis\w+|\b(toco|movio|altero)\b|que se (hizo|toco)/,
    responder: ({ datos, compra, periodo }) => {
      const cambios = cambiosDeLaCompra(datos, compra, periodo.id);
      if (!cambios.length) return { titulo: 'Sin cambios registrados', texto: 'Nadie ha corregido, ajustado ni excluido nada en esta compra.' };
      return { titulo: plural(cambios.length, 'cambio', 'cambios'), filas: cambios.slice(0, 8).map((f) => ({ id: f.id, titulo: f.titulo, valor: null, texto: oracion(`${f.persona || 'Sin nombre'}, ${fechaHora(f.fecha)}.`, f.ventas.length === 1 && f.sobre && `${f.sobre.nombre}.`, ...f.cambios.map((x) => `${textoCambio(x).replace(/\.$/, '')}.`), ...f.notas, f.motivo && `Motivo: ${f.motivo.texto}`) })), nota: cambios.length > 8 ? `Y ${cambios.length - 8} más, en el botón de cambios de la compra.` : undefined };
    },
  },
  {
    id: 'juntas', grupo: 'cliente', patron: /\b(estan?|van?|salen?|aparecen?|por ?que)\b.*\b(junt[oa]s?|unid[oa]s?|un(ieron|io)|agrup\w+|separad\w+)|por ?que (hay |son |tiene |salen |aparecen |estan )?(dos|tres|varias|varios|mas de una?|\d+) (boletas?|facturas?|documentos?)/,
    responder: ({ compra, periodo }) => {
      const manual = compra.documentos.filter((d) => periodo.compras?.[d.clave]);
      const nombre = nombrePropio(compra.primera.cliente) || 'el cliente';
      const notas = compra.documentos.some((d) => d.ventas[0].tipoDoc === 'NC') ? 'Una devolución va con la compra que devuelve.' : '';
      if (compra.documentos.length === 1) return { titulo: 'Un solo documento', texto: oracion(`La compra tiene solo ${documento(compra.primera).replace(/^./, (x) => x.toLowerCase())}.`, manual.length && 'Se separó a mano.') };
      return { titulo: manual.length ? 'Documentos unidos a mano' : `${compra.documentos.length} documentos de la misma compra`,
        texto: oracion(manual.length ? 'Se unieron en la revisión, así que se compensan entre sí.' : `Son del mismo vendedor, para ${nombre} y del mismo día. Por eso se revisan juntos y se compensan entre sí.`, notas),
        filas: compra.documentos.map((d) => ({ id: d.clave, titulo: documento(d.ventas[0]), valor: null, texto: `Del ${fecha(d.ventas[0].fecha)}, con ${plural(d.ventas.length, 'producto', 'productos')}.` })) };
    },
  },
  {
    id: 'devolucion', grupo: 'cliente', patron: /devol\w+|devuel\w+|notas? de credito|\bnc\b/,
    responder: (c) => {
      const suyas = c.ventas.filter((l) => l.tipoDoc === 'NC');
      const claves = new Set(c.compra.ventas.map((l) => claveDeDocumento(l)));
      const fuera = c.datos.periodos.filter((p) => p.id !== c.periodo.id).flatMap((p) => p.lineas.filter((l) => l.tipoDoc === 'NC' && l.refNumero && claves.has(claveDeDocumento({ ...l, tipoDoc: l.refTipoDoc, serie: l.refSerie, numero: l.refNumero }))));
      if (!suyas.length && !fuera.length) return { titulo: 'Sin devoluciones', texto: 'Ninguna nota de crédito cargada corresponde a esta compra.' };
      return { titulo: plural(suyas.length + fuera.length, 'producto devuelto', 'productos devueltos'), filas: [
        ...porProducto(suyas, (l) => l.total, (l) => oracion(`${documento(l)}.`, explicarMotivo('NOTA_DE_CREDITO', l, contextoDelMotivo(c, l)))),
        ...fuera.map((l) => fila(l, l.total, `${documento(l)}, del ${fecha(l.fecha)}. Resta en ese otro periodo.`))] };
    },
  },
  {
    id: 'otros-vendedores', grupo: 'cliente', patron: /otr[oa]s? vendedor\w*.*\b(boleta|factura|documento|venta|compra|tambien)\b|(vendi|hizo|hicieron).* otr[oa] vendedor\w*|compartid\w+|(dos|varios) vendedores|\bcompart\w+/, excepto: /precio|cuanto/,
    responder: ({ calculo, compra }) => {
      const ajenas = deOtrosVendedores(calculo.lineas, compra);
      if (!ajenas.length) return { titulo: 'Un solo vendedor', texto: `Todos los productos de ${compra.documentos.length === 1 ? 'el documento' : 'los documentos'} son de ${nombrePropio(compra.primera.nombreVendedor)}.`.replace('de el ', 'del ') };
      return { titulo: `${plural(ajenas.length, 'producto', 'productos')} de otro vendedor en el documento`, filas: porProducto(ajenas, (l) => l.total, (l) => `De ${nombrePropio(l.nombreVendedor)}. No suma en esta compra.`), nota: quedan(ajenas) };
    },
  },
  {
    id: 'paquete', grupo: 'cliente', patron: /paquetes?|\bcombos?\b|\bkits?\b|\bjuegos?\b/,
    responder: (c) => {
      const suyas = c.ventas.filter((l) => l.paquete);
      if (!suyas.length) return { titulo: 'Sin paquetes', texto: 'Ningún producto de la compra figura en un paquete de la lista de precios.' };
      return { titulo: plural(suyas.length, 'producto de un paquete', 'productos de un paquete'), filas: porProducto(suyas, (l) => l.comision, (l) => (l.observaciones.includes('PAQUETE_INCOMPLETO') || l.paquete.faltan ? explicarMotivo('PAQUETE_INCOMPLETO', l, contextoDelMotivo(c, l)) : `Está completo, con ${enLista(l.paquete.otras ?? [])}. ${l.paquete.lleva ? 'La comisión del paquete va en este producto.' : 'La comisión del paquete va en otro producto.'}`)), nota: 'El monto es la comisión. Un paquete completo paga una sola.' };
    },
  },
  {
    id: 'sobra', grupo: 'resultado', patron: /\bsobr(a|an|o|ante|antes|aron)\b|\b(la diferencia|el resto) a favor\b/,
    responder: ({ compra }) => ({
      titulo: compra.resultado > 0 ? `Sobran ${soles(compra.resultado)}` : 'No sobra sobreprecio', dibujo: { tipo: 'comparacion' },
      texto: compra.resultado > 0 ? 'Quedan para la empresa y no se suman al pago del vendedor. Pueden cubrir un obsequio de esta compra. No cubren otra compra, salvo que se unan.' : compra.falta ? `Faltan ${soles(compra.falta)} por compensar.` : compra.sinCubrir ? 'Lo que faltaba lo asume la empresa.' : 'Lo vendido por encima y por debajo del precio real da cero.',
    }),
  },
  {
    id: 'estado', grupo: 'resultado', patron: /\b(esta|estan|va|quedo) (todo )?(bien|correct\w+|conforme|list[oa]|mal|ok)\b|\b(puedo|se puede|debo|debe) (ya )?(aprob\w+|acept\w+|cerr\w+|dar\w* por)|\b(hay|tiene|ves?) (algo |algun\w* |de |cosas? )+(rar\w+|mal|error\w*|problem\w+|extrañ\w+|extran\w+)|\b(es|son) correct\w+|\ben que estado|\bestado de/, excepto: /precio|comision/,
    responder: (c) => {
      const { compra, linea, calculo } = c;
      const faltan = compra.ventas.filter(faltaRevisar);
      const sin = sinPrecio(compra);
      const minimo = compra.ventas.filter(bajoElMinimo);
      const conMotivo = faltan.filter((l) => l.observaciones.some((o) => TEXTO_OBS[o]));
      const n = compra.ventas.length;
      const filas = [
        punto('revision', 'Revisión', !faltan.length, faltan.length ? `${faltan.length === n ? (n === 1 ? 'El producto está' : 'Todos los productos están') : `${faltan.length} de ${n} ${faltan.length === 1 ? 'está' : 'están'}`} por revisar.` : 'Todos los productos están revisados.'),
        punto('observaciones', 'Observaciones', !conMotivo.length, conMotivo.length ? `${enLista([...new Set(conMotivo.flatMap((l) => l.observaciones.filter((o) => TEXTO_OBS[o]).map((o) => TEXTO_OBS[o].nombre)))])}.` : 'Ninguna por resolver.'),
        punto('precio', 'Precio real', !sin.length, sin.length ? `Falta el de ${enLista(sin.map((l) => l.descripcion))}.` : 'Ningún producto vendido tiene el precio real pendiente.'),
        punto('compensacion', 'Compensación', !compra.falta, compra.falta ? `Faltan ${soles(compra.falta)}, que se descuentan a ${primerNombre(linea)}.` : compra.asumido ? `La empresa asume ${soles(compra.asumido)}.` : compra.enContra ? 'La compra se compensa.' : 'Nada se vendió bajo el precio real.'),
        ...(minimo.length ? [punto('minimo', 'Precio mínimo', !minimo.some(faltaRevisar), `${plural(minimo.length, 'producto se vendió', 'productos se vendieron')} por debajo y requiere aprobación de gerencia.`)] : []),
      ];
      const malos = filas.filter((f) => f.negativo).length;
      const liq = liquidacionDe(calculo, linea);
      return { titulo: malos ? plural(malos, 'punto por resolver', 'puntos por resolver') : 'Sin puntos por resolver', filas, nota: liq?.porRevisar && !malos ? `A ${primerNombre(linea)} le quedan ${plural(liq.porRevisar, 'venta', 'ventas')} con observaciones en el periodo.` : undefined };
    },
  },
  {
    id: 'mayor', grupo: 'resultado', patron: /\b(cual|cuales|que productos?|quien)\b( \w+){0,5} (mas|menos|mayor|menor|peor|mejor)\b|^ el (mas|menos|peor|mejor) |\bmas vendido\b|hace perder/, excepto: /cliente|compras?\b|llevo|debajo|publico|\bcost(o|ó) mas cantidad/,
    responder: ({ compra, t }) => {
      const suyas = compra.ventas.filter(vendida);
      const [nombre, de, ascendente] = /comisi/.test(t) ? ['comisión', (l) => l.comision, /menos|menor/.test(t)]
        : /\bcar[oa]\b|(mayor|menor) precio\b|precio mas/.test(t) ? ['precio de venta', (l) => l.precioVenta, /menos|menor/.test(t)]
          : /cantidad|metros|unidades|vendido/.test(t) ? ['cantidad', (l) => l.cantidad, /menos|menor/.test(t)]
            : ['sobreprecio', (l) => l.sobreprecio ?? 0, /pierd|perd|rest|baj|contra|peor|menor|menos|barat/.test(t)];
      const orden = [...suyas].sort((a, b) => (ascendente ? de(a) - de(b) : de(b) - de(a)));
      if (!orden.length) return { titulo: 'Sin productos vendidos', texto: 'La compra solo tiene devoluciones o productos excluidos.' };
      const filas = porProducto(orden, (l) => (nombre === 'cantidad' ? cantidad(l.cantidad, l.unidad) : de(l)), (l) => (nombre === 'sobreprecio' ? resumenDeVenta(l, compra) : `${cantidad(l.cantidad, l.unidad)} a ${soles(l.precioVenta)} ${porUnidad(l)}.`));
      return { titulo: `${ascendente ? 'Menor' : 'Mayor'} ${nombre}: ${orden[0].descripcion}`, filas: nombre === 'sobreprecio' ? enBalance(filas.map((f, i) => ({ ...f, monto: de(orden[i]) }))) : filas, nota: quedan(orden) };
    },
  },
];

const PRECIOS = [
  {
    id: 'precio-venta', grupo: 'precio', patron: /\b(a (cuanto|como|que precio)) (se |lo |la |le )*(vend(io|ieron)|dio|dej(o|aron)|cobr(o|aron))\b|\bcuanto (se |le )?cobr(o|aron) por (el|la|los|las|cada) \w+|precio de (la )?venta|\bcuanto (cuesta|costo|vale|valio)\b|precio por (unidad|metro|m2|pieza)|precio unitario/, excepto: /\botr[oa]s?\b|antes|normal|siempre|deb(io|ia|e|en)\b/,
    responder: ({ ventas }) => ({
      titulo: ventas.length === 1 ? 'Precio de venta del producto' : 'Precio de venta de cada producto',
      filas: conDibujo(porProducto(ventas, (l) => l.precioVenta, (l) => oracion(`Es el precio ${porUnidad(l)}. Fueron ${cantidad(l.cantidad, l.unidad).replace(/\.$/, '')} por ${soles(l.total)}.`, l.precioReal !== null && l.precioVenta > 0 && `El precio real es ${soles(l.precioReal)}.`)), ventas, enPrecioReal), nota: quedan(ventas),
    }),
  },
];

const SOBREPRECIO = {
  id: 'sobreprecio', grupo: 'precio', patron: /sobre ?precio|diferencia (de|en el|entre los?) precios?/, excepto: /cubr\w+|compens\w+|a favor|\bhay\b|tuvo|\bpor encima\b/,
  responder: ({ ventas, compra, producto }) => {
    const suyas = ventas.filter((l) => cuenta(l));
    const filas = porProducto(suyas, (l) => (l.precioReal === null ? 'Sin comparar' : l.sobreprecio), (l) => (l.precioReal === null ? paso(l, 'sobreprecio')?.texto ?? 'Falta el precio real.'
      : `${soles(l.precioVenta)} de venta menos ${soles(l.precioReal)} de precio real son ${soles(l.precioVenta - l.precioReal)} ${porUnidad(l)}, por ${cantidad(l.cantidad, l.unidad)}`.replace(/\.?$/, '.')));
    return { titulo: producto ? 'Cálculo del sobreprecio' : `Sobreprecio de la compra: ${soles(compra.resultado)}`, filas: enBalance(filas.map((f, i) => ({ ...f, monto: suyas[i].sobreprecio ?? 0 }))), nota: quedan(suyas) };
  },
};

/**
 * El orden importa: responde el primero que calza, salvo «porque», que vale si no hay otro.
 * responder({ calculo, periodo, datos, compra, linea, ventas, producto }) → { titulo, texto, filas, nota, cifras, compras, ... }
 *   ventas    los productos por los que se pregunta: uno, o todos los de la compra
 *   producto  true si se preguntó por uno solo
 * «dibujo» acompaña a la respuesta o a una fila cuando hay montos que comparar. Una fecha o una decisión anterior no llevan.
 */
export const TEMAS = [
  ...PRIMEROS,
  ...PRECIOS,
  {
    id: 'otros-precios', grupo: 'precio', patron: /\botr[oa]s? (precios?|ventas?|vendedor\w*|clientes?)\b|\b(a como|a cuanto|a que precio) (se |lo |la )?(vend|suel|est)\w+|normalmente|\bsuele\w*|\bpromedio|mas barat\w+ (a|en) otr\w+|\bsiempre (se |lo |la )*(vend|cobr|cuest)\w+|precio.*\bnormal\b|\bnormal\b.*precio|primera vez que (se |lo )?vend\w+|\botr[oa]s? .*\b(a (cuanto|como)|precios?|mas (car|barat)\w+)\b/,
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
    id: 'otras-compras', grupo: 'cliente', patron: /\botr[oa]s? (compras?|dias?|boletas?|facturas?|ventas? (del?|al) cliente)\b|\bmas compras\b|compr\w+ (mas|antes|despues|otro)|\bcon (cual|que otra)( compra)? (se )?(puede )?(un|junt|compens)\w+|\bcon que (compra |boleta )?(se )?(puede )?(un|junt)\w+|\b(unir|juntar|uno|junto) (con|la|esta|a)\b|\b(unir|juntar)|\bmas (compro|compras?|llevo|vino)\b|(cuant[ao]s? veces|cada cuanto|ha comprado|(volvio|regreso|vino) a comprar|habia comprado|compra seguido|cliente (frecuente|nuevo|habitual|conocido))/,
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
    id: 'decidido', grupo: 'decision', patron: /\b(antes|anterior(es|mente)?|otras veces|la vez pasada|siempre|decisiones|parecid\w+|(casos?|situacion) (igual|similar)\w*)\b/,
    responder: ({ datos, periodo, linea }) => (casosParecidos(datos, periodo, linea)
      ? { titulo: `Decisiones anteriores sobre ${linea.descripcion}`, antecedentes: linea }
      : { titulo: 'Sin decisiones anteriores', texto: `No hay casos parecidos de ${linea.descripcion} que ya se hayan decidido.` }),
  },
  {
    id: 'pendiente', grupo: 'decision', patron: /\b(que|cual\w*|cuant\w*)( \w+)? falta\w*( (por|de|para))?( revis\w+| resolv\w+| decid\w+)?\b|pendientes?|por resolver|\bfalta algo\b|\bque (tengo que hacer|hay que hacer|hago|debo|conviene|recomiend\w+|me sugier\w+)|recom[ie]+nd\w+|\bsug[ie]+r\w+|\bya (la |lo |se )*revis\w+|\b(sin|no) (se )?revis\w+|revisad\w+|\bya (la |lo )?acept\w+|\b(la|lo) dejo asi\b|observa\w+|\bpor ?que (la |lo |me )?(tengo que |debo |pide |hay que )?revis\w+|amarill\w+/, excepto: /compens|precio real|cuota|nivel/,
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
    id: 'obsequio', grupo: 'cliente', patron: /regal\w+|obsequi\w+|gratis|\bprovis\b|precio cero|\b(a|en|es) cero\b|sin cobrar/, excepto: /comisi|compens/,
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
    id: 'boletas', grupo: 'cliente', patron: /boletas?|facturas?|documentos?|notas? de credito|devol\w+|devuel\w+/,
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
    id: 'comision', grupo: 'pago', patron: /comisi\w+|\bcuota\b|\bnivel\b/,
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
    id: 'compensa', grupo: 'resultado', patron: /compens\w+|cubr\w+|\btap(a|an|ar)\b|(paga|asume|pone) la (diferencia|perdida)|\b(quit|rest|descuent)(o|a|an|aron|amos)\b.*\b(pago|sueldo|comision)\b|\bsobra\w*|falta\w*|descuent\w*|descont\w+|alcanz\w+/, excepto: /precios? real/,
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
    id: 'bajo', grupo: 'resultado', patron: /debajo|\ben rojo\b|\bmenos\b|\bbajo\b|barat\w+|en contra|negativ\w+|perd\w+/,
    responder: ({ ventas, compra }) => {
      const suyas = ventas.filter((l) => vendida(l) && l.sobreprecio < 0);
      return suyas.length ? { titulo: plural(suyas.length, 'producto bajo el precio real', 'productos bajo el precio real'), filas: conDibujo(porProducto(suyas, (l) => l.sobreprecio, (l) => resumenDeVenta(l, compra)), suyas, enPrecioReal), nota: quedan(suyas) }
        : { titulo: 'Ninguno bajo el precio real', texto: compra.sinComparar.some((l) => l.precioVenta > 0) ? 'Falta el precio real de algún producto, y de ese no se puede saber.' : 'Todo se vendió al precio real o por encima.' };
    },
  },
  SOBREPRECIO,
  {
    id: 'encima', grupo: 'resultado', patron: /encima|\bmas car\w+|a favor|sobreprecio/,
    responder: ({ ventas, compra }) => {
      const suyas = ventas.filter((l) => vendida(l) && l.sobreprecio > 0);
      return suyas.length ? { titulo: plural(suyas.length, 'producto sobre el precio real', 'productos sobre el precio real'), filas: conDibujo(porProducto(suyas, (l) => l.sobreprecio, (l) => resumenDeVenta(l, compra)), suyas, enPrecioReal), nota: quedan(suyas) }
        : { titulo: 'Ninguno sobre el precio real', texto: 'Ningún producto de la compra deja sobreprecio a favor.' };
    },
  },
  {
    id: 'precio-real', grupo: 'precio', patron: /precios? real(es)?|\breal\b|\blista\b|precio (minimo|publico|de tienda)|\bp[123]\b|de donde sale|precio.*\b(bien|correcto|mal|equivocado)\b|con que (precio )?(se )?compar\w+|\bdeb\w+ (ser|estar) .*precio|\bpod(ia|ian) (bajar|vend\w+)|deb(io|ia|e|en|ian|ieron|eria|erian) (de )?(ser (el precio|vend\w+)|ser |haber |haberse )?(vend|cobr)\w+/,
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
    id: 'pago', grupo: 'pago', patron: /\b(gan|cobr|recib|pag)(a|an|ar|ara|e|en|o|ir|ira|io)\b(?! con)|le toca|le queda|le deja|\bse lleva\b|\b(le|se le) (doy|damos|pago|deposit\w+)\b/, excepto: /como (se )?pag|con que (se )?pag|efectivo|transferencia|\byape\b|forma de pago|cliente|contado/,
    responder: ({ linea, producto, ventas, compra }) => (producto && compra.ventas.length > 1
      ? { titulo: `Comisión de ${ventas[0].descripcion}`, filas: porProducto(ventas, (l) => l.comision, (l) => paso(l, 'comision-unidad').texto) }
      : { titulo: null, pago: true, texto: vendida(linea) && !compra.comision ? paso(linea, 'comision-unidad').texto : undefined }),
  },
  {
    id: 'datos', grupo: 'cliente', patron: /como (se )?pag\w+|\bcon que (se )?pag\w+|efectivo|transferencia|\byape\b|\bdatos\b|forma de pago|tarjeta|contado|credito|recargo|punto de venta|tienda|local|\bcuando\b|\bfecha\b|\bdia\b|\bquien\b|vendedor\w*|\bcliente\b|\bmarca\b|\bcodigo\b|\bdni\b|\bruc\b|\bfamilia\b|\blinea\b|\bempresa\b/, excepto: /cuant[oa]s? (pag|gast|compr|vend|llev)\w*|total/,
    responder: ({ linea: l, compra }) => ({
      titulo: 'Datos de la compra',
      cifras: [['Cliente', nombrePropio(l.cliente) || 'Sin nombre'], ['Código del cliente en SIEERP', l.codigoCliente], ['Vendedor', nombrePropio(l.nombreVendedor) || l.codigoVendedor], ['Fecha', fecha(compra.fecha)], ['Forma de pago', l.formaPago?.trim()], ['Punto de venta', l.puntoVenta && nombrePropio(l.puntoVenta)], ['Marca del producto', l.marca], ['Código del producto', l.codigoProducto]].filter(([, v]) => v),
      texto: l.recargo > 0 ? `Por la forma de pago, los precios de la lista suben ${pct(l.recargo)}.` : undefined,
    }),
  },
  {
    id: 'total', grupo: 'cliente', patron: /\bcuant[oa]s?\b|\btotal\b|cantidad|\bque (se )?(compr|llev|vend)\w+|productos?|\b(pag|gast)(o|aron|ado)\b/,
    responder: ({ ventas, compra, producto }) => ({
      titulo: producto ? ventas[0].descripcion : `${plural(compra.ventas.length, 'producto', 'productos')} por ${soles(compra.total)}`,
      filas: conDibujo(porProducto(ventas, (l) => l.total, (l) => `${cantidad(l.cantidad, l.unidad)} a ${soles(l.precioVenta)} ${porUnidad(l)}.`), ventas,
        (l) => (ventas.length > 1 && l.total > 0 ? { tipo: 'monto', parte: l.total / Math.max(...ventas.map((v) => v.total)) } : null)), nota: quedan(ventas),
    }),
  },
  {
    id: 'porque', grupo: 'resultado', patron: /por ?que|motivo|razon|explic\w+|resum\w+|que (paso|ha pasado|pasa)|como qued\w+|no (se )?entiend\w+|entender|detalle/,
    responder: ({ ventas, compra, producto }) => ({
      titulo: producto ? 'Qué pasó con el producto' : null, veredicto: !producto, dibujo: producto ? null : { tipo: 'comparacion' },
      filas: conDibujo(porProducto(ventas, (l) => (!cuenta(l) ? 'No cuenta' : l.precioReal === null ? 'Sin comparar' : l.sobreprecio), (l) => resumenDeVenta(l, compra)), ventas, enPrecioReal),
      nota: quedan(ventas), pago: !producto,
    }),
  },
];
