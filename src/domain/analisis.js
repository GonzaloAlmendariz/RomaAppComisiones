// Agregados para las visualizaciones. Funciones puras sobre líneas ya calculadas.

import { situacionDeLaCarga } from './avanceCarga.js';
import { pagosPorConfirmar, saldosPorDescontar } from './avisosPago.js';
import { situacionDelCierre } from './cierre.js';
import { ESTADO_LINEA, nivelDeCuota } from './calculo.js';
import { LISTA_OBS } from './observaciones.js';
import { productosDelPeriodo } from './listasPrecios.js';
import { UMBRAL_CERCA } from './cuotas.js';
import { cuotasPendientes, cuotasPorConfirmar } from './cuotasPorConfirmar.js';
import { hoyIso } from './periodo.js';
import { CONCEPTO_PROVIS } from './reglas.js';
import { esProducto } from './sieerp.js';

/** Cuántas líneas hay en cada estado. */
export function conteoPorEstado(lineas) {
  const c = Object.fromEntries(Object.values(ESTADO_LINEA).map((e) => [e, 0]));
  lineas.forEach((l) => { c[l.estado] += 1; });
  return c;
}

/**
 * Avance de la revisión: de las líneas que tuvieron alguna observación,
 * cuántas ya se resolvieron (revisadas, corregidas o excluidas).
 */
export function progresoRevision(lineas) {
  const conObservacion = lineas.filter((l) => l.observaciones.length > 0 || l.estado === ESTADO_LINEA.CORREGIDA || l.estado === ESTADO_LINEA.EXCLUIDA);
  const pendientes = conObservacion.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length;
  const total = conObservacion.length;
  return { total, pendientes, resueltas: total - pendientes, fraccion: total ? (total - pendientes) / total : 1 };
}

/** Líneas por revisar agrupadas por motivo, de mayor a menor. */
export function pendientesPorMotivo(lineas) {
  const c = Object.fromEntries(LISTA_OBS.map((o) => [o, 0]));
  lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).forEach((l) => l.observaciones.forEach((o) => { c[o] += 1; }));
  return LISTA_OBS.map((codigo) => ({ codigo, cantidad: c[codigo] })).filter((x) => x.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad);
}

/** «03 Porcelanato» → «Porcelanato»: SIEERP escribe el número y luego el nombre. */
export function nombreLinea(linea) {
  const nombre = (linea || '').replace(/^\d+\s+/, '').trim();
  return nombre ? nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase() : 'Sin línea';
}

/** Comisión y ventas por línea de producto (Porcelanato, Sanitario...), de mayor a menor comisión. */
export function comisionPorLineaProducto(lineas) {
  const grupos = new Map();
  for (const l of lineas) {
    if (l.estado === ESTADO_LINEA.EXCLUIDA) continue;
    const nombre = nombreLinea(l.linea);
    const g = grupos.get(nombre) ?? { nombre, comision: 0, ventas: 0, lineas: 0 };
    g.comision += l.comision;
    g.ventas += l.total;
    g.lineas += 1;
    grupos.set(nombre, g);
  }
  return [...grupos.values()].sort((a, b) => b.comision - a.comision);
}

/** Suma de liquidaciones por concepto, para la cascada del periodo completo. */
export function liquidacionAgregada(liquidaciones) {
  if (!liquidaciones.length) return [];
  return liquidaciones[0].filas.map((f, i) => ({
    ...f,
    monto: liquidaciones.reduce((acc, l) => acc + l.filas[i].monto, 0),
  }));
}

/**
 * Tramos de una cascada: cada concepto como un segmento que parte de lo acumulado.
 * Los subtotales y el total son barras completas desde cero.
 */
export function tramosCascada(filas) {
  let acumulado = 0;
  return filas.map((f) => {
    if (f.tipo === 'subtotal' || f.tipo === 'total') return { ...f, desde: 0, hasta: acumulado, completo: true };
    const desde = acumulado;
    acumulado += f.monto;
    return { ...f, desde, hasta: acumulado, completo: false };
  });
}

/** Lugar de cada barra de la cascada, en fracciones del ancho. Con saldos negativos, el cero queda dentro del gráfico. */
export function escalaCascada(tramos) {
  const puntos = [0, ...tramos.flatMap((t) => [t.desde, t.hasta])];
  const [min, max] = [Math.min(...puntos), Math.max(...puntos)];
  const ancho = max - min || 1;
  return {
    cero: (0 - min) / ancho,
    barras: tramos.map((t) => ({ inicio: (Math.min(t.desde, t.hasta) - min) / ancho, largo: Math.abs(t.hasta - t.desde) / ancho })),
  };
}

export function iniciales(nombre = '') {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** Deja los primeros n grupos y suma el resto en «Otras líneas». */
export function principalesYResto(grupos, n) {
  if (grupos.length <= n) return grupos;
  const resto = grupos.slice(n - 1);
  return [...grupos.slice(0, n - 1), {
    nombre: 'Otras líneas de producto',
    comision: resto.reduce((a, g) => a + g.comision, 0),
    ventas: resto.reduce((a, g) => a + g.ventas, 0),
    lineas: resto.reduce((a, g) => a + g.lineas, 0),
    agrupa: resto.length,
  }];
}

/** Ventas (céntimos) por día del periodo, incluidos los días sin ventas. */
export function ventasPorDia(lineas, periodo) {
  const dias = [];
  const d = new Date(`${periodo.desde}T12:00:00Z`);
  const fin = new Date(`${periodo.hasta}T12:00:00Z`);
  const porFecha = new Map();
  for (const l of lineas) {
    if (l.estado === ESTADO_LINEA.EXCLUIDA) continue;
    porFecha.set(l.fecha, (porFecha.get(l.fecha) ?? 0) + l.total);
  }
  let acumulado = 0;
  while (d <= fin) {
    const fecha = d.toISOString().slice(0, 10);
    const ventas = porFecha.get(fecha) ?? 0;
    acumulado += ventas;
    dias.push({ fecha, ventas, acumulado });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}

/**
 * Lista de pendientes del periodo, en el orden en que conviene resolverlos. Primero los datos que faltan
 * (un precio, una comisión, un vendedor), porque completar uno resuelve varias ventas a la vez, y entre
 * ellos el que afecta a más ventas. Después, las ventas que hay que mirar una por una.
 * Cada tarea dice qué falta, cuántos casos, cuántas ventas por revisar dependen de ella y a qué módulo ir.
 * Las que están al día vienen con cantidad 0. Un periodo cerrado no tiene pendientes: ya no se modifica.
 * Si falta el precio de la mayoría de los productos vendidos, una sola tarea pide la lista de precios.
 * luego: true marca lo que todavía no conviene hacer, porque faltan ventas por cargar. Se puede hacer igual.
 */
export function tareasPendientes({ datos, periodo, calculo, hoy = hoyIso() }) {
  const cerrado = periodo.estado === 'cerrado';
  const porRevisar = cerrado ? [] : calculo.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR);
  const con = (obs) => porRevisar.filter((l) => l.observaciones.includes(obs));
  const distintos = (lineas, campo) => new Set(lineas.map((l) => l[campo])).size;
  const productosVendidos = new Set(calculo.lineas.map((l) => l.codigoProducto));
  const vendidos = cerrado ? [] : productosDelPeriodo(datos, periodo).filter((p) => productosVendidos.has(p.codigo));
  const sinPrecio = vendidos.filter((p) => p.precioBase === null || p.precioBase === undefined).length;
  const sinComision = vendidos.filter((p) => !p.sinComision && p.comision1 === null && p.comision2 === null).length;
  const [vendedorDesconocido, productoDesconocido] = [con('VENDEDOR_DESCONOCIDO'), con('PRODUCTO_DESCONOCIDO')];

  const sinCuota = cuotasPendientes(periodo, calculo).length;
  const cuotas = cuotasPorConfirmar(datos, periodo);
  const carga = cerrado || !calculo.lineas.length ? null : situacionDeLaCarga(datos, periodo, hoy);
  const faltaLista = distintos(productoDesconocido, 'codigoProducto') + sinPrecio;
  const pedirLista = faltaLista >= MINIMO_PARA_LISTA && faltaLista > productosVendidos.size / 2;

  const deProductos = pedirLista ? [
    { id: 'lista-precios', modulo: 'productos', cantidad: faltaLista, ventas: porRevisar.filter((l) => l.observaciones.some((o) => SIN_LISTA.includes(o))).length },
  ] : [    { id: 'productos-desconocidos', modulo: 'productos', cantidad: distintos(productoDesconocido, 'codigoProducto'), ventas: productoDesconocido.length },
    { id: 'productos-sin-precio', modulo: 'productos', cantidad: sinPrecio, ventas: con('SIN_PRECIO_REAL').length },
    { id: 'productos-sin-comision', modulo: 'productos', cantidad: sinComision, ventas: con('SIN_COMISION_CONFIGURADA').length },
  ];
  const datosQueFaltan = [
    { id: 'vendedores-desconocidos', modulo: 'equipo', cantidad: distintos(vendedorDesconocido, 'codigoVendedor'), ventas: vendedorDesconocido.length },
    ...deProductos,
    // Quien vendió sin cuota el periodo anterior tampoco la tiene en este: se cuenta una sola vez.
    { id: 'cuotas', modulo: 'vendedores', filtro: { vista: 'montos' }, cantidad: sinCuota + cuotas.filter((c) => c.tipo !== 'sin-cuota').length, sinCuota, ventas: 0 },
  ].sort((a, b) => b.ventas - a.ventas);
  return [
    { id: 'carga', modulo: 'carga', cantidad: cerrado || carga?.alDia ? 0 : 1, ventas: 0, ...(carga ? { avance: carga } : {}) },
    ...datosQueFaltan,
    { id: 'revisar', modulo: 'revisar', cantidad: porRevisar.length, ventas: 0, ...(pedirLista ? { trasLaLista: true } : {}) },
    ...tareasDelCierre(datos, periodo, calculo, carga),
  ].sort((a, b) => (b.cantidad > 0) - (a.cantidad > 0));
}

/** Con menos productos sin precio que estos, se completan de uno en uno. */
const MINIMO_PARA_LISTA = 5;
const SIN_LISTA = ['PRODUCTO_DESCONOCIDO', 'SIN_PRECIO_REAL', 'SIN_COMISION_CONFIGURADA'];

/**
 * Lo que falta para cerrar. Las respuestas de los vendedores se pueden registrar apenas termina el periodo, a
 * medida que cada liquidación queda lista. Lo demás aparece cuando ya no quedan ventas por revisar.
 */
function tareasDelCierre(datos, periodo, calculo, carga) {
  const s = situacionDelCierre(periodo, calculo);
  if (periodo.estado === 'cerrado' || !carga) return [];
  const enviado = periodo.estado === 'en-visto-bueno';
  const luego = !enviado && !carga.completa ? { luego: true } : {};
  const saldos = saldosPorDescontar(datos, periodo).length;
  const deSaldos = { id: 'saldos', modulo: 'vendedores', filtro: { vista: 'montos' }, cantidad: saldos, ventas: 0 };
  if (!s.revisado) {
    const porResponder = s.respuestas.filter((r) => r.estado === 'pendiente' || r.estado === 'consulta').length;
    return [deSaldos, ...(carga.completa && porResponder ? [{ id: 'visto-bueno', modulo: 'reportes', cantidad: porResponder, ventas: 0, enviado, parcial: true }] : [])];
  }
  return [
    deSaldos,
    { id: 'pagos', modulo: 'reportes', cantidad: pagosPorConfirmar(datos, periodo, calculo).filter((a) => a.tipo !== 'saldo').length, ventas: 0, ...luego },
    { id: 'reglas', modulo: 'reglas', cantidad: s.reglasPorConfirmar ? 1 : 0, ventas: 0 },
    { id: 'visto-bueno', modulo: 'reportes', cantidad: s.faltan, ventas: 0, enviado, ...luego },
    ...(s.listo ? [{ id: 'cierre', modulo: 'reportes', cantidad: 1, ventas: 0, ...luego }] : []),
  ];
}

/** Códigos de vendedor que aparecen en las ventas y no están registrados, con su nombre de SIEERP. */
export function vendedoresSinRegistrar(lineas, vendedores) {
  const registrados = new Set(vendedores.map((v) => v.codigo));
  const m = new Map();
  for (const l of lineas) {
    if (registrados.has(l.codigoVendedor)) continue;
    const x = m.get(l.codigoVendedor) ?? { codigo: l.codigoVendedor, nombre: l.nombreVendedor, ventas: 0 };
    x.ventas += 1;
    m.set(l.codigoVendedor, x);
  }
  return [...m.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
}

/** Productos vendidos que no están en el catálogo, con su descripción de SIEERP. */
export function productosSinRegistrar(lineas, productos) {
  const registrados = new Set(productos.map((p) => p.codigo));
  const m = new Map();
  for (const l of lineas) {
    if (registrados.has(l.codigoProducto) || !esProducto(l.codigoProducto)) continue;
    const x = m.get(l.codigoProducto) ?? { codigo: l.codigoProducto, descripcion: l.descripcion, unidad: l.unidad, linea: l.linea, ventas: 0 };
    x.ventas += 1;
    m.set(l.codigoProducto, x);
  }
  return [...m.values()].sort((a, b) => b.ventas - a.ventas);
}

/**
 * Situación frente a la cuota, en palabras: qué nivel alcanzó y cuánto falta para el siguiente.
 * Devuelve { nivel, faltaPara, falta } (falta en céntimos; null si ya superó el nivel 2 o no hay cuota).
 * Si se le concedió un nivel que no alcanzó, agrega concedido y faltaba (lo que le faltó para ese nivel).
 * Si quedó a menos del 10 % del siguiente nivel, agrega cerca: true (candidato a consideración).
 */
export function situacionCuota(ventas, cuotas = [], nivelConcedido = null) {
  // Sin cuotas, o con la cuota en cero de quien no trabajó ningún día, no hay nivel que alcanzar.
  if (!cuotas.some((c) => c > 0)) return { nivel: null, faltaPara: null, falta: null };
  let nivel = nivelDeCuota(ventas, cuotas);
  if (nivelConcedido && nivelConcedido > nivel) {
    return { nivel, faltaPara: nivel + 1, falta: cuotas[nivel] - ventas, concedido: nivelConcedido, faltaba: cuotas[nivelConcedido - 1] - ventas };
  }
  if (nivel >= cuotas.length) return { nivel, faltaPara: null, falta: null };
  const cerca = ventas >= cuotas[nivel] * UMBRAL_CERCA;
  return { nivel, faltaPara: nivel + 1, falta: cuotas[nivel] - ventas, ...(cerca ? { cerca } : {}) };
}

const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);

/** Con qué comisión se pagan las ventas de un vendedor, según el nivel de su cuota. */
export function explicarNivel(liq) {
  const { cuota } = liq;
  const pasos = [];
  if (cuota?.nivelConcedido && liq.nivelCuota > liq.nivelAlcanzado) {
    pasos.push(`Se le concede el nivel ${cuota.nivelConcedido} por consideración${cuota.motivoNivel ? `: ${minuscula(cuota.motivoNivel.replace(/\.$/, ''))}` : ''}.`);
  }
  if (liq.cuotas?.length) {
    pasos.push(liq.nivelCuota === 0
      ? `No alcanzó el nivel 1 de la cuota. ${liq.provis?.cantidad ? 'Solo sus ventas Provis llevan comisión.' : 'Sus ventas no llevan comisión.'}`
      : liq.nivelCuota === 1
        ? 'Le corresponde el nivel 1 de la cuota. Cada venta lleva la Comisión 1.'
        : 'Le corresponde el nivel 2 de la cuota. Cada venta lleva la Comisión 2, o la Comisión 1 si el producto no tiene Comisión 2.');
  }
  return pasos;
}

/**
 * La liquidación contada paso a paso, con los números del vendedor.
 * Devuelve frases; los conceptos en cero se omiten.
 */
export function explicarLiquidacion(liq, formato) {
  const pasos = [];
  const ventas = liq.vigentes ?? liq.lineas;
  const cuota = liq.cuota;
  if (cuota?.proporcional) {
    const niveles = cuota.cuotas.map((c, i) => `${formato(c)} para el nivel ${i + 1}`).join(' y ');
    pasos.push(`Trabajó ${cuota.dias} de ${cuota.diasPeriodo} días${cuota.motivoDias ? ` (${minuscula(cuota.motivoDias)})` : ''}. Su cuota baja en la misma proporción, a ${niveles}.`);
  }
  pasos.push(...explicarNivel(liq));
  for (const f of liq.filas) {
    if (f.tipo === 'comisiones') {
      pasos.push(`Se suma la comisión de ${ventas === 1 ? 'su venta' : `sus ${ventas} ventas`}: ${formato(f.monto)}.`);
      if (liq.provis?.agregado) pasos.push(`Ese monto incluye ${formato(liq.provis.agregado)} de comisión Provis escritos a mano.`);
      if (liq.provis?.exceso) pasos.push(`No alcanzó la cuota, así que de su comisión Provis de ${formato(liq.provis.ventas)} no se pagan ${formato(liq.provis.exceso)}.`);
    } else if (f.codigo === CONCEPTO_PROVIS && f.monto !== 0) pasos.push(`Se resta ${formato(Math.abs(f.monto))} de comisión Provis, que se deposita en su tarjeta y no lleva retención.`);
    else if (f.tipo === 'monto' && f.monto !== 0) pasos.push(`${f.monto < 0 ? 'Se resta' : 'Se suma'} ${formato(Math.abs(f.monto))} por el concepto "${f.nombre}".`);
    else if (f.tipo === 'sobreprecio' && f.monto !== 0) pasos.push(`Se resta ${formato(Math.abs(f.monto))} por ventas bajo el precio real que su sobreprecio no compensó.`);
    else if (f.tipo === 'subtotal') pasos.push(`El subtotal es ${formato(f.monto)}.`);
    else if (f.tipo === 'porcentaje' && f.monto !== 0) {
      pasos.push(f.monto < 0
        ? `Se retiene el ${f.porcentaje} % del subtotal: ${formato(Math.abs(f.monto))}.`
        : `El subtotal es negativo, así que la retención del ${f.porcentaje} % reduce los descuentos en ${formato(f.monto)}.`);
    } else if (f.tipo === 'total') {
      pasos.push(`${f.monto < 0 ? 'Los descuentos superan a las comisiones, así que el total es negativo. ' : ''}${f.nombre ?? 'Total a pagar'}: ${formato(f.monto)}.`);
    }
  }
  return pasos;
}
