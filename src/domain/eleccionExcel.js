// Lo que se elige ante una diferencia con el Excel de comisiones: dejar el dato de la app o usar el del Excel.
//
// periodo.eleccionesExcel = { [vendedor]: { [tipo]: { [caso]: { vale, app, excel, puesto?, antes? } } } }
//   caso    identificador de la venta, o "*" si la diferencia es del vendedor y no de una venta
//   vale    'app' o 'excel'
//   app, excel   los dos valores que se vieron al elegir: si después cambian, la diferencia vuelve a preguntarse
//   puesto, antes   lo que se escribió al usar el Excel y lo que había, para poder volver a la app
//
// Un cambio es { linea, provis?, excluida?, comision? } sobre una venta o { vendedor, nivel?, retencion?, montos? }.

import { AJUSTES } from './reglas.js';

export const VALE = Object.freeze({ APP: 'app', EXCEL: 'excel' });
export const DEL_VENDEDOR = '*';
export const MOTIVO_EXCEL = 'Como en el Excel de comisiones';
export const MOTIVO_NO_ESTA = 'No está en el Excel de comisiones';

const tieneValor = (v) => v !== null && v !== undefined;
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Copia sin los campos vacíos, para que «no está» y «está vacío» se guarden igual. */
const limpio = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => tieneValor(v)));

/** Los campos de una venta que toca cada cambio. */
const CAMPOS_DE = { provis: ['provis', 'noProvis', 'marcaExcel', 'revisada'], excluida: ['excluida', 'motivoDecision'] };
/** fija: la comisión vale con cualquier nivel de cuota (calcularLinea). */
const COMISIONES = ['comision1', 'comision2', 'fija'];

/** Lo que hay ahora en los datos que toca un cambio. */
function estadoDe(periodo, lineas, cambio) {
  if (cambio.vendedor) {
    const { vendedor: v } = cambio;
    return limpio({
      ...('nivel' in cambio ? { nivel: periodo.ajustesCuota?.[v]?.nivel, motivoNivel: periodo.ajustesCuota?.[v]?.motivoNivel } : {}),
      ...('retencion' in cambio ? { retencion: periodo.retenciones?.[v] } : {}),
      ...Object.fromEntries(Object.keys(cambio.montos ?? {}).map((c) => [`monto:${c}`, periodo.montos?.[v]?.[c]])),
    });
  }
  const l = lineas.get(cambio.linea);
  if (!l) return null;
  return limpio({
    ...Object.fromEntries(Object.entries(CAMPOS_DE).flatMap(([k, campos]) => (k in cambio ? campos.map((c) => [c, l[c]]) : []))),
    ...('comision' in cambio ? { ...Object.fromEntries(COMISIONES.map((c) => [c, l.correccion?.[c]])), detalle: l.detalleCorreccion } : {}),
  });
}

/** Una venta con un cambio puesto, o con lo que tenía antes de él. */
function conCampos(l, cambio, valores) {
  const r = { ...l };
  const poner = (c, v) => { if (tieneValor(v)) r[c] = v; else delete r[c]; };
  for (const [k, campos] of Object.entries(CAMPOS_DE)) if (k in cambio) campos.forEach((c) => poner(c, valores[c]));
  if ('comision' in cambio) {
    const { comision1: _, comision2: __, fija: ___, ...resto } = l.correccion ?? {};
    const correccion = { ...resto, ...limpio(Object.fromEntries(COMISIONES.map((c) => [c, valores[c]]))) };
    poner('correccion', Object.keys(correccion).length ? correccion : null);
    poner('detalleCorreccion', Object.keys(correccion).length ? valores.detalle : null);
  }
  return r;
}

const lineasPorId = (periodo, ids) => new Map(periodo.lineas.filter((l) => ids.has(l.id)).map((l) => [l.id, l]));

/** Lo que un cambio escribe. */
function valoresDe(cambio, sello) {
  if (cambio.vendedor) {
    return limpio({
      ...('nivel' in cambio ? { nivel: cambio.nivel, motivoNivel: MOTIVO_EXCEL } : {}),
      ...('retencion' in cambio ? { retencion: cambio.retencion } : {}),
      ...Object.fromEntries(Object.entries(cambio.montos ?? {}).map(([c, v]) => [`monto:${c}`, v])),
    });
  }
  return limpio({
    ...('provis' in cambio ? (cambio.provis ? { provis: true, revisada: true } : { noProvis: true }) : {}),
    ...('excluida' in cambio ? { excluida: cambio.excluida, ...(cambio.excluida ? { motivoDecision: { motivo: MOTIVO_NO_ESTA, ...sello } } : {}) } : {}),
    ...('comision' in cambio ? { comision1: cambio.comision, comision2: cambio.comision, fija: true, detalle: { motivo: MOTIVO_EXCEL, ...sello } } : {}),
  });
}

/** Escribe unos valores en los datos que toca cada cambio: [{ cambio, valores }]. */
function escribir(periodo, pares) {
  const porLinea = new Map();
  let p = periodo;
  for (const { cambio, valores } of pares) {
    if (!cambio.vendedor) { porLinea.set(cambio.linea, [...(porLinea.get(cambio.linea) ?? []), { cambio, valores }]); continue; }
    const { vendedor: v } = cambio;
    if ('nivel' in cambio) p = { ...p, ajustesCuota: conClave(p.ajustesCuota, v, limpio({ ...p.ajustesCuota?.[v], nivel: valores.nivel, motivoNivel: valores.motivoNivel })) };
    if ('retencion' in cambio) p = { ...p, retenciones: conClave(p.retenciones, v, valores.retencion) };
    const conceptos = Object.keys(cambio.montos ?? {});
    if (conceptos.length) {
      p = { ...p, montos: conClave(p.montos, v, limpio({ ...p.montos?.[v], ...Object.fromEntries(conceptos.map((c) => [c, valores[`monto:${c}`]])) })) };
      p = conAjustes(p, conceptos);
    }
  }
  if (!porLinea.size) return p;
  return { ...p, lineas: p.lineas.map((l) => (porLinea.get(l.id) ?? []).reduce((r, { cambio, valores }) => conCampos(r, cambio, valores), l)) };
}

function conClave(objeto = {}, clave, valor) {
  const { [clave]: _, ...resto } = objeto;
  return !tieneValor(valor) || (typeof valor === 'object' && !Object.keys(valor).length) ? resto : { ...resto, [clave]: valor };
}

/** Los conceptos de ajuste solo están en la liquidación del periodo que los usa. */
function conAjustes(periodo, codigos) {
  const faltan = AJUSTES.filter((a) => codigos.includes(a.codigo) && !periodo.config.conceptos.some((c) => c.codigo === a.codigo));
  if (!faltan.length) return periodo;
  const conceptos = faltan.reduce((lista, { antesDe, ...a }) => lista.toSpliced(lista.findIndex((c) => c.tipo === antesDe), 0, a), periodo.config.conceptos);
  return { ...periodo, config: { ...periodo.config, conceptos } };
}

/** Pone unos cambios en el periodo sin dejar registro: para comparar. */
export const aplicarCambios = (periodo, cambios, sello) => escribir(periodo, cambios.map((cambio) => ({ cambio, valores: valoresDe(cambio, sello) })));

/**
 * Elige lo mismo para varias diferencias.
 * @param casos [{ vendedor, tipo, caso, app, excel, cambio }] cambio: lo que hay que escribir para usar el Excel
 * @param vale  VALE.APP o VALE.EXCEL
 * @param sello { persona?, fecha? } de quien eligió
 */
export function elegir(periodo, casos, vale, sello = {}) {
  // Primero se deshace lo que se había elegido antes en ellos: así «antes» es siempre lo que había sin el Excel.
  const p0 = quitarEleccion(periodo, casos);
  const posibles = casos.filter((c) => vale === VALE.APP || c.cambio);
  const usados = vale === VALE.EXCEL ? posibles : [];
  const lineas = lineasPorId(p0, new Set(usados.map((c) => c.cambio.linea)));
  const pares = usados.map((c) => ({ c, cambio: c.cambio, valores: valoresDe(c.cambio, sello), antes: estadoDe(p0, lineas, c.cambio) })).filter((x) => x.antes);
  const p = escribir(p0, pares);
  const conRegistro = structuredClone(p.eleccionesExcel ?? {});
  const anotar = (c, dato) => { ((conRegistro[c.vendedor] ??= {})[c.tipo] ??= {})[c.caso] = { vale, app: c.app ?? null, excel: c.excel ?? null, ...dato }; };
  if (vale === VALE.APP) posibles.forEach((c) => anotar(c, {}));
  else pares.forEach(({ c, cambio, valores, antes }) => anotar(c, { cambio, puesto: valores, antes }));
  return { ...p, eleccionesExcel: conRegistro };
}

/** La elección guardada de un caso, o undefined. */
export const eleccionDe = (periodo, { vendedor, tipo, caso }) => periodo.eleccionesExcel?.[vendedor]?.[tipo]?.[caso];

/** Quita la elección de unos casos. Lo escrito con el Excel vuelve a como estaba, salvo lo que se cambió después a mano. */
export function quitarEleccion(periodo, casos) {
  const previos = casos.map((c) => ({ c, e: eleccionDe(periodo, c) })).filter(({ e }) => e);
  if (!previos.length) return periodo;
  const puestos = previos.filter(({ e }) => e.vale === VALE.EXCEL);
  const lineas = lineasPorId(periodo, new Set(puestos.map(({ e }) => e.cambio.linea)));
  const intactos = puestos.filter(({ e }) => iguales(ordenado(estadoDe(periodo, lineas, e.cambio)), ordenado(e.puesto)));
  const p = escribir(periodo, intactos.map(({ e }) => ({ cambio: e.cambio, valores: e.antes })));
  const elecciones = structuredClone(p.eleccionesExcel);
  for (const { c } of previos) {
    delete elecciones[c.vendedor][c.tipo][c.caso];
    if (!Object.keys(elecciones[c.vendedor][c.tipo]).length) delete elecciones[c.vendedor][c.tipo];
    if (!Object.keys(elecciones[c.vendedor]).length) delete elecciones[c.vendedor];
  }
  return { ...p, eleccionesExcel: elecciones };
}

const ordenado = (o) => (o ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))) : null);

/** Ventas que cambian al elegir, para guardar lo que se tuvo a la vista. Dejar la app no toca las que ya estaban así. */
export const ventasQueCambian = (periodo, casos, vale) => new Set(casos
  .filter((c) => vale === VALE.EXCEL || eleccionDe(periodo, c)?.vale === VALE.EXCEL).map((c) => c.cambio?.linea).filter(Boolean));

/** Todos los casos ya elegidos de un periodo, para quitarlos sin volver a leer el Excel. */
export const casosElegidos = (periodo) => Object.entries(periodo.eleccionesExcel ?? {}).flatMap(([vendedor, tipos]) => Object.entries(tipos)
  .flatMap(([tipo, casos]) => Object.entries(casos).map(([caso, e]) => ({ vendedor, tipo, caso, app: e.app, excel: e.excel, vale: e.vale, cambio: e.cambio ?? null }))));
