// Cómo se dicen las diferencias con el Excel: el nombre del motivo y el valor de cada lado, con su unidad.

import { agruparCasos, infoDelTipo } from '../domain/comparacionExcel.js';
import { soles } from '../lib/formato.js';

export const nombreDelMotivo = (tipo, conceptos) => infoDelTipo(tipo, conceptos).nombre;

/** El valor de un caso en su unidad: un monto, un nivel de cuota o un porcentaje. */
export function valorDe(tipo, v) {
  if (tipo === 'nivel') return v ? `Nivel ${v}` : 'Sin nivel';
  if (v === null || v === undefined) return 'No está';
  return tipo === 'retencion' ? `${v} %` : soles(v);
}

/** El valor de un lado en un grupo de casos. Los niveles y los porcentajes de varios vendedores no se suman. */
export function valorDelLado({ tipo, casos, ...sumas }, lado) {
  if (tipo !== 'nivel' && tipo !== 'retencion') return soles(sumas[lado]);
  const valores = new Set(casos.map((c) => c[lado]));
  return valores.size === 1 ? valorDe(tipo, [...valores][0]) : 'Según el vendedor';
}

/** Todas las diferencias de los vendedores comparados, juntas por motivo. */
export function motivosDe(filas) {
  const nombres = new Map(filas.map((f) => [f.codigo, f.nombre]));
  return agruparCasos(filas.flatMap((f) => f.grupos.flatMap((g) => g.casos))).map((g) => {
    const vendedores = [...new Set(g.casos.map((c) => c.vendedor))];
    return {
      ...g, vendedores: vendedores.length, sinElegir: vendedores.filter((v) => g.casos.some((c) => c.vendedor === v && !c.vale)).length,
      partes: vendedores.map((v) => ({ codigo: v, nombre: nombres.get(v), ...agruparCasos(g.casos.filter((c) => c.vendedor === v))[0] })),
    };
  });
}
