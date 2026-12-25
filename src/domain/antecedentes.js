// Decisiones anteriores en casos parecidos: mismo producto y mismo motivo, en este periodo o en los anteriores.
// Solo informan. No cambian el cálculo ni la acción recomendada, y pueden ser distintas entre sí. Funciones puras.

import { calcularPeriodo } from './calculo.js';
import { CAMPOS_DE_CARGA, CAMPOS_PROPIOS } from './carga.js';
import { OBS } from './observaciones.js';

export const DECISION = Object.freeze({ REVISADA: 'revisada', PROVIS: 'provis', OBSEQUIO: 'obsequio', CORREGIDA: 'corregida', EXCLUIDA: 'excluida' });

/** Motivos en los que decide el criterio de la persona. En los demás falta un dato o hace falta la aprobación de gerencia. */
const MOTIVOS = [OBS.PRECIO_CERO, OBS.SOBREPRECIO_NEGATIVO, OBS.PAQUETE_INCOMPLETO, OBS.CAMBIO_DE_PRECIO];
const SIN_ANTECEDENTES = [OBS.BAJO_PRECIO_MINIMO, OBS.NOTA_DE_CREDITO];
/** Desde cuántas decisiones iguales se dice que siempre se resolvió así. */
const MINIMO_IGUALES = 3;

/** Lo que la persona decidió sobre una venta, o null. No cuenta lo que hizo la app: anulados y ausentes. Tampoco las versiones descartadas. */
export function decisionDe(l) {
  if (l.excluida === true) return l.ausente || l.version?.descartada ? null : DECISION.EXCLUIDA;
  if (l.provis) return DECISION.PROVIS;
  if (Object.values(l.correccion ?? {}).some((v) => v !== null && v !== undefined)) {
    return l.precioVenta === 0 && (l.correccion.precioReal ?? null) !== null ? DECISION.OBSEQUIO : DECISION.CORREGIDA;
  }
  return l.revisada ? DECISION.REVISADA : null;
}

const sinDecidir = (l) => {
  const r = { ...l };
  for (const c of [...CAMPOS_PROPIOS, ...CAMPOS_DE_CARGA, 'ausente']) delete r[c];
  return r;
};
const documento = (l) => [l.tipoDoc, l.serie, l.numero].join('|');

const decididas = new WeakMap();
/**
 * Ventas decididas de un periodo con los motivos que tenían antes de decidir: una corrección puede quitar el suyo.
 * Se calculan solo sus documentos, no el periodo entero.
 * @returns Map(código de producto → [{ linea, decision, motivos }])
 */
function decididasDe(datos, periodo) {
  const guardado = decididas.get(periodo);
  if (guardado?.vendedores === datos.vendedores) return guardado.casos;
  const elegidas = new Map((periodo.lineas ?? []).filter((l) => l.tipoDoc !== 'NC').map((l) => [l.id, { linea: l, decision: decisionDe(l) }]).filter(([, c]) => c.decision));
  const documentos = new Set([...elegidas.values()].map((c) => documento(c.linea)));
  const parcial = { ...periodo, estado: 'en-revision', cierre: undefined, lineas: (periodo.lineas ?? []).filter((l) => documentos.has(documento(l))).map(sinDecidir) };
  const casos = new Map();
  for (const l of calcularPeriodo({ ...datos, periodos: [parcial] }, parcial).lineas) {
    const caso = elegidas.get(l.id);
    if (!caso || !l.observaciones.length) continue;
    casos.set(l.codigoProducto, [...(casos.get(l.codigoProducto) ?? []), { ...caso, motivos: l.observaciones }]);
  }
  decididas.set(periodo, { vendedores: datos.vendedores, casos });
  return casos;
}

/**
 * Casos parecidos ya decididos, del más reciente al más antiguo.
 * @param linea venta calculada
 * @returns null si no hay ninguno o si el motivo no los admite; si no,
 *   { motivo, casos: [{ linea, periodo: id, decision, mismoVendedor }], conteo: [{ decision, cantidad }], siempre: decisión repetida en todos (desde 3), o null }
 */
export function casosParecidos(datos, periodo, linea) {
  if (linea.observaciones.some((o) => SIN_ANTECEDENTES.includes(o))) return null;
  const motivo = MOTIVOS.find((o) => linea.observaciones.includes(o));
  if (!motivo) return null;
  const casos = datos.periodos.filter((p) => p.id === periodo.id || p.desde < periodo.desde)
    .flatMap((p) => (decididasDe(datos, p).get(linea.codigoProducto) ?? [])
      .filter((c) => c.linea.id !== linea.id && c.motivos.includes(motivo) && !c.motivos.some((o) => SIN_ANTECEDENTES.includes(o)))
      .map(({ linea: l, decision }) => ({ linea: l, periodo: p.id, decision, mismoVendedor: l.codigoVendedor === linea.codigoVendedor })))
    .sort((a, b) => b.linea.fecha.localeCompare(a.linea.fecha) || a.linea.id.localeCompare(b.linea.id));
  if (!casos.length) return null;
  const conteo = Object.values(DECISION).map((decision) => ({ decision, cantidad: casos.filter((c) => c.decision === decision).length }))
    .filter((c) => c.cantidad).sort((a, b) => b.cantidad - a.cantidad);
  return { motivo, casos, conteo, siempre: conteo.length === 1 && casos.length >= MINIMO_IGUALES ? conteo[0].decision : null };
}
