// Compara los pagos del periodo con los de un Excel de comisiones y reúne cada diferencia con sus dos valores, para
// que la persona elija cuál vale. Aquí no se cambia ningún dato: elegir es de eleccionExcel.js.
//
// Las diferencias se buscan poniendo los datos del Excel uno tras otro sobre una copia del periodo: primero qué
// ventas cuentan, después el nivel de cuota, la comisión de cada venta y al final el pie. Así cada una aparece una
// sola vez. Si a un vendedor le falta un nivel, no se señalan además todas sus ventas. Con todos los datos del Excel
// puestos, el total es el del Excel. Lo comprueba comparacionExcel.test.js.

import { calcularPeriodo, ESTADO_LINEA } from './calculo.js';
import { porCantidad, porcentaje, sumar } from './dinero.js';
import { CONCEPTO_DIFERENCIA } from './diferenciaCerrado.js';
import { aplicarCambios, DEL_VENDEDOR, eleccionDe, VALE } from './eleccionExcel.js';
import { CONCEPTO_PROVIS, esAjuste } from './reglas.js';
import { sinCeros } from './sieerp.js';
import { plural } from '../lib/formato.js';

/** Hasta aquí, una diferencia sin otra causa sale de redondear cada venta. */
export const REDONDEO = 100;

/**
 * Tipos de diferencia, en el orden en que se muestran si mueven lo mismo.
 *   nombre    rótulo
 *   que       qué hace cada lado, sin el monto
 *   deVentas  sus casos son ventas
 *   nota      lo que conviene saber antes de elegir
 */
export const TIPOS = Object.freeze({
  nivel: { nombre: 'Nivel de cuota', texto: (c) => `${nombreNivel(c.app)} en la app y ${nombreNivel(c.excel).toLowerCase()} en el Excel` },
  sobreprecio: { nombre: 'Sobreprecio sin compensar', app: 'Se descuenta lo vendido bajo el precio real que no se recuperó en la misma compra', excel: 'Lo que descuenta el pie del Excel' },
  'bajo-precio': { nombre: 'Ventas bajo el precio real', deVentas: true, app: 'Comisión rebajada según la lista de precios', excel: 'Comisión anotada en el Excel' },
  'precio-cero': { nombre: 'Ventas a precio cero', deVentas: true, app: 'Comisión del producto', excel: 'Comisión anotada en el Excel' },
  provis: { nombre: 'Ventas con "PR" en el Excel', deVentas: true, app: 'Siguen la cuota, como las demás ventas', excel: 'Se marcan como Provis y pagan aunque no alcance la cuota' },
  'provis-app': { nombre: 'Ventas Provis sin "PR" en el Excel', deVentas: true, app: 'Quedan marcadas como Provis', excel: 'Siguen la cuota, como las demás ventas' },
  'sin-comision': { nombre: 'Productos sin comisión en la app', deVentas: true, app: 'No pagan comisión', excel: 'Comisión anotada en el Excel' },
  'nivel-menor': { nombre: 'Ventas pagadas con la Comisión 1', deVentas: true, app: 'Comisión 2, por el nivel que alcanzó', excel: 'Comisión 1' },
  comision: { nombre: 'Ventas con otra comisión', deVentas: true, app: 'Comisión según la lista de precios', excel: 'Comisión anotada en el Excel' },
  paquete: { nombre: 'Ventas en paquete', deVentas: true, app: 'Una sola comisión por paquete', excel: 'Comisión anotada en el Excel' },
  devolucion: { nombre: 'Devoluciones', deVentas: true, app: 'Restan lo que pagó la venta original', excel: 'Comisión anotada en el Excel' },
  repetida: { nombre: 'Ventas repetidas en el Excel', deVentas: true, app: 'Se pagan una vez', excel: 'Se pagan todas las veces que figuran' },
  excluida: { nombre: 'Ventas excluidas en la app', deVentas: true, app: 'Siguen excluidas', excel: 'Vuelven a contar' },
  'solo-app': { nombre: 'Ventas que no están en el Excel', deVentas: true, app: 'Cuentan y pagan comisión', excel: 'Se excluyen' },
  'otro-vendedor': { nombre: 'Ventas de otro vendedor en la app', deVentas: true, app: 'Las cobra el otro vendedor', sinExcel: 'En SIEERP son de otro vendedor. Comprueba en el documento a quién corresponden.' },
  'otro-periodo': { nombre: 'Ventas de otro periodo', app: 'Se pagan solo en el periodo de su fecha', excel: 'Se pagan aquí, como comisión pendiente de otro periodo' },
  'solo-excel': { nombre: 'Ventas que no están en la app', deVentas: true, app: 'No se pagan', sinExcel: 'Para pagarlas, carga ese Excel en Carga de ventas y vuelve a compararlo.', carga: true },
  'total-a-mano': { nombre: 'Total de comisiones escrito a mano', app: 'La suma de sus ventas', excel: 'El monto escrito en el Excel, que no es la suma de sus ventas' },
  'provis-monto': { nombre: 'Tarjeta Provis', app: 'La comisión de sus ventas Provis, hasta el máximo', excel: 'El monto escrito en PROVIS-DPST' },
  'provis-total': { nombre: 'Comisión Provis dentro del total', app: 'Va a la tarjeta Provis y no al total', excel: 'Se suma al total y no va a la tarjeta' },
  retencion: { nombre: 'Retención', app: 'El porcentaje de las reglas del periodo', excel: 'El porcentaje del pie del Excel' },
  otros: { nombre: 'Otros montos al pie del Excel', app: 'La app no tiene esos montos', excel: 'Se suman o se restan del total' },
  'total-final': { nombre: 'Total a pagar escrito a mano', app: 'La cuenta de la app', excel: 'El monto escrito, que no sale de las filas del pie' },
});
const ORDEN = Object.keys(TIPOS);
const PREFIJO_MONTO = 'monto:';
/** Un descuento o un monto a favor con otro valor en el Excel: el tipo lleva el código del concepto. */
export const tipoDeMonto = (codigo) => `${PREFIJO_MONTO}${codigo}`;
export const infoDelTipo = (tipo, conceptos = []) => TIPOS[tipo] ?? { nombre: conceptos.find((c) => c.codigo === tipo.slice(PREFIJO_MONTO.length))?.nombre ?? 'Otro monto', app: 'El monto registrado en la app', excel: 'El monto del pie del Excel' };

const nombreNivel = (n) => (n ? `Nivel ${n}` : 'Sin nivel');
const claveVenta = (l) => [l.tipoDoc, sinCeros(l.serie), sinCeros(l.numero), sinCeros(l.codigoProducto)].join('|');
const agrupar = (xs, clave) => { const m = new Map(); for (const x of xs) { const k = clave(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; };
const distinto = (a, b) => Math.abs(a - b) > 1;

/**
 * Une cada venta del vendedor en la app con su fila del Excel. Un producto puede repetirse en el documento: primero
 * se unen las de la misma cantidad y comisión, después las de la misma cantidad y al final las demás.
 * @returns {{ pares: { linea, filas }[], sinApp: object[] }} filas: vacío si no está. Más de una si el Excel la repite
 */
function emparejar(lineas, delExcel) {
  const [enApp, enExcel] = [agrupar(lineas, claveVenta), agrupar(delExcel, claveVenta)];
  const pares = [];
  for (const [clave, ls] of enApp) {
    const libres = [...(enExcel.get(clave) ?? [])];
    const suyos = new Map(ls.map((l) => [l, []]));
    const pasada = (sirve) => { for (const l of ls) if (!suyos.get(l).length) { const i = libres.findIndex((v) => sirve(l, v)); if (i >= 0) suyos.get(l).push(...libres.splice(i, 1)); } };
    pasada((l, v) => v.cantidad === l.cantidad && !distinto(v.comision, l.comision));
    pasada((l, v) => v.cantidad === l.cantidad);
    pasada(() => true);
    // Las que sobran repiten una venta que la app tiene una sola vez.
    for (const v of libres) suyos.get(ls.find((l) => l.cantidad === v.cantidad) ?? ls[0]).push(v);
    enExcel.delete(clave);
    for (const [linea, filas] of suyos) pares.push({ linea, filas });
  }
  return { pares, sinApp: [...enExcel.values()].flat() };
}

/** Comisión por unidad que da ese monto en esa cantidad, en céntimos enteros si alcanza. null si no se puede. */
function porUnidad(monto, cantidad) {
  if (!cantidad) return null;
  const entera = Math.round(monto / cantidad);
  return porCantidad(entera, cantidad) === monto ? entera : monto / cantidad;
}

/** Por qué difiere la comisión de una venta que está en los dos lados. */
function tipoDeVenta(l, filas, nivelExcel) {
  if (filas.length > 1) return 'repetida';
  if (l.tipoDoc === 'NC') return 'devolucion';
  if (l.precioVenta === 0) return 'precio-cero';
  if (l.paquete) return 'paquete';
  if (l.rebajaEscalon > 0 || l.sobreprecio < 0) return 'bajo-precio';
  if (!l.comisionNivel) return 'sin-comision';
  if (l.nivelComision === 2 && nivelExcel === 1 && l.comision1 !== null && !distinto(porCantidad(l.comision1, l.cantidad), filas[0].comision)) return 'nivel-menor';
  return 'comision';
}

const pagaria = (l) => Boolean(l.comision || l.comision1 || l.comision2 || (l.provis && l.comisionNivel));

/**
 * Las diferencias de cada vendedor con su pago del Excel.
 * @param pagoDe Map de código de vendedor a su pago del Excel (leerPagosDeExcel)
 * @returns Map de código a [{ vendedor, tipo, caso, app, excel, cambio, venta?, otro?, ventas? }]
 *   app, excel     los dos valores en céntimos, o el nivel, o el porcentaje de retención
 *   cambio         lo que hay que escribir para usar el Excel (eleccionExcel.js), o null si no se puede desde aquí
 *   venta          la venta de la app o, si no está, la fila del Excel
 *   ventas         las de otro periodo que el Excel pagó en este: [{ venta, otro: su periodo }]
 */
export function diferenciasConExcel(datos, periodo, calculo, pagoDe) {
  const casos = new Map([...pagoDe.keys()].map((c) => [c, []]));
  let enCopia = periodo;
  let calc = calculo;
  let porVendedor;
  let liqs;
  const recalcular = (cambios) => {
    if (cambios.length) {
      enCopia = aplicarCambios(enCopia, cambios);
      calc = calcularPeriodo({ ...datos, periodos: datos.periodos.map((p) => (p.id === periodo.id ? enCopia : p)) }, enCopia);
    }
    porVendedor = agrupar(calc.lineas, (l) => l.codigoVendedor);
    liqs = new Map(calc.liquidaciones.map((l) => [l.codigoVendedor, l]));
  };
  /** Recorre los vendedores comparados, anota lo que encuentra y lo pone en la copia para el paso siguiente. */
  const paso = (buscar) => {
    const nuevos = [];
    for (const [vendedor, pago] of pagoDe) {
      const hallados = buscar({ vendedor, pago, liq: liqs.get(vendedor), lineas: porVendedor.get(vendedor) ?? [] }) ?? [];
      for (const h of hallados) { const c = { caso: DEL_VENDEDOR, cambio: null, ...h, vendedor }; if (c.tipo) casos.get(vendedor).push(c); if (c.cambio) nuevos.push(c.cambio); }
    }
    if (nuevos.length) recalcular(nuevos);
  };
  recalcular([]);

  // 1. Qué ventas cuentan en cada lado.
  const uniones = new Map([...pagoDe].map(([codigo, pago]) => [codigo, emparejar(porVendedor.get(codigo) ?? [], pago.ventas)]));
  const deOtros = agrupar(calc.lineas, claveVenta);
  const enOtroPeriodo = new Map();
  const buscadas = new Set([...uniones.values()].flatMap((u) => u.sinApp.map(claveVenta)));
  if (buscadas.size) for (const p of datos.periodos) if (p.id !== periodo.id) for (const l of p.lineas) { const k = claveVenta(l); if (buscadas.has(k)) enOtroPeriodo.set(k, p.id); }
  const fueraDeLaApp = new Map();
  const deOtroPeriodo = new Map();
  paso(({ vendedor }) => {
    const { pares, sinApp } = uniones.get(vendedor);
    const hallados = [];
    for (const { linea: l, filas } of pares) {
      const excel = sumar(filas.map((v) => v.comision));
      const excluida = l.estado === ESTADO_LINEA.EXCLUIDA;
      if (excluida && filas.length && distinto(excel, 0)) hallados.push({ tipo: 'excluida', caso: l.id, app: 0, excel, venta: l, cambio: { linea: l.id, excluida: false } });
      if (!excluida && !filas.length && pagaria(l)) hallados.push({ tipo: 'solo-app', caso: l.id, app: l.comision, excel: null, venta: l, cambio: { linea: l.id, excluida: true } });
    }
    let suma = 0;
    const deAntes = [];
    sinApp.filter((v) => distinto(v.comision, 0)).forEach((v, i) => {
      const clave = claveVenta(v);
      const otro = deOtros.get(clave)?.[0];
      if (!otro && enOtroPeriodo.has(clave)) { deAntes.push({ venta: v, otro: enOtroPeriodo.get(clave) }); return; }
      suma += v.comision;
      hallados.push({ tipo: otro ? 'otro-vendedor' : 'solo-excel', caso: `${clave}|${i}`, app: null, excel: v.comision, venta: v, ...(otro ? { otro: otro.codigoVendedor } : {}) });
    });
    fueraDeLaApp.set(vendedor, suma);
    // Pagadas aquí, son un solo monto de la liquidación. Si ya se eligió, está puesto.
    const excel = sumar(deAntes.map((x) => x.venta.comision));
    const elegida = eleccionDe(periodo, { vendedor, tipo: 'otro-periodo', caso: DEL_VENDEDOR });
    deOtroPeriodo.set(vendedor, excel);
    if (distinto(excel, 0) && !(elegida?.vale === VALE.EXCEL && elegida.excel === excel)) {
      hallados.push({ tipo: 'otro-periodo', app: 0, excel, ventas: deAntes, cambio: { vendedor, montos: { [CONCEPTO_DIFERENCIA]: (periodo.montos?.[vendedor]?.[CONCEPTO_DIFERENCIA] ?? 0) + excel } } });
    }
    return hallados;
  });
  const filasDe = new Map([...uniones.values()].flatMap((u) => u.pares.filter((p) => p.filas.length).map((p) => [p.linea.id, p.filas])));

  // 2. Qué ventas son Provis: pagan con cualquier nivel.
  paso(({ lineas }) => lineas.flatMap((l) => {
    const filas = filasDe.get(l.id);
    if (!filas || l.estado === ESTADO_LINEA.EXCLUIDA || l.tipoDoc === 'NC' || filas[0].marcaPR === Boolean(l.provis)) return [];
    const { marcaPR } = filas[0];
    return [{ tipo: marcaPR ? 'provis' : 'provis-app', caso: l.id, app: l.comision, excel: sumar(filas.map((v) => v.comision)), venta: l, cambio: { linea: l.id, provis: marcaPR } }];
  }));

  // 3. Con qué nivel se pagó. El rótulo del Excel no siempre es el nivel usado: se comprueba con sus ventas.
  const nivelInicial = new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, l.nivelCuota]));
  const distancia = (vendedor, lineas) => sumar(lineas.filter((l) => !l.provis && l.tipoDoc !== 'NC' && filasDe.has(l.id)).map((l) => Math.abs(l.comision - sumar(filasDe.get(l.id).map((v) => v.comision)))));
  const conNivel = (n) => {
    const cambios = [...pagoDe.keys()].filter((v) => liqs.get(v)?.cuotas.length >= n && liqs.get(v).nivelCuota < n).map((vendedor) => ({ vendedor, nivel: n }));
    if (!cambios.length) return new Map();
    const p = aplicarCambios(enCopia, cambios);
    const lineas = agrupar(calcularPeriodo({ ...datos, periodos: datos.periodos.map((x) => (x.id === p.id ? p : x)) }, p).lineas, (l) => l.codigoVendedor);
    return new Map(cambios.map(({ vendedor }) => [vendedor, distancia(vendedor, lineas.get(vendedor) ?? [])]));
  };
  const [con1, con2] = [conNivel(1), conNivel(2)];
  paso(({ vendedor, pago, liq, lineas }) => {
    if (!liq) return [];
    const opciones = [[liq.nivelCuota, distancia(vendedor, lineas)], [1, con1.get(vendedor)], [2, con2.get(vendedor)]].filter(([, d]) => d !== undefined);
    const [actual] = opciones;
    const delRotulo = opciones.find(([n]) => n === pago.nivel);
    // El nivel que paga casi lo mismo que el Excel. En un empate vale el rótulo y, sin él, el de la app.
    const mejor = opciones.reduce((a, b) => (b[1] < a[1] ? b : a));
    const elegido = delRotulo && delRotulo[1] <= mejor[1] * 1.1 ? delRotulo : mejor[1] < actual[1] * 0.9 ? mejor : actual;
    const inicial = nivelInicial.get(vendedor) ?? 0;
    const [nivel] = elegido;
    if (nivel > inicial) return [{ tipo: 'nivel', app: inicial, excel: nivel, cambio: { vendedor, nivel } }];
    // Sin las ventas que no están en el Excel pudo bajar de nivel en la copia. No es una diferencia: solo se compensa.
    return nivel > liq.nivelCuota ? [{ cambio: { vendedor, nivel } }] : [];
  });

  // 4. La comisión de cada venta. Las devoluciones van después, porque restan lo que quedó en su venta original.
  const comisiones = (deDevoluciones) => paso(({ pago, lineas }) => lineas.flatMap((l) => {
    const filas = filasDe.get(l.id);
    if (!filas || l.estado === ESTADO_LINEA.EXCLUIDA || (l.tipoDoc === 'NC') !== deDevoluciones) return [];
    const excel = sumar(filas.map((v) => v.comision));
    if (!distinto(l.comision, excel)) return [];
    const comision = porUnidad(excel, l.cantidad);
    return [{ tipo: tipoDeVenta(l, filas, pago.nivel), caso: l.id, app: l.comision, excel, venta: l, cambio: comision === null ? null : { linea: l.id, comision } }];
  }));
  comisiones(false);
  comisiones(true);

  // 5. El pie, en el orden de sus filas.
  const fila = (liq, codigo) => liq.filas.find((f) => f.codigo === codigo);
  const montosDe = (vendedor) => enCopia.montos?.[vendedor] ?? {};
  const enElTotal = (pago) => (pago.montos[CONCEPTO_PROVIS] ?? 0) > 0;
  paso(({ vendedor, pago, liq }) => {
    const f = liq && fila(liq, CONCEPTO_PROVIS);
    if (!f || enElTotal(pago)) return [];
    const [app, excel] = [-f.monto, -(pago.montos[CONCEPTO_PROVIS] ?? 0)];
    return distinto(app, excel) ? [{ tipo: 'provis-monto', app, excel, cambio: { vendedor, montos: { [CONCEPTO_PROVIS]: Math.min(excel, f.maximo ?? Infinity) } } }] : [];
  });
  paso(({ vendedor, pago, liq }) => {
    if (!liq || enElTotal(pago)) return [];
    const subtotal = liq.filas.find((f) => f.tipo === 'subtotal');
    const enExcel = pago.montos[subtotal?.codigo] ?? (pago.montos.COMISIONES ?? 0) + (pago.montos[CONCEPTO_PROVIS] ?? 0);
    const falta = enExcel - subtotal.monto - fueraDeLaApp.get(vendedor);
    if (Math.abs(falta) <= REDONDEO) return [];
    return [{ tipo: 'total-a-mano', app: liq.comisiones, excel: liq.comisiones + falta, cambio: { vendedor, montos: { AJUSTE_COMISIONES: (montosDe(vendedor).AJUSTE_COMISIONES ?? 0) + falta } } }];
  });
  paso(({ vendedor, pago, liq }) => {
    const f = liq?.filas.find((x) => x.tipo === 'porcentaje');
    const base = pago.montos.SUBTOTAL;
    if (!f || !base || enElTotal(pago)) return [];
    const retenido = -(pago.montos[f.codigo] ?? 0);
    const pct = Math.round((retenido / base) * 100);
    // Un monto que no es un porcentaje entero se compara al final, con el total.
    if (pct === f.porcentaje || pct < 0 || pct > 100 || distinto(porcentaje(base, pct), retenido)) return [];
    return [{ tipo: 'retencion', app: f.porcentaje, excel: pct, cambio: { vendedor, retencion: pct } }];
  });
  paso(({ vendedor, pago, liq }) => (liq?.filas ?? []).flatMap((f) => {
    const excel = (pago.montos[f.codigo] ?? 0) + (f.codigo === CONCEPTO_DIFERENCIA ? deOtroPeriodo.get(vendedor) : 0);
    if (f.tipo === 'sobreprecio') return distinto(f.monto, excel) ? [{ tipo: 'sobreprecio', app: f.monto, excel, cambio: { vendedor, montos: { [f.codigo]: -excel } } }] : [];
    if (f.tipo !== 'monto' || f.codigo === CONCEPTO_PROVIS || esAjuste(f.codigo) || !distinto(f.monto, excel)) return [];
    const signo = periodo.config.conceptos.find((c) => c.codigo === f.codigo)?.signo ?? 1;
    return [{ tipo: tipoDeMonto(f.codigo), app: f.monto, excel, cambio: { vendedor, montos: { [f.codigo]: excel * signo } } }];
  }));
  // Lo que todavía falta para llegar al total del Excel no sale de ninguna de sus filas.
  const sinTarjeta = [...pagoDe].filter(([v, pago]) => enElTotal(pago) && liqs.has(v));
  const enLaTarjeta = new Map(sinTarjeta.map(([v]) => [v, -(fila(liqs.get(v), CONCEPTO_PROVIS)?.monto ?? 0)]));
  if (sinTarjeta.length) recalcular(sinTarjeta.map(([vendedor]) => ({ vendedor, montos: { [CONCEPTO_PROVIS]: 0 } })));
  paso(({ vendedor, pago, liq }) => {
    if (!liq) return [];
    const neto = 1 - (liq.filas.find((f) => f.tipo === 'porcentaje')?.porcentaje ?? 0) / 100;
    const falta = pago.total - liq.totalAPagar - (enElTotal(pago) ? 0 : Math.round(fueraDeLaApp.get(vendedor) * neto));
    const ajuste = { AJUSTE_TOTAL: (montosDe(vendedor).AJUSTE_TOTAL ?? 0) + falta };
    if (enElTotal(pago)) {
      if (!distinto(enLaTarjeta.get(vendedor), 0) && Math.abs(falta) <= REDONDEO) return [];
      // Aquí el Excel paga la comisión Provis en el total. En la app esa comisión está en la tarjeta.
      return [{ tipo: 'provis-total', app: enLaTarjeta.get(vendedor), excel: pago.montos[CONCEPTO_PROVIS], cambio: { vendedor, montos: { [CONCEPTO_PROVIS]: 0, ...ajuste } } }];
    }
    if (Math.abs(falta) <= REDONDEO) return [];
    return [{ tipo: pago.otros && Math.abs(falta - pago.otros) <= REDONDEO ? 'otros' : 'total-final', app: liq.totalAPagar, excel: pago.total, cambio: { vendedor, montos: ajuste } }];
  });
  return casos;
}

/** Cómo está cada caso: por elegir, o ya elegido con los mismos dos valores que se ven ahora. */
function estadoDelCaso(periodo, caso) {
  const e = eleccionDe(periodo, caso);
  return e?.vale === VALE.APP && e.app === (caso.app ?? null) && e.excel === (caso.excel ?? null) ? VALE.APP : null;
}

/**
 * Junta los casos por tipo, con los que ya se resolvieron usando el Excel.
 * @returns [{ tipo, casos, pendientes, app, excel, elegido }] elegido: 'app', 'excel', 'varios' o null si falta elegir
 */
function gruposDe(periodo, vendedor, casos, lineas) {
  const vigentes = casos.map((c) => ({ ...c, vale: estadoDelCaso(periodo, c) }));
  const vistos = new Set(vigentes.map((c) => `${c.tipo}|${c.caso}`));
  for (const [tipo, suyos] of Object.entries(periodo.eleccionesExcel?.[vendedor] ?? {})) {
    for (const [caso, e] of Object.entries(suyos)) {
      if (e.vale !== VALE.EXCEL || vistos.has(`${tipo}|${caso}`)) continue;
      vigentes.push({ vendedor, tipo, caso, app: e.app, excel: e.excel, cambio: e.cambio, vale: VALE.EXCEL, ...(lineas.has(caso) ? { venta: lineas.get(caso) } : {}) });
    }
  }
  return agruparCasos(vigentes);
}

/** Casos de uno o varios vendedores, por tipo: primero lo que falta elegir y, dentro, lo que más mueve el pago. */
export function agruparCasos(vigentes) {
  const grupos = [...agrupar(vigentes, (c) => c.tipo)].map(([tipo, casos]) => {
    const vale = new Set(casos.map((c) => c.vale));
    const suma = (lado) => sumar(casos.map((c) => c[lado]));
    return {
      tipo, casos: casos.toSorted((a, b) => pesoDe(b) - pesoDe(a)), app: suma('app'), excel: suma('excel'),
      pendientes: casos.filter((c) => !c.vale).length, elegido: vale.has(null) ? null : vale.size > 1 ? 'varios' : [...vale][0],
    };
  });
  const peso = (g) => sumar(g.casos.map(pesoDe));
  const lugar = (g) => (ORDEN.includes(g.tipo) ? ORDEN.indexOf(g.tipo) : ORDEN.length);
  // El nivel va primero: de él depende la comisión de todas las ventas.
  const primero = (g) => (g.tipo === 'nivel' ? 0 : 1);
  return grupos.sort((a, b) => Boolean(b.pendientes) - Boolean(a.pendientes) || primero(a) - primero(b) || peso(b) - peso(a) || lugar(a) - lugar(b));
}
const pesoDe = (c) => (['nivel', 'retencion'].includes(c.tipo) ? 0 : Math.abs((c.app ?? 0) - (c.excel ?? 0)));

/** Una diferencia en una frase corta, para la tabla. */
export function textoDelGrupo({ tipo, casos }, conceptos) {
  const info = infoDelTipo(tipo, conceptos);
  if (info.texto && casos.length === 1) return info.texto(casos[0]);
  return info.nombre;
}

/** Los conceptos de la app junto a los del Excel, y al final las filas del Excel que la app no tiene. */
function conceptosDe(liq, pago) {
  const filas = liq.filas.map((f) => ({ codigo: f.codigo, nombre: f.nombre, tipo: f.tipo, app: f.monto, excel: pago.montos[f.codigo] ?? 0 }));
  if (pago.otros) filas.splice(-1, 0, { codigo: 'OTROS', nombre: 'Otros montos del Excel', tipo: 'monto', app: 0, excel: pago.otros });
  return filas;
}

/**
 * Compara los pagos del periodo con los del Excel. Primero lo que falta elegir, de la mayor diferencia a la menor.
 * @param hojas { [código]: nombre de la hoja } cuál se compara si un vendedor está en más de una
 * @returns {{ codigo, nombre, app, excel, diferencia, estado, grupos, pendientes, conceptos, hojas, hoja }[]}
 *   app o excel es null si el vendedor no está en ese lado. diferencia: app menos Excel
 *   estado: iguales, por-elegir, elegido (ya se decidió y el total es otro), solo-app o solo-excel
 */
export function compararPagos(datos, periodo, calculo, pagos, hojas = {}) {
  const porCodigo = agrupar(pagos.filter((p) => p.periodo === periodo.id), (p) => sinCeros(p.codigo));
  const elegidos = new Map();
  for (const liq of calculo.liquidaciones) {
    const suyos = porCodigo.get(sinCeros(liq.codigoVendedor));
    if (suyos) elegidos.set(liq.codigoVendedor, suyos.find((p) => p.hoja === hojas[liq.codigoVendedor]) ?? suyos[0]);
  }
  const casos = diferenciasConExcel(datos, periodo, calculo, elegidos);
  const lineas = new Map(calculo.lineas.map((l) => [l.id, l]));
  const filas = calculo.liquidaciones.map((liq) => {
    const [codigo, nombre, app] = [liq.codigoVendedor, liq.vendedor.nombre, liq.totalAPagar];
    const pago = elegidos.get(codigo);
    if (!pago) return { codigo, nombre, app, excel: null, diferencia: null, estado: 'solo-app', grupos: [], pendientes: 0, conceptos: [], hojas: [] };
    const grupos = gruposDe(periodo, codigo, casos.get(codigo), lineas);
    const pendientes = grupos.filter((g) => g.pendientes).length;
    const diferencia = app - pago.total;
    return {
      codigo, nombre, app, excel: pago.total, diferencia, grupos, pendientes, conceptos: conceptosDe(liq, pago), hoja: pago.hoja,
      hojas: porCodigo.get(sinCeros(codigo)).map((p) => p.hoja), sinCuota: !liq.cuotas.length && !liq.cuota.sinCuota,
      estado: pendientes ? 'por-elegir' : Math.abs(diferencia) <= REDONDEO ? 'iguales' : 'elegido',
    };
  });
  const enApp = new Set(filas.map((f) => sinCeros(f.codigo)));
  for (const [codigo, suyos] of porCodigo) {
    if (!enApp.has(codigo)) for (const p of suyos) filas.push({ codigo: suyos.length > 1 ? `${p.codigo}, hoja ${p.hoja}` : p.codigo, nombre: p.nombre || p.hoja, app: null, excel: p.total, diferencia: null, estado: 'solo-excel', grupos: [], pendientes: 0, conceptos: [], hojas: [p.hoja] });
  }
  const lugar = { 'por-elegir': 0, 'solo-excel': 1, 'solo-app': 1, elegido: 2, iguales: 3 };
  return filas.sort((a, b) => lugar[a.estado] - lugar[b.estado] || Math.abs(b.diferencia ?? 0) - Math.abs(a.diferencia ?? 0) || a.codigo.localeCompare(b.codigo));
}

/** El resultado en una o dos oraciones. */
export function resumenComparacion(filas) {
  const cuantos = (e) => filas.filter((f) => f.estado === e).length;
  const [iguales, faltan, elegidos] = ['iguales', 'por-elegir', 'elegido'].map(cuantos);
  const comparables = iguales + faltan + elegidos;
  const aparte = filas.length - comparables;
  const partes = [];
  if (comparables) partes.push(iguales === comparables ? `${comparables === 1 ? 'El pago coincide' : `Los ${comparables} pagos coinciden`}.` : `${iguales ? `${iguales} de ${comparables} pagos ${iguales === 1 ? 'coincide' : 'coinciden'}` : comparables === 1 ? 'El pago no coincide' : `Ninguno de los ${comparables} pagos coincide`}.`);
  if (faltan) partes.push(`Falta elegir en ${plural(faltan, 'vendedor', 'vendedores')}.`);
  else if (elegidos) partes.push('Ya elegiste en todas las diferencias.');
  if (aparte) partes.push(`${plural(aparte, 'vendedor está', 'vendedores están')} solo en la app o solo en el Excel.`);
  return partes.join(' ');
}
