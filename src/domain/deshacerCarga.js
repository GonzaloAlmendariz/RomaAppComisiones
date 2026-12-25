// Deshacer una carga desde el historial: las ventas que trajo salen, las que cambió vuelven a sus datos
// anteriores y las que excluyó por no venir en el archivo se incluyen otra vez. Lo que la persona decidió
// no se pierde: en una venta que sale se guarda en periodo.retiradas, y vuelve con ella si se carga de nuevo.

import { sinDecisionesDe } from './decisionesDeCarga.js';
import { CAMPOS_DE_CARGA, CAMPOS_PROPIOS } from './carga.js';

/** Por qué una carga no se puede deshacer. */
export const IMPEDIMENTO = Object.freeze({ CERRADO: 'cerrado', POSTERIOR: 'posterior', SIN_DATOS: 'sin-datos' });

/** Una venta en la que la persona decidió algo: marcarla, corregirla, excluirla o dejarla en consulta. La marca que puso la carga no cuenta. */
const decidida = (l) => Boolean((!l.marcaExcel && (l.revisada || l.provis)) || l.noProvis || l.correccion || l.consulta || (l.excluida && !l.ausente));

const sinDecision = (l) => {
  const r = { ...l };
  for (const c of [...CAMPOS_PROPIOS, ...CAMPOS_DE_CARGA, 'ausente']) delete r[c];
  return r;
};

/** Lo escrito o elegido en la venta. La marca de revisada va aparte: vale para los datos que se vieron. */
const trabajo = ({ correccion = null, consulta = null, excluida = false }) => JSON.stringify([
  correccion, consulta && { ...consulta, cerrada: undefined }, Boolean(excluida),
]);

/** La venta como estaba antes de la carga, sin perder lo que se decidió después de ella. */
function devolver(linea, { datos, campos, regresa, propios }, idCarga) {
  // Se descartó al elegir otra versión que trajo la carga: sin ella, vuelve a contar.
  const l = linea.version?.descartada && linea.version.carga === idCarga ? { ...linea, excluida: false } : linea;
  const venta = { ...l };
  for (const [c, v] of Object.entries(datos)) { if (v === null) delete venta[c]; else venta[c] = v; }
  // Cambió solo un dato que no afecta el pago: la revisión sigue valiendo.
  if (!campos) return venta;
  const limpia = sinDecision(venta);
  if (trabajo(l) === trabajo(regresa ? { ...propios, excluida: false } : propios)) return { ...limpia, ...propios };

  // Se decidió con los datos de la carga: la decisión queda, y se pide confirmarla con los anteriores.
  const excluida = regresa || Boolean(l.excluida);
  const senalada = regresa && propios.falta;
  const cambio = campos.length
    ? { carga: idCarga, deshecha: true, campos: campos.map((campo) => ({ campo, antes: l[campo] ?? null, despues: venta[campo] ?? null })), porConfirmar: !excluida }
    : propios.cambio;
  return {
    ...limpia,
    ...Object.fromEntries(['correccion', 'detalleCorreccion', 'consulta', 'noProvis', 'motivoDecision', 'clienteCuenta', 'carga'].filter((c) => l[c] !== undefined).map((c) => [c, l[c]])),
    ...(excluida ? { excluida } : {}),
    ...(senalada ? { falta: senalada } : regresa ? { ausente: true } : {}),
    ...(cambio ? { cambio } : {}),
  };
}

/** Los vendedores que agregó la carga y que nadie completó ni tienen ventas en otra parte. */
function vendedoresQueSalen(datos, agregados, periodos) {
  const usados = new Set(periodos.flatMap((p) => [
    ...p.lineas.map((l) => l.codigoVendedor), ...Object.keys(p.config?.cuotas ?? {}), ...Object.keys(p.montos ?? {}), ...Object.keys(p.ajustesCuota ?? {}),
  ]));
  const iguales = new Set(agregados.map((v) => JSON.stringify(v)));
  return datos.vendedores.filter((v) => iguales.has(JSON.stringify(v)) && !usados.has(v.codigo));
}

/** Ventas que una carga trajo, cambió, señaló o excluyó. */
const tocadas = (periodo, { id, deshacer }) => new Set([
  ...periodo.lineas.filter((l) => l.carga === id).map((l) => l.id), ...Object.keys(deshacer.previas), ...deshacer.ausentes,
]);

/** Las cargas de vendedores distintos, como un archivo por vendedor, se deshacen sin importar el orden. */
function compartenVentas(periodo, carga, posterior) {
  if (!carga.deshacer || !posterior.deshacer || !carga.vendedores || !posterior.vendedores) return true;
  if (posterior.vendedores.some((v) => carga.vendedores.includes(v))) return true;
  const propias = tocadas(periodo, carga);
  return [...tocadas(periodo, posterior)].some((id) => propias.has(id));
}

/**
 * Qué pasa si se deshace una carga, sin cambiar nada todavía.
 * @returns {null | { carga, impedimento: string|null, posterior: object|null, salen: object[], decididas: object[],
 *   vuelven: { antes, despues, campos, regresa }[], incluidas: object[], sinSenal: object[], conSenal: object[], vendedores: object[], porConfirmar: number,
 *   sinMarca: number, informativas: number, versiones: number, sinProvis: number, periodo: object }}
 *   salen        ventas que trajo la carga
 *   decididas    las de «salen» en las que ya se decidió algo: se guarda por si vuelven a cargarse
 *   vuelven      ventas que recuperan sus datos anteriores
 *   incluidas    ventas que la carga excluyó por no venir en el archivo
 *   sinSenal     ventas que la carga señaló como ausentes y dejan de estarlo
 *   conSenal     ventas que dejaron de estar señaladas porque el archivo las traía, y vuelven a estarlo
 *   vendedores   vendedores que agregó la carga y que se quitan
 *   porConfirmar ventas de «vuelven» que conservan una decisión posterior y pasan a Por revisar
 *   sinMarca     ventas de «vuelven» que pierden la marca de revisada
 *   versiones    ventas que ya estaban y dejan de tener otra versión
 *   sinProvis    ventas que ya estaban y dejan de ser Provis, porque la marca venía del archivo
 *   periodo      el periodo como queda
 *   null si la carga ya no está en el historial.
 */
export function compararDeshacer(datos, idPeriodo, idCarga) {
  const periodo = datos.periodos.find((p) => p.id === idPeriodo);
  const carga = periodo?.cargas?.find((c) => c.id === idCarga);
  if (!carga) return null;
  const posterior = periodo.cargas.filter((c) => c.fecha > carga.fecha && compartenVentas(periodo, carga, c)).reduce((m, c) => (c.fecha > (m?.fecha ?? '') ? c : m), null);
  const impedimento = periodo.estado === 'cerrado' ? IMPEDIMENTO.CERRADO : !carga.deshacer ? IMPEDIMENTO.SIN_DATOS : posterior ? IMPEDIMENTO.POSTERIOR : null;
  const r = { carga, impedimento, posterior, salen: [], decididas: [], vuelven: [], incluidas: [], sinSenal: [], conSenal: [], vendedores: [], porConfirmar: 0, sinMarca: 0, informativas: 0, versiones: 0, sinProvis: 0, periodo };
  if (impedimento) return r;

  const { previas, ausentes } = carga.deshacer;
  const excluidas = new Set(ausentes);
  const lineas = [];
  for (const l of periodo.lineas) {
    if (l.carga === idCarga) {
      r.salen.push(l);
      if (decidida(l)) r.decididas.push(l);
    } else if (excluidas.has(l.id) && l.ausente) {
      const { excluida: _, ausente: __, ...incluida } = l;
      r.incluidas.push(incluida);
      lineas.push(incluida);
    } else if (previas[l.id]) {
      // Si después se decidió sobre una venta que la carga solo marcó, vale esa decisión.
      const suya = previas[l.id].senal === 'marca' && l.marcaExcel !== idCarga;
      const previa = suya ? { datos: previas[l.id].datos } : previas[l.id];
      const despues = devolver(l, previa, idCarga);
      if (previa.senal === 'version') r.versiones += 1;
      else if (previa.senal === 'marca') r.sinProvis += 1;
      else if (previa.senal) (previa.senal === 'puesta' ? r.sinSenal : r.conSenal).push(l);
      else if (previa.campos) {
        r.vuelven.push({ antes: l, despues, campos: previa.campos, regresa: previa.regresa });
        if (despues.cambio?.deshecha && despues.cambio.porConfirmar) r.porConfirmar += 1;
        else if (l.revisada && !despues.revisada) r.sinMarca += 1;
      } else if (!suya) r.informativas += 1;
      lineas.push(despues);
    } else lineas.push(l);
  }
  // Las filas que dejó pendientes salen, y las que trajo corregidas vuelven a faltar.
  const { filasPendientes = [], ...sinFilas } = periodo;
  const filas = [...(carga.deshacer.filas ?? []), ...filasPendientes.filter((f) => f.carga !== idCarga)];
  const guardadas = new Set(r.decididas.map((l) => l.id));
  const retiradas = [...(periodo.retiradas ?? []).filter((l) => !guardadas.has(l.id)), ...r.decididas];
  r.periodo = { ...sinDecisionesDe(sinFilas, idCarga), ...(filas.length ? { filasPendientes: filas } : {}), lineas, cargas: periodo.cargas.filter((c) => c !== carga),
    ...(periodo.descargas ? { descargas: periodo.descargas.filter((d) => d.id !== idCarga) } : {}), ...(retiradas.length ? { retiradas } : {}) };
  r.vendedores = vendedoresQueSalen(datos, carga.deshacer.vendedores, datos.periodos.map((p) => (p === periodo ? r.periodo : p)));
  return r;
}

/**
 * Qué pasa si se deshacen varias cargas de un periodo, como los archivos de un mismo día: de la última a la
 * primera, porque cada una se comparó con las ventas de las anteriores.
 * @returns lo mismo que compararDeshacer, con el efecto de todas juntas. Si una no se puede deshacer, su impedimento.
 */
export function compararDeshacerVarias(datos, idPeriodo, ids) {
  const cargas = (datos.periodos.find((p) => p.id === idPeriodo)?.cargas ?? []).filter((c) => ids.includes(c.id)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (cargas.length < 2) return cargas.length ? compararDeshacer(datos, idPeriodo, cargas[0].id) : null;
  const pasos = [];
  let d = datos;
  for (const c of cargas) {
    const r = compararDeshacer(d, idPeriodo, c.id);
    if (r.impedimento) return r;
    pasos.push(r);
    d = deshacerCarga(idPeriodo, c.id)(d);
  }
  const unicas = (campo) => [...new Map(pasos.flatMap((r) => r[campo]).map((l) => [l.id, l])).values()];
  const salen = unicas('salen');
  const fuera = new Set(salen.map((l) => l.id));
  // Una venta que cambió en dos archivos del día pasa del dato de ahora al que tenía antes del primero.
  const vuelven = new Map();
  for (const v of pasos.flatMap((r) => r.vuelven)) {
    if (fuera.has(v.antes.id)) continue;
    const ya = vuelven.get(v.antes.id);
    vuelven.set(v.antes.id, ya ? { antes: ya.antes, despues: v.despues, campos: [...new Set([...ya.campos, ...v.campos])], regresa: ya.regresa || v.regresa } : v);
  }
  const suma = (campo) => pasos.reduce((n, r) => n + r[campo], 0);
  const quedan = (campo) => unicas(campo).filter((l) => !fuera.has(l.id));
  return {
    ...pasos.at(-1), carga: cargas[0], cargas,
    salen, decididas: unicas('decididas'), vuelven: [...vuelven.values()], incluidas: quedan('incluidas'), sinSenal: quedan('sinSenal'), conSenal: quedan('conSenal'),
    vendedores: pasos.flatMap((r) => r.vendedores),
    porConfirmar: [...vuelven.values()].filter((v) => v.despues.cambio?.deshecha && v.despues.cambio.porConfirmar).length,
    sinMarca: suma('sinMarca'), informativas: suma('informativas'), versiones: suma('versiones'), sinProvis: suma('sinProvis'),
  };
}

/** Deshace varias cargas de un periodo, o ninguna si una no se puede deshacer. */
export const deshacerCargas = (idPeriodo, ids, ahora) => (datos) => {
  const r = compararDeshacerVarias(datos, idPeriodo, ids);
  if (!r || r.impedimento) return datos;
  return (r.cargas ?? [r.carga]).reduce((d, c) => deshacerCarga(idPeriodo, c.id, ahora)(d), datos);
};

/** Deshace una carga. No hace nada si el periodo está cerrado, si hay una carga posterior de los mismos vendedores o si ya no está en el historial. */
export const deshacerCarga = (idPeriodo, idCarga, ahora = new Date().toISOString()) => (datos) => {
  const r = compararDeshacer(datos, idPeriodo, idCarga);
  if (!r || r.impedimento) return datos;
  const fuera = new Set(r.vendedores);
  return {
    ...datos,
    vendedores: fuera.size ? datos.vendedores.filter((v) => !fuera.has(v)) : datos.vendedores,
    periodos: datos.periodos.map((p) => (p.id === idPeriodo ? r.periodo : p)),
    historial: [...(datos.historial ?? []), {
      fecha: ahora, accion: 'deshacer-carga', periodo: idPeriodo, archivo: r.carga.archivo, cargada: r.carga.fecha,
      retiradas: r.salen.length, restauradas: r.vuelven.length, incluidas: r.incluidas.length,
    }],
  };
};
