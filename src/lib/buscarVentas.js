// Responde preguntas sobre las ventas del periodo, escritas con las palabras de la persona. Son reglas fijas, sin IA ni
// conexión: reconoce situaciones, fechas, documentos, montos y nombres, filtra las ventas con todo eso y dice qué
// entendió. Para que entienda una situación nueva, se agrega una entrada a SITUACIONES.

import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { compraDe, porCompra, resumirCompra } from '../domain/compras.js';
import { enConsulta } from '../domain/consultas.js';
import { sumar } from '../domain/dinero.js';
import { sinCeros, TIPOS_DOC } from '../domain/sieerp.js';
import { casiIguales, entender, sinTildes } from './buscarGuia.js';
import { fecha, nombrePropio, soles } from './formato.js';

const cuenta = (l) => l.estado !== ESTADO_LINEA.EXCLUIDA;
const observada = (codigo) => (l) => l.observaciones.includes(codigo);

/** Situaciones que se pueden pedir. «venta» filtra ventas y «compra», compras enteras. El orden importa: gana la primera que calza. */
const SITUACIONES = [
  { nombre: 'Bajo el precio mínimo', patron: /(bajo|debajo|menos|menor)( de| del| que)?( el)? (precio )?minimo/, venta: observada('BAJO_PRECIO_MINIMO') },
  { nombre: 'Con sobreprecio sin compensar', patron: /(sin|no se|no|falta\w*)( por)? compensa\w*|no alcanza\w*|(se |le |les |me )?(descuent|descont)\w+/, compra: (c) => c.falta > 0 },
  { nombre: 'Compensada por la compra', patron: /compensa\w*/, compra: (c) => c.enContra > 0 && !c.falta },
  { nombre: 'Sin precio real', patron: /(sin|falta\w*|no tiene\w*)( el| los)? precios?( real(es)?)?/, venta: (l) => l.precioReal === null && l.precioVenta > 0 && l.tipoDoc !== 'NC' && cuenta(l) },
  { nombre: 'Sin comisión', patron: /(sin|falta\w*|no tiene\w*|no paga\w*)( la| las)? comisi\w+/, venta: (l) => !l.comision && cuenta(l) },
  { nombre: 'Bajo el precio real', patron: /(por )?debajo( del?)?( el)?( precio)?( real)?|bajo( el)? precio( real)?|(a )?menos( del?| que)?( el)? precio( real)?|menor(es)?( al?| que)?( el)? precio( real)?|mas barat\w+|en contra|negativ\w+|por menos/, venta: (l) => l.sobreprecio < 0 && cuenta(l) },
  { nombre: 'Sobre el precio real', patron: /(por )?encima( del?)?( el)?( precio)?( real)?|a favor|mas car\w+|por mas\b|sobra\w*/, venta: (l) => l.sobreprecio > 0 && cuenta(l) },
  { nombre: 'A precio cero', patron: /(a )?(precio )?cero|gratis|regal\w+|obsequi\w+/, venta: (l) => l.tipoDoc !== 'NC' && (l.precioVenta === 0 || observada('PRECIO_CERO')(l)) },
  { nombre: 'Provis', patron: /\bprovis\b|\bpr\b/, venta: (l) => Boolean(l.provis) },
  { nombre: 'En paquete', patron: /paquetes?|combos?/, venta: (l) => Boolean(l.paquete) },
  { nombre: 'Nota de crédito', patron: /notas? de credito|\bnc\b|devol\w+|devuel\w+/, venta: (l) => l.tipoDoc === 'NC' },
  { nombre: 'En consulta', patron: /(en )?consultas?\b/, venta: enConsulta },
  { nombre: 'Excluida', patron: /exclui\w+/, venta: (l) => !cuenta(l) },
  { nombre: 'Corregida', patron: /corregi\w+/, venta: (l) => l.estado === ESTADO_LINEA.CORREGIDA },
  { nombre: 'Por revisar', patron: /(por|sin|falta\w*|no he|me falta\w*)( por)? revis\w+|pendientes?/, venta: faltaRevisar },
  { nombre: 'Revisada', patron: /revisad[oa]s?/, venta: (l) => !faltaRevisar(l) && cuenta(l) },
  { nombre: 'En varios documentos', patron: /(varias|varios|dos|tres|mas de una?|muchas|muchos|mas) (boletas?|facturas?|documentos?)/, compra: (c) => c.documentos.length > 1 },
  { nombre: 'Con observación', patron: /observacion(es)?|observad[oa]s?/, venta: (l) => l.estado === ESTADO_LINEA.POR_REVISAR },
];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'se(?:t|p)', 'oct', 'nov', 'dic'];
const FECHAS = [
  [new RegExp(`\\b(\\d{1,2}) ?(?:de )?(${MESES.join('|')})[a-z]*\\b`), (m) => [Number(m[1]), MESES.findIndex((x) => new RegExp(`^${x}`).test(m[2])) + 1]],
  [/\b(\d{1,2})[/](\d{1,2})(?:[/]\d{2,4})?\b/, (m) => [Number(m[1]), Number(m[2])]],
  [/\b(?:el|del|dia) (?:dia )?(\d{1,2})\b/, (m) => [Number(m[1]), null]],
];

/** Lo que se quiere saber de esas ventas. */
const INTENCIONES = {
  porque: /\bpor ?que\b|\bmotivos?\b|\brazon\b|\bexplica\w*/,
  quien: /\bquien(es)?\b|\b(que|cada|por|cual) vendedor(es)?\b/,
  pago: /\b(gan|cobr|recib|pag)(a|an|o|aron|ar|ara|e|en|io|ieron|ir|ira)\b|\ble toca\b/,
  precio: /\bprecios?( real(es)?| de venta)?\b|\ba (como|cuanto)\b/,
  primero: /\bprimer[oa]?s?\b/,
  ultimo: /\bultim[oa]s?\b/,
  mayor: /\b(mayor(es)?|mejor(es)?|mas (alt|grande)\w*)\b/,
  menor: /\b(menor(es)?|peor(es)?|mas baj\w+)\b/,
  tarea: /^ *(como (se |puedo |hago |le |lo |la )?\w+(r|go|o)\b|donde |puedo |quiero |se puede )/,
};

/** Palabras que acompañan la pregunta y no dicen qué ventas son. */
const VACIAS = new Set(`a al algo algun alguna algunos algunas asi aqui cada con como cual cuales cuando cuanta cuantas cuanto cuantos dame de del desde dia donde dos e el ella ellas ellos en entre es esa ese eso
  esta este esto estan estos estas fue fueron ha han hay hasta hizo la las le les lo los mas me mes mi mis mismo misma muestrame mostrar muestra muy necesito no o otra otras otro otros para pero periodo por porque puedo que queda quedan quedo quiero
  saber salio sale se ser si sin sobre son su sus tan tiene tienen toda todas todo todos total totales tuvo un una unas unos ver y ya falta faltan suma sumas monto montos dice da dan
  busca buscar encuentra lista listado ventas venta vende vendio vendieron vendido vendida vendidos vendidas compra compras compro compraron llevo llevaron cliente clientes vendedor vendedora vendedores producto productos
  boleta boletas factura facturas documento documentos precio precios real reales comision comisiones sobreprecio sobreprecios soles codigo numero nro revisar cosa cosas tal vez favor gracias hola`.split(/\s+/));

const palabrasDe = (t) => sinTildes(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** En singular, para que «porcelanatos» encuentre «porcelanato». */
const base = (p) => (p.length > 4 ? p.replace(/s$/, '') : p);

const CAMPOS = [
  ['vendedor', 'Vendedor', (l) => [l.nombreVendedor]],
  ['cliente', 'Cliente', (l) => [l.cliente]],
  ['producto', 'Producto', (l) => [l.descripcion, l.marca, l.linea, l.codigoProducto]],
  ['documento', 'Documento', (l) => [l.serie, sinCeros(String(l.numero ?? ''))]],
];
const NOMBRE_CAMPO = new Map(CAMPOS.map(([id, nombre]) => [id, nombre]));

const indices = new WeakMap();
/** Palabras de cada campo y las ventas que las tienen. Se arma una vez por cálculo. */
function indiceDe(lineas) {
  if (!indices.has(lineas)) {
    const campos = new Map(CAMPOS.map(([id]) => [id, new Map()]));
    lineas.forEach((l, i) => CAMPOS.forEach(([id, , valores]) => valores(l).filter(Boolean).forEach((v) => palabrasDe(v).forEach((p) => {
      const m = campos.get(id);
      if (m.has(p)) m.get(p).add(i); else m.set(p, new Set([i]));
    }))));
    indices.set(lineas, { campos, compras: new Map([...porCompra(lineas)].map(([clave, ventas]) => [clave, resumirCompra(clave, ventas)])) });
  }
  return indices.get(lineas);
}

/** Ventas con una palabra que empieza así en ese campo. Una muy corta tiene que coincidir entera. */
function conPalabra(indice, campo, palabra) {
  const p = base(palabra);
  const halladas = new Set(indice.campos.get(campo).get(palabra));
  if (p.length >= 3) for (const [q, ventas] of indice.campos.get(campo)) if (q.startsWith(p)) ventas.forEach((i) => halladas.add(i));
  return halladas;
}
const ambas = (a, b) => new Set([...a].filter((x) => b.has(x)));

/** Reúne las palabras seguidas que nombran lo mismo: «ana torres» es un vendedor y no dos búsquedas. */
function nombrados(palabras, indice) {
  const grupos = [];
  const desconocidas = [];
  const buscar = (ps) => new Map([...indice.campos.keys()].map((c) => [c, ps.map((p) => conPalabra(indice, c, p)).reduce(ambas)]).filter(([, v]) => v.size));
  for (let i = 0; i < palabras.length;) {
    let j = palabras.length;
    let campos = new Map();
    for (; j > i; j -= 1) { campos = buscar(palabras.slice(i, j)); if (campos.size) break; }
    if (j > i) { grupos.push({ palabras: palabras.slice(i, j), campos }); i = j; continue; }
    // Una letra cambiada: se busca la palabra que sí está en las ventas y se dice cuál fue.
    const escrita = palabras[i];
    const parecida = escrita.length >= 5 && [...indice.campos.values()].flatMap((m) => [...m.keys()]).find((q) => casiIguales(base(escrita), q));
    if (parecida) grupos.push({ palabras: [parecida], campos: buscar([parecida]) }); else desconocidas.push(escrita);
    i += 1;
  }
  return { grupos, desconocidas };
}

/** Qué ventas pide el texto y qué quiere saber de ellas. */
function leer(texto, { lineas, linea, indice }) {
  let t = ` ${sinTildes(texto).replace(/[¿?¡!"'()]/g, ' ').replace(/\s+/g, ' ')} `;
  const criterios = [];
  const quitar = (m) => { t = t.replace(m, ' ').replace(/\s+/g, ' '); };
  const original = t;

  const monto = t.match(/s\/\.? ?(\d[\d ]*(?:[.,]\d{1,2})?)/) ?? t.match(/\b(\d+(?:[.,]\d{1,2})?) soles\b/);
  if (monto) {
    const c = Math.round(Number(monto[1].replace(/ /g, '').replace(',', '.')) * 100);
    criterios.push({ nombre: `Monto: ${soles(c)}`, venta: (l) => [l.precioVenta, l.total, l.precioReal, l.sobreprecio, l.comision].some((v) => v !== null && Math.abs(v) === c), compra: (x) => [x.total, x.resultado].some((v) => Math.abs(v) === c), cualquiera: true });
    quitar(monto[0]);
  }
  for (const [patron, partes] of FECHAS) {
    const m = t.match(patron);
    if (!m) continue;
    const [d, mes] = partes(m);
    const es = (l) => { const [, mm, dd] = l.fecha.split('-').map(Number); return dd === d && (mes === null || mm === mes); };
    const ejemplo = lineas.find(es);
    criterios.push({ nombre: `Fecha: ${ejemplo ? fecha(ejemplo.fecha) : m[0].trim().replace(/^(el|del|dia) /, '')}`, venta: es });
    quitar(m[0]);
    break;
  }
  const doc = t.match(/\b([a-z]{1,2}\d{2,3}) ?- ?0*(\d+)\b/);
  if (doc) {
    criterios.push({ nombre: `Documento: ${doc[1].toUpperCase()}-${doc[2]}`, venta: (l) => sinTildes(l.serie) === doc[1] && sinCeros(String(l.numero)) === doc[2] });
    quitar(doc[0]);
  }
  const de = linea && t.match(/\b(?:est[ea]|es[ea]|el mismo|la misma|mism[oa]) (compra|cliente|producto|venta|vendedora?|boleta|factura|documento)\b/);
  if (de) {
    const [nombre, igual] = {
      c: ['Compra abierta', (l) => compraDe(l) === compraDe(linea)],
      cl: [`Cliente: ${nombrePropio(linea.cliente) || 'sin nombre'}`, (l) => l.codigoCliente === linea.codigoCliente && l.cliente === linea.cliente],
      p: [`Producto: ${linea.descripcion}`, (l) => l.codigoProducto === linea.codigoProducto],
      v: [`Vendedor: ${nombrePropio(linea.nombreVendedor)}`, (l) => l.codigoVendedor === linea.codigoVendedor],
      d: [`${TIPOS_DOC[linea.tipoDoc]} ${linea.serie}-${linea.numero}`, (l) => l.tipoDoc === linea.tipoDoc && l.serie === linea.serie && l.numero === linea.numero],
      u: [`Venta de ${linea.descripcion}`, (l) => l.id === linea.id],
    }[{ compra: 'c', cliente: 'cl', producto: 'p', venta: 'u', vendedor: 'v', vendedora: 'v' }[de[1]] ?? 'd'];
    if (/\botr[oa]s?\b/.test(t) && !['compra', 'venta'].includes(de[1])) criterios.push({ nombre: 'Sin la compra abierta', venta: (l) => compraDe(l) !== compraDe(linea) });
    criterios.push({ nombre, venta: igual, abierta: de[1] === 'compra', deVendedor: de[1].startsWith('vendedor') });
    quitar(de[0]);
  }
  for (const s of SITUACIONES) {
    const m = t.match(new RegExp(`(?<![a-z0-9])(?:${s.patron.source})`));
    if (m && m[0].trim()) { criterios.push({ ...s, situacion: true }); quitar(m[0]); }
  }
  const pide = Object.fromEntries(Object.entries(INTENCIONES).map(([k, r]) => [k, r.test(k === 'tarea' ? original : t)]));
  Object.entries(INTENCIONES).forEach(([k, r]) => { if (k !== 'tarea') quitar(r); });

  const { grupos, desconocidas } = nombrados(palabrasDe(t).filter((p) => !VACIAS.has(p) && p.length > 1), indice);
  grupos.forEach(({ palabras, campos }) => {
    const ids = new Set([...campos.values()].flatMap((v) => [...v]));
    const [unico] = campos.size === 1 ? campos.keys() : [null];
    // Si solo puede ser una persona, se muestra su nombre completo.
    const nombres = unico && unico !== 'documento' && unico !== 'producto' ? new Set([...ids].map((i) => nombrePropio(unico === 'vendedor' ? lineas[i].nombreVendedor : lineas[i].cliente))) : new Set();
    const titulo = [...campos.keys()].map((c, i) => (i ? NOMBRE_CAMPO.get(c).toLowerCase() : NOMBRE_CAMPO.get(c))).join(' o ');
    criterios.push({ nombre: `${titulo}: ${nombres.size === 1 ? [...nombres][0] : palabras.join(' ')}`, indices: ids, deVendedor: unico === 'vendedor' });
  });
  return { criterios, pide, desconocidas };
}

function filtrar(criterios, lineas, indice) {
  const cumple = (l, i) => criterios.every((c) => {
    if (c.indices) return c.indices.has(i);
    const [v, k] = [c.venta?.(l), c.compra?.(indice.compras.get(compraDe(l)))];
    return c.cualquiera ? v || k : v ?? k;
  });
  return lineas.filter(cumple);
}

const RESUMEN = (ventas, compras) => {
  const suyas = ventas.filter(cuenta);
  return { compras: compras.length, ventas: ventas.length, total: sumar(suyas.map((l) => l.total)), sobreprecio: sumar(suyas.map((l) => l.sobreprecio ?? 0)), comision: sumar(suyas.map((l) => l.comision)), falta: sumar(compras.map((c) => c.falta)) };
};

/** Precio más bajo y más alto de cada producto, con su precio real. */
function preciosDe(ventas) {
  const m = new Map();
  ventas.filter((l) => l.tipoDoc !== 'NC' && l.precioVenta > 0 && cuenta(l)).forEach((l) => m.set(l.codigoProducto, [...(m.get(l.codigoProducto) ?? []), l]));
  return [...m.values()].sort((a, b) => b.length - a.length).map((suyas) => {
    const precios = suyas.map((l) => l.precioVenta).sort((a, b) => a - b);
    return { codigo: suyas[0].codigoProducto, descripcion: suyas[0].descripcion, unidad: suyas[0].unidad, ventas: suyas.length, minimo: precios[0], maximo: precios.at(-1), reales: [...new Set(suyas.map((l) => l.precioReal).filter((v) => v !== null))].sort((a, b) => a - b) };
  });
}

/**
 * @param linea venta abierta, o null: «este cliente» y «por qué» se refieren a ella
 * @returns {{ criterios: string[], desconocidas: string[], tipo: 'vacio'|'nada'|'compra'|'precios'|'vendedores'|'pago'|'ventas'|'tarea',
 *   resumen, compras: [{ ...resumen de la compra, halladas: ventas }], productos, vendedores, liquidacion, alternativas: [{ nombre, compras }], tareas }}
 */
export function preguntarVentas(texto, { calculo, linea = null }) {
  if (!sinTildes(texto).trim()) return { tipo: 'vacio', criterios: [], desconocidas: [], compras: [], alternativas: [], tareas: [] };
  const { lineas } = calculo;
  const indice = indiceDe(lineas);
  const { criterios, pide, desconocidas } = leer(texto, { lineas, linea, indice });
  const guia = entender(texto);
  const tareas = guia.tipo === 'nada' || guia.tipo === 'todo' ? [] : guia.tareas;
  const comun = { criterios: criterios.map((c) => c.nombre), desconocidas, compras: [], alternativas: [], tareas: pide.tarea ? tareas : [] };

  // Sin decir de qué venta, «por qué» y «cuánto recibe» preguntan por la compra abierta.
  const deLaAbierta = linea && (pide.porque || pide.pago) && !desconocidas.length && criterios.every((c) => c.situacion || c.abierta);
  if (deLaAbierta) return { ...comun, tipo: 'compra', criterios: ['Compra abierta'], compras: [{ ...indice.compras.get(compraDe(linea)), halladas: [linea] }] };
  if (pide.tarea && tareas.length && (guia.tipo === 'clara' || !criterios.some((c) => !c.situacion))) return { ...comun, tipo: 'tarea' };
  const orden = pide.primero || pide.ultimo || pide.mayor || pide.menor;
  if (!criterios.length && (desconocidas.length || !(orden || pide.quien))) return { ...comun, tipo: tareas.length ? 'tarea' : 'nada', tareas };

  const ventas = filtrar(criterios, lineas, indice);
  if (!ventas.length) {
    const alternativas = criterios.length < 2 ? [] : criterios.map((c) => ({ nombre: criterios.filter((x) => x !== c).map((x) => x.nombre).join(', '), compras: new Set(filtrar(criterios.filter((x) => x !== c), lineas, indice).map(compraDe)).size })).filter((a) => a.compras);
    return { ...comun, tipo: 'nada', alternativas, tareas: comun.tareas };
  }
  const compras = [...porCompra(ventas)].map(([clave, halladas]) => ({ ...indice.compras.get(clave), halladas }));
  const enContra = criterios.some((c) => ['Bajo el precio real', 'Con sobreprecio sin compensar', 'Bajo el precio mínimo'].includes(c.nombre));
  const porFecha = (a, b) => a.fecha.localeCompare(b.fecha);
  compras.sort(pide.ultimo ? (a, b) => porFecha(b, a) : pide.primero ? porFecha : pide.mayor ? (a, b) => b.resultado - a.resultado : pide.menor || enContra ? (a, b) => a.resultado - b.resultado : porFecha);
  const respuesta = { ...comun, compras, resumen: RESUMEN(ventas, compras) };
  if (pide.quien) {
    const m = new Map();
    compras.forEach((c) => m.set(c.primera.codigoVendedor, [...(m.get(c.primera.codigoVendedor) ?? []), c]));
    const vendedores = [...m].map(([codigo, suyas]) => ({ codigo, nombre: nombrePropio(suyas[0].primera.nombreVendedor), ...RESUMEN(suyas.flatMap((c) => c.halladas), suyas) }));
    vendedores.sort((a, b) => (enContra ? b.falta - a.falta || a.sobreprecio - b.sobreprecio : pide.menor ? a.sobreprecio - b.sobreprecio : pide.mayor ? b.sobreprecio - a.sobreprecio : b.compras - a.compras));
    return { ...respuesta, tipo: 'vendedores', vendedores };
  }
  if (pide.pago && criterios.every((c) => c.deVendedor) && new Set(ventas.map((l) => l.codigoVendedor)).size === 1) {
    const liquidacion = calculo.liquidaciones.find((l) => l.codigoVendedor === ventas[0].codigoVendedor);
    if (liquidacion) return { ...respuesta, tipo: 'pago', liquidacion };
  }
  if (pide.precio) { const productos = preciosDe(ventas); if (productos.length) return { ...respuesta, tipo: 'precios', productos }; }
  if (compras.length === 1) return { ...respuesta, tipo: 'compra' };
  return { ...respuesta, tipo: 'ventas' };
}
